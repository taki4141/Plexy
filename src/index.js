// Plexy Fit server: one personal account + cloud copy of the app's data in KV. Static files come from ./public.
const json = (o, status = 200) => new Response(JSON.stringify(o), {status, headers: {'content-type': 'application/json', 'cache-control': 'no-store'}});
const err = (status, error, message) => json({error, message}, status);
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const MAX_BODY = 5e6;

async function hashPass(pass, saltHex, iter = 100000) { // 100k is the Workers PBKDF2 limit
  const key = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
  const salt = new Uint8Array(saltHex.match(/../g).map(h => parseInt(h, 16)));
  return hex(await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter}, key, 256));
}
function same(a, b) { // constant-time compare
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function body(req) {
  const t = await req.text();
  if (t.length > MAX_BODY) throw err(413, 'TOO_BIG', 'Data is too large to sync.');
  try { return JSON.parse(t || '{}'); } catch { throw err(400, 'BAD_JSON', 'Bad request.'); }
}
function creds(b) {
  const user = String(b.user || '').trim().toLowerCase(), pass = String(b.pass || '');
  if (!/^[a-z0-9._-]{3,32}$/.test(user)) throw err(400, 'BAD_USER', 'Username: 3 to 32 letters, numbers, dots, dashes or underscores.');
  if (pass.length < 8 || pass.length > 200) throw err(400, 'BAD_PASS', 'Password must be at least 8 characters.');
  return {user, pass};
}
async function newToken(db, user) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await db.put('tok:' + token, user, {expirationTtl: 60 * 60 * 24 * 365});
  return json({token, user});
}
async function authed(req, db) {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  const user = /^[0-9a-f]{64}$/.test(t) && await db.get('tok:' + t);
  if (!user) throw err(401, 'SIGNED_OUT', 'Signed out. Sign in again in Settings.');
  return {user, token: t};
}

async function api(req, env, path) {
  const db = env.DB, m = req.method;
  if (path.startsWith('/api/ai/')) return err(503, 'NOT_CONFIGURED', 'The AI coach is not set up on the server yet.');

  if (path === '/api/account/signup' && m === 'POST') {
    const {user, pass} = creds(await body(req));
    // Personal app: only the first account can be created.
    if (await db.get('meta:owner')) return err(403, 'CLOSED', 'An account already exists. Sign in instead.');
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    await db.put('user:' + user, JSON.stringify({salt, hash: await hashPass(pass, salt)}));
    await db.put('meta:owner', user);
    return newToken(db, user);
  }
  if (path === '/api/account/login' && m === 'POST') {
    const {user, pass} = creds(await body(req));
    const fails = +(await db.get('fail:' + user) || 0);
    if (fails >= 10) return err(429, 'LOCKED', 'Too many wrong tries. Wait 15 minutes.');
    const rec = JSON.parse(await db.get('user:' + user) || 'null');
    if (!rec || !same(await hashPass(pass, rec.salt), rec.hash)) {
      await db.put('fail:' + user, String(fails + 1), {expirationTtl: 900});
      return err(401, 'WRONG', 'Wrong username or password.');
    }
    return newToken(db, user);
  }
  if (path === '/api/account/logout' && m === 'POST') {
    const {token} = await authed(req, db);
    await db.delete('tok:' + token);
    return json({ok: true});
  }
  if (path === '/api/sync') {
    const {user} = await authed(req, db);
    if (m === 'GET') return new Response(await db.get('data:' + user) || '{"state":null}', {headers: {'content-type': 'application/json', 'cache-control': 'no-store'}});
    if (m === 'PUT') {
      const b = await body(req);
      if (!b.state || typeof b.state !== 'object' || !Array.isArray(b.state.sessions)) return err(400, 'BAD_DATA', 'Bad data.');
      const saved = Date.now();
      await db.put('data:' + user, JSON.stringify({state: b.state, saved}));
      return json({ok: true, saved});
    }
  }
  return err(404, 'NOT_FOUND', 'Not found.');
}

export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname;
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(req);
    try { return await api(req, env, path); }
    catch (e) { return e instanceof Response ? e : err(500, 'SERVER', 'Server error. Try again.'); }
  },
};
