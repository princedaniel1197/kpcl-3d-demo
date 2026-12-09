// Runs a whole talk from its first frame in capture mode (fixed 30 fps steps) and reports where it ends.
//   node scripts/autoplay.cjs coal|build
// Passes when the talk reaches Close and holds there. Serve out/ (or a copy) on 5190 first.
const { chromium } = require('playwright');
const tour = process.argv[2] || 'coal';
(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await page.goto((process.env.BASE || 'http://127.0.0.1:5190/') + '?capture=1&auto=0&q=p' + '&tour=' + tour);
  await page.waitForFunction(() => window.__cap && window.__demo, null, { timeout: 60000 });
  for (let i = 0; i < 900 && !(await page.evaluate(() => window.__cap.ready())); i++) await page.evaluate(() => window.__cap.step(1));
  const seen = [];
  let last = '', held = 0, secs = 0;
  for (let k = 0; k < 400; k++) {
    await page.evaluate(() => window.__cap.step(30));
    secs++;
    const s = await page.evaluate(() => { const g = window.__demo.store.get(); return { ch: g.chapter, tour: g.tour, mode: g.mode, t: +window.__demo.clock.t.toFixed(2), playing: g.playing }; });
    const key = s.ch + (s.ch === 4 ? ':' + s.mode : '');
    if (key !== last) { seen.push(`${secs}s -> chapter ${s.ch + 1}${s.ch === 4 ? ' (' + s.mode + ')' : ''}`); last = key; }
    if (s.ch === 8) { held++; if (held > 40) { console.log(seen.join('\n')); console.log(`ended on Close (chapter 9) after ${secs - held} s and held for ${held} s at t=${s.t}; tour=${s.tour}; errors: ${errs.length ? errs.join(' | ') : 'none'}`); await browser.close(); return; } }
  }
  console.log(seen.join('\n')); console.log('DID NOT REACH/HOLD CLOSE', errs.join(' | '));
  await browser.close(); process.exit(1);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
