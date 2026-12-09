// Stills of the built demo, for checking a pass. Serve out/ first (python3 -m http.server 5190 --directory out).
//   node scripts/shots.cjs <outDir> <name>=<query>[@<frames>] ...        e.g.  c1="c=1&t=8"  ref-pit="ref=3118,523,3440"@4
// Every shot adds capture=1&q=high&auto=0&paused=1 unless the query sets them. "ref=" shots are square (north-up reference views).
// Prints renderer.info (draw calls, triangles) for each shot.
const { chromium } = require('playwright');
const [outDir, ...shots] = process.argv.slice(2);
const BASE = process.env.BASE || 'http://127.0.0.1:5190/';
(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
  for (const spec of shots) {
    const eq = spec.indexOf('=');
    const name = spec.slice(0, eq);
    let [query, frames] = spec.slice(eq + 1).split('@');
    const ref = /(^|&)ref=/.test(query);
    const ctx = await browser.newContext({ viewport: ref ? { width: 900, height: 900 } : { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('PAGEERR', name, e.message));
    page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', name, m.text().slice(0, 300)); });
    const q = 'capture=1&auto=0' + (/(^|&)q=/.test(query) ? '' : '&q=high') + (/(^|&)paused=/.test(query) ? '' : '&paused=1') + '&' + query;
    await page.goto(BASE + '?' + q);
    await page.waitForFunction(() => window.__cap, null, { timeout: 60000 });
    for (let i = 0; i < 900 && !(await page.evaluate(() => window.__cap.ready())); i++) await page.evaluate(() => window.__cap.step(1));
    await page.evaluate((n) => window.__cap.step(n), Number(frames) || 6);
    await page.waitForTimeout(1500); // the loading veil fades on the wall clock
    await page.evaluate(() => window.__cap.step(2));
    const info = await page.evaluate(() => { const r = window.__r3f && window.__r3f.gl; if (!r) return null; r.info.autoReset = false; r.info.reset(); window.__cap.step(1); const o = { calls: r.info.render.calls, tris: r.info.render.triangles, geos: r.info.memory.geometries, tex: r.info.memory.textures }; r.info.autoReset = true; return o; });
    await page.screenshot({ path: `${outDir}/${name}.jpg`, type: 'jpeg', quality: 88 });
    console.log(name, JSON.stringify(info));
    await ctx.close();
  }
  await browser.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
