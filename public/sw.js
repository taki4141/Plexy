// Plexy Fitness service worker: app shell offline, exercise data/images cached after first view.
const SHELL_CACHE = 'plexyfit-shell-v9';
const MEDIA_CACHE = 'plexyfit-media';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL_CACHE).then(c => c.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k !== SHELL_CACHE && k !== MEDIA_CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin && url.pathname.startsWith('/api/')) return; // AI calls always go to the network

  // Own files: network first so updates land, cache as fallback for the gym basement.
  if (url.origin === location.origin) {
    e.respondWith(
      fetch(e.request).then(r => {
        const copy = r.clone();
        caches.open(SHELL_CACHE).then(c => c.put(e.request, copy));
        return r;
      }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
    );
    return;
  }

  // Exercise JSON, images and fonts: cache first, refresh in the background.
  if (['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname)) {
    e.respondWith(caches.open(MEDIA_CACHE).then(async c => {
      const hit = await c.match(e.request);
      const net = fetch(e.request).then(r => {
        if (r.ok || r.type === 'opaque') c.put(e.request, r.clone());
        return r;
      }).catch(() => hit);
      return hit || net;
    }));
  }
});

