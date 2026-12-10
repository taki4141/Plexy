// Frame-by-frame check of Plexy Fit transitions. Run from the repo root:
//   node .claude/skills/plexy-motion/check-motion.js [out-dir]
// It taps each bottom tab, pages a week forward, and saves frames at 30/90/180/320 ms,
// then fails if the bottom bar or the tapped tab icon is ever invisible mid-transition.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const out = process.argv[2] || 'motion-frames';
const page_ = 'file://' + path.resolve('public/index.html');
const lib = [{ id: 'ex0', name: 'Dumbbell Bench Press', primaryMuscles: ['chest'], secondaryMuscles: [], equipment: 'dumbbell', instructions: [], images: [] }];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const page = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', hasTouch: true })).newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.route(/cdn\.jsdelivr|fonts\.g/, r => r.request().url().includes('exercises.json') ? r.fulfill({ json: lib }) : r.fulfill({ status: 404, body: '' }));
  await page.goto(page_); await page.waitForTimeout(1200);
  let bad = 0;
  const sample = async (label, act) => {
    await act(); let prev = 0;
    for (const ms of [30, 90, 180, 320]) {
      await page.waitForTimeout(ms - prev); prev = ms;
      const s = await page.evaluate(() => ({
        nav: getComputedStyle(document.querySelector('nav')).opacity,
        icon: (i => i ? getComputedStyle(i).opacity : '1')(document.querySelector('nav [data-a=tab].on svg')),
        chrome: !!document.querySelector('nav') && getComputedStyle(document.querySelector('nav')).viewTransitionName,
      }));
      if (+s.nav < 0.9 || +s.icon < 0.9) { bad++; console.log(`FAIL ${label} @${ms}ms: nav ${s.nav}, tab icon ${s.icon}`); }
      await page.screenshot({ path: `${out}/${label}-${ms}.png` });
    }
    console.log(`ok   ${label}: frames saved`);
  };
  for (const t of ['week', 'progress', 'library', 'today']) await sample('tab-' + t, () => page.tap(`nav [data-t=${t}]`));
  await sample('next-week', () => page.evaluate(() => A.wk({ d: '1' })));
  const vtNames = await page.evaluate(() => ['nav', 'header.top', '#rest', '#toast'].map(q => getComputedStyle(document.querySelector(q)).viewTransitionName).join(','));
  if (vtNames !== 'nav,hdr,rest,toast') { bad++; console.log('FAIL fixed chrome lost its own view-transition layer: ' + vtNames); }
  if (errs.length) { bad++; console.log('FAIL page errors ' + JSON.stringify(errs)); }
  console.log(bad ? `${bad} problem(s). Look at the frames in ${out}/` : `All good. Frames in ${out}/ for a visual check.`);
  await b.close(); process.exitCode = bad ? 1 : 0;
})();
