// Frame pacing of the built demo in headless Chromium (real-time playback, not capture mode).
//   node scripts/frametime.cjs [seconds] <name>=<query> ...     e.g.  mine="c=1"  crusher="c=4"  build="c=10&stop=survey"
// Reports the gap between animation frames (p50 / p95 / p99, share over 25 ms) and renderer.info for one frame.
// Headless numbers say whether a scene is heavy relative to another; the on-device run on the real display is the one that counts.
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const secs = /^\d+$/.test(args[0]) ? Number(args.shift()) : 10;
const BASE = process.env.BASE || 'http://127.0.0.1:5190/';
(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
  for (const spec of args) {
    const eq = spec.indexOf('='), name = spec.slice(0, eq), query = spec.slice(eq + 1);
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    await page.goto(BASE + '?auto=0&' + query);
    await page.waitForFunction(() => window.__demo && window.__r3f, null, { timeout: 60000 });
    await page.waitForTimeout(4000); // boot, loading veil, first shadow map
    const r = await page.evaluate((ms) => new Promise((done) => {
      const gaps = []; let last = 0; const t0 = performance.now();
      const tick = (ts) => { if (last) gaps.push(ts - last); last = ts; if (ts - t0 < ms) requestAnimationFrame(tick); else {
        gaps.sort((a, b) => a - b); const q = (p) => gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * p))];
        const g = window.__r3f.gl; done({ n: gaps.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), over25: gaps.filter((v) => v > 25).length / gaps.length, calls: g.info.render.calls, tris: g.info.render.triangles, q: window.__demo.quality.get().label });
      } };
      requestAnimationFrame(tick);
    }), secs * 1000);
    console.log(name, `frames ${r.n}  p50 ${r.p50.toFixed(1)} ms  p95 ${r.p95.toFixed(1)} ms  p99 ${r.p99.toFixed(1)} ms  over 25 ms: ${(r.over25 * 100).toFixed(1)}%  last frame: ${r.calls} calls, ${r.tris} triangles  [${r.q}]`);
    await page.close();
  }
  await browser.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
