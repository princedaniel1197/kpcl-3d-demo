/**
 * Numeric checks on the routes and device sites (run with: bun scripts/check-paths.ts).
 * Samples every vehicle path every 5 m: finite heights, the path's height against the drawn ground under its
 * centre and both road edges, distance to the pit lakes, grade; then the places where the public road crosses
 * water and rail; then every device anchor (ground height, not in water, not in a lake).
 */
import * as G from "../src/lib/geo";
import * as A from "../src/lib/anchors";
import * as T from "../src/lib/terrainData";
import type { V2 } from "../src/lib/geom";

const f = (n: number, d = 1) => n.toFixed(d);
const lakeD = (x: number, y: number) => Math.min(...T.LAKES.map((l) => l.o.sd(x, y)));
const rails = T.DATA.rail.map(T.unflat);
const segHit = (a: V2, b: V2, c: V2, d: V2) => { const o = (p: V2, q: V2, r: V2) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b); };
let bad = 0;
const fail = (m: string) => { bad++; console.log("  FAIL " + m); };

function path(name: string, p: G.Path, half: number, opts: { lakeMin?: number } = {}) {
  let n = 0, nonFinite = 0, maxOff = 0, offAt = 0, maxEdge = 0, edgeAt = 0, minLake = 1e9, lakeAt = 0, maxGrade = 0, gradeAt = 0, sum = 0, wet = 0;
  for (let d = 0; d <= p.total; d += 5) {
    const q = p.at(d);
    n++;
    if (![q.x, q.y, q.h, q.ang, q.pitch].every(Number.isFinite)) { nonFinite++; continue; }
    const g = G.groundH([q.x, q.y]);
    if (Math.abs(q.h - g) > maxOff) { maxOff = Math.abs(q.h - g); offAt = d; }
    for (const s of [-1, 1]) {
      const e = p.at(d, s * half), ge = G.groundH([e.x, e.y]);
      // how far the ground at the road edge stands above the road centre (it would poke through the surface)
      if (ge - q.h > maxEdge) { maxEdge = ge - q.h; edgeAt = d; }
      const ld = lakeD(e.x, e.y); if (ld < minLake) { minLake = ld; lakeAt = d; }
      if (T.landAt(e.x, e.y, 0) > 0.5) wet++;
    }
    const b = p.at(Math.min(p.total, d + 5)), gr = Math.abs(b.h - q.h) / 5;
    sum += gr;
    if (gr > maxGrade) { maxGrade = gr; gradeAt = d; }
  }
  console.log(`${name}: ${f(p.total, 0)} m, ${n} samples every 5 m`);
  console.log(`  heights finite: ${nonFinite === 0 ? "yes" : nonFinite + " NOT finite"}; path vs ground under centre: max ${f(maxOff, 2)} m (at ${offAt} m); ground at road edge (±${half} m) above the road: max ${f(maxEdge, 2)} m (at ${edgeAt} m)`);
  console.log(`  grade: mean ${f((sum / n) * 100)}%, max ${f(maxGrade * 100)}% (at ${gradeAt} m); nearest pit-lake shore to a road edge: ${f(minLake, 0)} m (at ${lakeAt} m); edge samples on mapped water: ${wet}`);
  if (nonFinite) fail("non-finite samples");
  if (minLake < (opts.lakeMin ?? 10)) fail("road edge within " + (opts.lakeMin ?? 10) + " m of a pit lake");
  return { maxGrade, gradeAt };
}

console.log("== vehicle paths ==");
const pit = path("PIT (loading face -> yard lane, graded into the ground)", G.PIT, 25);
path("ROAD (yard -> dispatch deck -> mapped road -> Majri gate, draped)", G.ROAD, 15);
path("WASTE (haul route -> tip)", G.WASTE, 17);
path("THIEF (haul route -> side track -> village road)", G.THIEF, 13);
path("RESPONSE (village road)", G.RESPONSE, 6);
path("INTRUDER (hotspot stop)", A.INTRUDER, 6);
path("FIBRE.cross (fibre stop)", A.FIBRE.cross, 6);
path("MAJRI_OUT_PATH (empties out)", A.MAJRI_OUT_PATH, 8);
path("OFF_PATH (off-route dirt track)", A.OFF_PATH, 6);
path("LANE (yard intake lane)", G.LANE, 15);
path("RAKE (KECM spur + yard road)", G.RAKE, 8);
if (pit.maxGrade > 0.1) fail("haul ramp steeper than 10%");

console.log("\n== continuity at pad interfaces ==");
{
  const a = G.PIT.at(G.PIT.total), b = G.LANE.at(0);
  console.log(`PIT end -> LANE start: gap ${f(Math.hypot(a.x - b.x, a.y - b.y), 2)} m, heights ${f(a.h, 2)} / ${f(b.h, 2)} m, heading change ${f(Math.abs(a.ang - b.ang) * 57.3)} deg`);
  const r0 = G.ROAD.at(0), dd = G.ROAD.at(G.DISPATCH_D), dz = G.ROAD.at(G.ROAD_D0), wb = G.ROAD.at(G.SIDING_WB_D), end = G.ROAD.at(G.ROAD.total);
  console.log(`ROAD start (${f(r0.x, 0)},${f(r0.y, 0)}) h ${f(r0.h, 2)}; apron signed distance ${f(T.APRON.sd(r0.x, r0.y), 0)} m (negative = on the apron)`);
  console.log(`dispatch deck at ROAD ${f(G.DISPATCH_D, 0)} m (${f(dd.x, 0)},${f(dd.y, 0)}) h ${f(dd.h, 2)}; ${f(Math.hypot(dd.x - G.W.mineWeighbridge[0], dd.y - G.W.mineWeighbridge[1]), 0)} m from the mapped weighbridge point; ${f(T.lineDist(dd.x, dd.y, T.STREAM), 0)} m from the stream centre line`);
  console.log(`mapped road joins at ROAD ${f(G.ROAD_D0, 0)} m (${f(dz.x, 1)},${f(dz.y, 1)}) = source vertex (${G.MAPPED[1][0]},${G.MAPPED[1][1]})`);
  console.log(`Majri gate deck at ROAD ${f(G.SIDING_WB_D, 0)} m h ${f(wb.h, 2)}; road end (${f(end.x, 0)},${f(end.y, 0)}) h ${f(end.h, 2)}; ${f(Math.min(...rails.map((l) => T.lineDist(end.x, end.y, l))), 0)} m short of the nearest rail`);
}

console.log("\n== mapped road against the source ==");
{
  const src = G.W.haul.slice(2);
  const len = (l: V2[]) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
  console.log(`source W.haul[2:]: ${src.length} vertices, ${f(len(src))} m, from (${src[0]}) to (${src[src.length - 1]})`);
  console.log(`MAPPED (duplicate vertex removed): ${G.MAPPED.length} vertices, ${f(len(G.MAPPED))} m, from (${G.MAPPED[0]}) to (${G.MAPPED[G.MAPPED.length - 1]}); MAPPED_KM ${f(G.MAPPED_KM, 3)}`);
  console.log(`ILMS siding point (${G.W.sidingPoint}); last mapped vertex is ${f(Math.hypot(G.MAPPED[G.MAPPED.length - 1][0] - G.W.sidingPoint[0], G.MAPPED[G.MAPPED.length - 1][1] - G.W.sidingPoint[1]), 1)} m from it`);
  let worst = 0;
  for (let d = G.ROAD_D0; d <= G.ROAD.total - 260; d += 5) { const q = G.ROAD.at(d); worst = Math.max(worst, T.lineDist(q.x, q.y, G.MAPPED)); }
  console.log(`vehicle path stays within ${f(worst, 2)} m of the source line from the weighbridge vertex to 260 m before its end (the end is rounded and stops short of the rails)`);
}

console.log("\n== crossings ==");
{
  const pts = G.ROAD.pts;
  let water = 0, firstW = -1, lastW = -1;
  for (let d = 0; d <= G.ROAD.total; d += 5) { const q = G.ROAD.at(d); if (T.landAt(q.x, q.y, 0) > 0.5) { water++; if (firstW < 0) firstW = d; lastW = d; } }
  console.log(`ROAD centre on mapped water: ${water} samples${water ? ` (${firstW}-${lastW} m: the stream bridge beside the weighbridge point, and any later river crossing)` : ""}`);
  let n = 0;
  for (let i = 0; i < pts.length - 1; i++) for (const l of rails) for (let k = 0; k < l.length - 1; k++) if (segHit(pts[i], pts[i + 1], l[k], l[k + 1])) n++;
  console.log(`ROAD (vehicle path) crosses a mapped rail line ${n} time(s)`);
  if (n) fail("the road truck's path crosses rails");
  let m = 0;
  for (let i = 0; i < G.PIT.pts.length - 1; i++) (["trunk", "tertiary"] as const).forEach((c) => T.DATA.roads[c].map(T.unflat).forEach((l) => { for (let k = 0; k < l.length - 1; k++) if (segHit(G.PIT.pts[i], G.PIT.pts[i + 1], l[k], l[k + 1])) m++; }));
  console.log(`PIT (haul route) crosses a mapped public road ${m} time(s); nearest approach to the village road: ${f(Math.min(...G.PIT.pts.map((p) => T.lineDist(p[0], p[1], G.W.otherRoads[2]))), 0)} m; to the stream: ${f(Math.min(...G.PIT.pts.map((p) => T.lineDist(p[0], p[1], T.STREAM))), 0)} m`);
}

console.log("\n== device anchors ==");
{
  const S: [string, V2][] = [
    ["shovel", A.SHOVEL_AT.at], ["dump stop", A.DUMP.stop.at], ["trench", A.TRENCH.at], ["exit gate", A.EXIT_GATE.at], ["gate pole", A.GATE_POLE], ["gate barrier", A.GATE_BARRIER],
    ["crossing pole", A.CROSSING_POLE.at], ["fibre cabinet", A.FIBRE.cab], ["fibre hit", A.FIBRE.hit], ["pilot mast", A.PILOT_MAST], ["tether station", A.TETHER], ["gateway", A.GATEWAY],
    ["yard gate", A.GATE_AT], ["scale in", A.WB_IN_AT], ["hopper", A.HOPPER_AT], ["scale out", A.WB_OUT_AT], ["belt weigher", A.WEIGHER_AT], ["sampler", A.SAMPLER_AT], ["control room", A.CONTROL_AT],
    ["dispatch deck", A.DISPATCH.at], ["Majri scale in", A.MAJRI_IN.at], ["Majri scale out", A.MAJRI_OUT.at], ["rail scale", A.IMWB.at], ["stock camera", A.CCTV[0].at],
    ...A.GATES.map((g, i) => [`close gate ${i + 1}`, g.at] as [string, V2]), ...A.CCTV.slice(1).map((c, i) => [`cctv ${i + 2}`, c.at] as [string, V2]),
  ];
  let ok = 0;
  for (const [name, p] of S) {
    const h = G.groundH(p), ld = lakeD(p[0], p[1]), w = T.landAt(p[0], p[1], 0), st = T.lineDist(p[0], p[1], T.STREAM);
    const inPit = T.PIT_RIM.has(p[0], p[1]);
    const problem = !Number.isFinite(h) || ld < 15 || w > 0.5 || st < 16 || (inPit && name !== "shovel");
    if (problem) fail(`${name} (${f(p[0], 0)},${f(p[1], 0)}): ground ${f(h, 2)}, lake ${f(ld, 0)} m, water mask ${f(w, 2)}, stream ${f(st, 0)} m, inPit ${inPit}`);
    else ok++;
  }
  console.log(`${ok} of ${S.length} anchors stand on dry ground, clear of the lakes (>= 15 m), mapped water and the stream (>= 16 m), and outside the pit (the shovel excepted)`);
  const yard: [string, V2][] = [["lane start", G.yardPt(215, G.LANE_V)], ["lane end", G.yardPt(-215, G.LANE_V)], ["yard corner SW", G.yardPt(235, 5)], ["yard corner SE", G.yardPt(235, 255)], ["yard corner NW", G.yardPt(-235, 5)], ["yard corner NE", G.yardPt(-235, 255)], ["stock rows end", G.yardPt(224, 208)]];
  console.log("yard frame: " + yard.map(([n, p]) => `${n} h ${f(G.groundH(p), 2)} apron ${f(T.APRON.sd(p[0], p[1]), 0)} stream ${f(T.lineDist(p[0], p[1], T.STREAM), 0)}`).join("; "));
}
console.log(bad ? `\n${bad} FAILED` : "\nall checks passed");
