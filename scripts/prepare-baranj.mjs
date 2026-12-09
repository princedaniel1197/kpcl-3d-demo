#!/usr/bin/env node
/**
 * Offline data preparation for the Baranj scene. Run from anywhere:
 *   node scripts/prepare-baranj.mjs
 *
 * Reads research/baranj-area.json (OpenStreetMap vectors and an SRTM-derived height grid, already in the
 * demo's local frame: metres, x east, y north, origin 20.139 N 79.074 E) and src/data/world.json, and writes
 * one compact asset, src/data/baranj.json, that the scene imports. The browser never calls a map or tile
 * service. The research inputs and the satellite reference images are NOT shipped.
 *
 * What it does: clips everything to the height grid's extent, drops duplicate points, simplifies by feature
 * class, turns building footprints into oriented boxes, seeds extra houses inside mapped residential areas
 * that have few footprints (INDICATIVE infill, flagged), and packs the height grid as 16-bit decimetres
 * relative to a 195 m datum.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = JSON.parse(fs.readFileSync(path.join(ROOT, "research/baranj-area.json"), "utf8"));
const world = JSON.parse(fs.readFileSync(path.join(ROOT, "src/data/world.json"), "utf8"));
const DATUM = 195;
const H = src.height;
const EXT = { x0: H.x0, y0: H.y0, x1: H.x0 + (H.nx - 1) * H.step, y1: H.y0 + (H.ny - 1) * H.step };

// ---------- helpers ----------
const r1 = (v) => Math.round(v * 10) / 10;
const dedupe = (pts) => pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.05);
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let best = -1, bd = tol;
    const ax = pts[a][0], ay = pts[a][1], dx = pts[b][0] - ax, dy = pts[b][1] - ay, L2 = dx * dx + dy * dy || 1;
    for (let i = a + 1; i < b; i++) {
      const u = Math.max(0, Math.min(1, ((pts[i][0] - ax) * dx + (pts[i][1] - ay) * dy) / L2));
      const d = Math.hypot(pts[i][0] - ax - u * dx, pts[i][1] - ay - u * dy);
      if (d > bd) { bd = d; best = i; }
    }
    if (best > 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const inside = (p) => p[0] >= EXT.x0 && p[0] <= EXT.x1 && p[1] >= EXT.y0 && p[1] <= EXT.y1;
/** Clip a polyline to the extent; returns the pieces that lie inside. */
function clipLine(pts) {
  const out = []; let cur = [];
  const cut = (a, b) => { // point where a->b crosses the extent, a inside
    let t = 1;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    if (dx > 0) t = Math.min(t, (EXT.x1 - a[0]) / dx); if (dx < 0) t = Math.min(t, (EXT.x0 - a[0]) / dx);
    if (dy > 0) t = Math.min(t, (EXT.y1 - a[1]) / dy); if (dy < 0) t = Math.min(t, (EXT.y0 - a[1]) / dy);
    return [a[0] + dx * t, a[1] + dy * t];
  };
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[i - 1];
    if (inside(p)) { if (q && !inside(q)) cur.push(cut(p, q)); cur.push(p); }
    else if (q && inside(q)) { cur.push(cut(q, p)); out.push(cur); cur = []; }
  }
  if (cur.length > 1) out.push(cur);
  return out.filter((l) => l.length > 1);
}
/** Sutherland-Hodgman against the extent rectangle. */
function clipPoly(pts) {
  let poly = pts.slice();
  if (poly.length > 1 && poly[0][0] === poly[poly.length - 1][0] && poly[0][1] === poly[poly.length - 1][1]) poly.pop();
  const edges = [
    [(p) => p[0] >= EXT.x0, (a, b) => { const t = (EXT.x0 - a[0]) / (b[0] - a[0]); return [EXT.x0, a[1] + (b[1] - a[1]) * t]; }],
    [(p) => p[0] <= EXT.x1, (a, b) => { const t = (EXT.x1 - a[0]) / (b[0] - a[0]); return [EXT.x1, a[1] + (b[1] - a[1]) * t]; }],
    [(p) => p[1] >= EXT.y0, (a, b) => { const t = (EXT.y0 - a[1]) / (b[1] - a[1]); return [a[0] + (b[0] - a[0]) * t, EXT.y0]; }],
    [(p) => p[1] <= EXT.y1, (a, b) => { const t = (EXT.y1 - a[1]) / (b[1] - a[1]); return [a[0] + (b[0] - a[0]) * t, EXT.y1]; }],
  ];
  for (const [ok, x] of edges) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if (ok(a)) { out.push(a); if (!ok(b)) out.push(x(a, b)); } else if (ok(b)) out.push(x(a, b));
    }
    poly = out;
    if (poly.length < 3) return null;
  }
  return poly;
}
const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const flat = (pts, dp = 1) => pts.flatMap((p) => (dp ? [r1(p[0]), r1(p[1])] : [Math.round(p[0]), Math.round(p[1])]));
const ways = (k) => src.ways[k] || [];
const lines = (k, tol, dp = 0) => ways(k).flatMap((w) => clipLine(dedupe(w.pts))).map((l) => simplify(l, tol)).filter((l) => l.length > 1).map((l) => flat(l, dp));
const polys = (k, tol, minArea = 0) => ways(k).map((w) => clipPoly(dedupe(w.pts))).filter(Boolean).map((p) => simplify([...p, p[0]], tol).slice(0, -1)).filter((p) => p.length > 2 && Math.abs(area(p)) > minArea);
function inPoly(p, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function distToLine(p, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
    const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
    best = Math.min(best, Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy));
  }
  return best;
}
/** Smallest enclosing rectangle of a footprint, by trying each edge direction: [cx, cy, w, d, angle]. */
function obb(pts) {
  let best = null;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.5) continue;
    const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const p of pts) { const u = p[0] * ux + p[1] * uy, v = -p[0] * uy + p[1] * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const A = (u1 - u0) * (v1 - v0);
    if (!best || A < best.A) { const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2; best = { A, c: [cu * ux - cv * uy, cu * uy + cv * ux], w: u1 - u0, d: v1 - v0, ang: Math.atan2(uy, ux) }; }
  }
  return best;
}
function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }

// ---------- height grid ----------
const dm = new Int16Array(H.m.length);
let hmin = 1e9, hmax = -1e9;
H.m.forEach((v, i) => { dm[i] = Math.round((v - DATUM) * 10); hmin = Math.min(hmin, v); hmax = Math.max(hmax, v); });
const dem = { x0: H.x0, y0: H.y0, step: H.step, nx: H.nx, ny: H.ny, b64: Buffer.from(dm.buffer).toString("base64") };

// ---------- roads ----------
const roads = {
  trunk: [...lines("highway=trunk", 1.5, 1), ...lines("highway=trunk_link", 1.5, 1), ...lines("highway=primary", 1.5, 1)],
  tertiary: [...lines("highway=tertiary", 2.5), ...lines("highway=unclassified", 2.5)],
  street: lines("highway=residential", 2.5),
  service: lines("highway=service", 2.5),
  track: [...lines("highway=track", 3), ...lines("highway=path", 3)],
};
// world.json carries a few traced roads; keep only those OpenStreetMap does not already have
const osmRoadPts = Object.values(roads).flat();
const nearOsm = (p) => osmRoadPts.some((l) => { for (let i = 0; i < l.length - 2; i += 2) if (distToLine(p, [[l[i], l[i + 1]], [l[i + 2], l[i + 3]]]) < 18) return true; return false; });
let kept = 0, dropped = 0;
const extra = [];
world.otherRoads.forEach((l) => { const f = l.filter(nearOsm).length / l.length; if (f < 0.8) { extra.push(flat(simplify(dedupe(l), 2.5), 0)); kept++; } else dropped++; });
roads.tertiary.push(...extra);
const nhDup = world.nh930.map((l) => l.filter(nearOsm).length / l.length);

// ---------- rail ----------
const rail = ways("railway=rail").flatMap((w) => clipLine(dedupe(w.pts))).map((l) => flat(simplify(l, 0.8), 1));

// ---------- water ----------
const water = polys("natural=water", 4, 400).map((p) => flat(p, 0));
const rivers = ways("waterway=river").flatMap((w) => clipLine(dedupe(w.pts)).map((l) => ({ n: w.name || "", pts: flat(simplify(l, 3), 0) })));

// ---------- land cover polygons ----------
const forest = [...polys("landuse=forest", 12, 2000), ...polys("natural=wood", 12, 2000), ...polys("natural=scrub", 8, 500)].map((p) => flat(p, 0));
const residentialPolys = polys("landuse=residential", 2.5, 300);
const spoil = polys("man_made=spoil_heap", 6, 500).map((p) => flat(p, 0));
const quarry = polys("landuse=quarry", 3, 1000).map((p, i) => ({ n: ways("landuse=quarry")[i]?.name || "", pts: flat(p, 0) }));
const industrial = [...polys("power=substation", 2, 100), ...polys("landuse=railway", 5, 100), ...polys("landuse=landfill", 5, 100)].map((p) => flat(p, 0));
const conveyors = lines("man_made=goods_conveyor", 1, 1);
const power = lines("power=line", 4);
const towers = []; (src.towers || []).filter(inside).forEach((p) => { if (!towers.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 8)) towers.push([Math.round(p[0]), Math.round(p[1])]); });
const cliffs = lines("natural=cliff", 4);

// ---------- buildings: mapped footprints as oriented boxes, then seeded infill ----------
const buildings = []; // [cx, cy, w, d, angleDeg, height, mapped(1)|infill(0)]
const r = rng(20261207);
ways("building=yes").forEach((w) => {
  const pts = dedupe(w.pts); if (pts.length > 2 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  if (pts.length < 3) return;
  const b = obb(pts); if (!b || !inside(b.c)) return;
  const big = b.w * b.d > 600;
  buildings.push([r1(b.c[0]), r1(b.c[1]), r1(Math.max(3, b.w)), r1(Math.max(3, b.d)), Math.round((b.ang * 180) / Math.PI), big ? r1(6 + r() * 5) : r1(3.2 + r() * 3.6), 1]);
});
const mapped = buildings.length;
const streets = [...roads.street, ...roads.tertiary, ...roads.service, ...roads.trunk];
const nearStreet = (p, d) => streets.some((l) => { for (let i = 0; i < l.length - 2; i += 2) { const a = [l[i], l[i + 1]], b = [l[i + 2], l[i + 3]]; if (Math.min(a[0], b[0]) - d > p[0] || Math.max(a[0], b[0]) + d < p[0] || Math.min(a[1], b[1]) - d > p[1] || Math.max(a[1], b[1]) + d < p[1]) continue; if (distToLine(p, [a, b]) < d) return true; } return false; });
// nearest villages first: infill is capped, and the ones near the mine and the siding matter most
const focus = [[3100, 300], [-2700, -500]];
const order = residentialPolys.map((p) => { const c = p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length], [0, 0]); return { p, c, d: Math.min(...focus.map((f) => Math.hypot(c[0] - f[0], c[1] - f[1]))) }; }).sort((a, b) => a.d - b.d);
const CAP = 2600;
let infill = 0;
for (const { p: poly, d: far } of order) {
  if (infill >= CAP) break;
  const A = Math.abs(area(poly));
  const have = buildings.filter((b) => b[6] === 1 && inPoly([b[0], b[1]], poly)).length;
  if (have > A / 700) continue; // already well mapped
  const box = obb(poly), ca = Math.cos(box.ang), sa = Math.sin(box.ang);
  // a loose street grid along the settlement's long axis: plots 13 x 12 m, a lane every fourth row
  const PX = 13.5, PY = 12, occupancy = far < 2500 ? 0.66 : far < 6000 ? 0.5 : 0.34;
  for (let v = -box.d / 2 + 5; v < box.d / 2 - 4; v += PY) {
    const row = Math.round((v + box.d / 2) / PY);
    if (row % 4 === 3) continue; // lane
    for (let u = -box.w / 2 + 5 + (row % 2) * 4; u < box.w / 2 - 4; u += PX) {
      if (Math.round((u + box.w / 2) / PX) % 6 === 5) continue; // cross lane
      if (r() > occupancy) continue;
      const ju = u + (r() - 0.5) * 3.5, jv = v + (r() - 0.5) * 3;
      const c = [box.c[0] + ju * ca - jv * sa, box.c[1] + ju * sa + jv * ca];
      if (!inPoly(c, poly) || distToLine(c, [...poly, poly[0]]) < 5 || !inside(c)) continue;
      if (buildings.some((b) => Math.abs(b[0] - c[0]) < 11 && Math.abs(b[1] - c[1]) < 11)) continue;
      if (nearStreet(c, 7)) continue;
      const w = 6.5 + r() * 5, d = 5 + r() * 4, two = r() < 0.14;
      buildings.push([r1(c[0]), r1(c[1]), r1(w), r1(d), Math.round((box.ang * 180) / Math.PI + (r() < 0.25 ? 90 : 0) + (r() - 0.5) * 8), r1(two ? 6 + r() * 1.2 : 3 + r() * 1.3), 0]);
      if (++infill >= CAP) break;
    }
    if (infill >= CAP) break;
  }
}

// ---------- places ----------
const places = src.places.filter((p) => inside(p.p)).map((p) => ({ n: p.name, k: p.kind, p: [Math.round(p.p[0]), Math.round(p.p[1])] }));

// ---------- the mapped road, measured ----------
const mappedRoad = dedupe(world.haul.slice(2));
const mappedLen = mappedRoad.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - mappedRoad[i - 1][0], p[1] - mappedRoad[i - 1][1]) : 0), 0);

const out = {
  meta: {
    credit: "Map data © OpenStreetMap contributors (ODbL). Elevation: SRTM via AWS Terrain Tiles.",
    source: src.source, prepared: new Date().toISOString().slice(0, 10), datum: DATUM,
    frame: "metres, x east, y north, origin 20.139 N 79.074 E; heights are decimetres above the 195 m datum",
    mappedRoadM: r1(mappedLen),
  },
  dem, roads, rail, water, rivers, forest, residential: residentialPolys.map((p) => flat(p, 0)), spoil, quarry, industrial, conveyors, power, towers, cliffs, buildings: buildings.flat(), places,
};
const file = path.join(ROOT, "src/data/baranj.json");
fs.writeFileSync(file, JSON.stringify(out));
const kb = (o) => (JSON.stringify(o).length / 1024).toFixed(0) + " KB";
console.log(`wrote ${file}: ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
console.log(`height grid ${H.nx} x ${H.ny}, ${hmin.toFixed(0)}-${hmax.toFixed(0)} m (datum ${DATUM}) ${kb(dem)}`);
console.log(`roads: trunk ${roads.trunk.length}, tertiary ${roads.tertiary.length}, street ${roads.street.length}, service ${roads.service.length}, track ${roads.track.length} ${kb(roads)}`);
console.log(`world.json other roads: ${dropped} already in OSM (dropped), ${kept} kept; nh930 overlap with OSM trunk: ${nhDup.map((v) => v.toFixed(2)).join(" ")}`);
console.log(`rail ${rail.length} ${kb(rail)}, water ${water.length}, rivers ${rivers.length}, forest ${forest.length}, residential ${residentialPolys.length}, spoil ${spoil.length}, quarry ${quarry.length}, conveyors ${conveyors.length}, power ${power.length}, towers ${towers.length}`);
console.log(`buildings: ${mapped} mapped + ${infill} seeded infill ${kb(buildings)}`);
console.log(`mapped road from the weighbridge vertex: ${mappedLen.toFixed(1)} m in ${mappedRoad.length} vertices`);
