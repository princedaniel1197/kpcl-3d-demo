/**
 * Geography for the demo: the routes vehicles drive, and the frames things are placed in.
 *
 * REAL (world.json and data/baranj.json): terrain heights, lease outline (EIA bounding box), quarry
 * outline (OSM), public roads, rail, the KECM spur, the ILMS siding point, the mine weighbridge point
 * and the traced weighbridge-to-siding road (6.19 km). Local frame: metres, x = east, y = north,
 * origin 20.139 N 79.074 E. Heights are metres above a 195 m datum, 1:1.
 *
 * INDICATIVE (placed from satellite reference, not surveyed): the layout of the coal handling yard on
 * its real site, the in-lease haul route from the working pit to the yard, the loading face, the side
 * tracks and where devices sit. The UI carries an "indicative layout" note for the same reason.
 */
import * as THREE from "three";
import world from "../data/world.json";
import { APRON, BARE_SITES, PIT_FLOOR_H, PIT_RIM, buildTerrain, groundH, surface0, type Grade, type Pad } from "./terrainData";

import type { V2 } from "./geom";
export type { V2 };
export const W = world as unknown as {
  origin: { lat: number; lon: number };
  lease: V2[]; pit: V2[]; wcl: V2[]; sidingPoint: V2;
  rails: { svc: string; pts: V2[] }[]; spur: V2[];
  haul: V2[]; haulKm: number; mineWeighbridge: V2;
  nh930: V2[][]; otherRoads: V2[][]; labels: { t: string; p: V2 }[];
};

const MLAT = 110574;
const MLON = 111320 * Math.cos((W.origin.lat * Math.PI) / 180);
export const toLatLon = (x: number, y: number) => ({ lat: W.origin.lat + y / MLAT, lon: W.origin.lon + x / MLON });

/** Objects are drawn this many times life size so they read at map scale. */
export const EX = 3;

export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
export const smooth = (u: number) => { u = clamp(u); return u * u * (3 - 2 * u); };
export const ramp = (t: number, a: number, b: number) => smooth((t - a) / (b - a));

// ---------- polylines ----------
export type Path = ReturnType<typeof makePath>;
export function makePath(pts: V2[], hs?: number[]) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[cum.length - 1];
  function seg(d: number) {
    d = clamp(d, 0, total);
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (cum[m] <= d) lo = m; else hi = m;
    }
    const L = cum[hi] - cum[lo] || 1;
    return { lo, hi, f: (d - cum[lo]) / L, L };
  }
  /** off > 0 is to the right of travel. */
  function at(d: number, off = 0) {
    const { lo, hi, f, L } = seg(d);
    const a = pts[lo], b = pts[hi];
    const dx = (b[0] - a[0]) / L, dy = (b[1] - a[1]) / L;
    const h = hs ? lerp(hs[lo], hs[hi], f) : 0;
    const pitch = hs ? Math.atan2(hs[hi] - hs[lo], L) : 0;
    return { x: lerp(a[0], b[0], f) + dy * off, y: lerp(a[1], b[1], f) - dx * off, ang: Math.atan2(dy, dx), h, pitch };
  }
  return { pts, cum, total, at, hs };
}

/** Catmull-Rom through control points, resampled every `step` metres. */
export function spline(ctrl: V2[], step = 20): V2[] {
  const c = new THREE.CatmullRomCurve3(ctrl.map((p) => new THREE.Vector3(p[0], 0, p[1])), false, "centripetal");
  const n = Math.max(2, Math.round(c.getLength() / step));
  return c.getSpacedPoints(n).map((v) => [v.x, v.z] as V2);
}

// ---------- coal handling yard (REAL site on the stream's east bank; INDICATIVE layout) ----------
const YU: V2 = [0.4512, -0.8924]; // along the yard: towards the south-east, where pit tippers arrive from
const YV: V2 = [0.8924, 0.4512]; // across the yard, away from the public road and the stream
const YO: V2 = [2121, 493];
export const YARD_ANG = Math.atan2(YU[1], YU[0]);
/** Azimuth (degrees, as cameras use it) of a view from the public-road side, looking across the yard. */
export const YARD_AZ = (Math.atan2(-YV[0], YV[1]) * 180) / Math.PI;
export const yardPt = (u: number, v: number): V2 => [YO[0] + YU[0] * u + YV[0] * v, YO[1] + YU[1] * u + YV[1] * v];
export const YARD_O = YO;
export const LANE_V = 70;
/** Stops along the pit-truck lane, in yard u (trucks travel from +u to -u). */
export const YARD = { gate: 172, wbIn: 100, hopper: 10, tipStop: -16, wbOut: -100, exit: -172, house: [10, 165] as V2, sampler: [-52, 196] as V2, control: [-186, 36] as V2, bunker: [-112, 205] as V2 };

// ---------- the working pit and the haul route to the yard (INDICATIVE) ----------
/** Loading face: the north tip of the pit floor. From there across the floor, up a ramp on the south-west wall, south of the main lake and along the pale western bench to the yard. */
const PIT_CTRL: V2[] = [
  [3722, -372], [3760, -450], [3810, -540], [3850, -630], [3836, -712], [3770, -768], [3660, -735], [3540, -690], [3430, -640], [3340, -592],
  [3250, -566], [3120, -548], [2960, -505], [2810, -440], [2660, -290], [2550, -130], [2468, 20], [2396, 140], yardPt(300, LANE_V), yardPt(215, LANE_V),
];
const pitPts = spline(PIT_CTRL, 12);
const resample = (pts: V2[], step: number): V2[] => { const out: V2[] = []; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 0; k < n; k++) out.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]); } out.push(pts[pts.length - 1]); return out; };
const cumOf = (pts: V2[]) => { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return c; };
const movingAvg = (a: number[], r: number) => a.map((_, i) => { let s = 0, n = 0; for (let k = -r; k <= r; k++) { s += a[clamp(i + k, 0, a.length - 1)]; n++; } return s / n; });
/** Road profile: flat on the pit floor, one steady ramp up the wall to the rim, then the lie of the land (smoothed), level into the yard. */
const RAMP_GRADE = 0.076;
const pitH = (() => {
  const cum = cumOf(pitPts);
  const iOut = pitPts.findIndex((p) => PIT_RIM.sd(p[0], p[1]) > 6);
  const land = movingAvg(pitPts.map((p) => surface0(p[0], p[1]).h), 7);
  const top = land[iOut], d1 = cum[iOut], d0 = d1 - (top - PIT_FLOOR_H) / RAMP_GRADE;
  const yardD = cum[cum.length - 1] - 150;
  const h = pitPts.map((_, i) => (cum[i] <= d0 ? PIT_FLOOR_H : cum[i] <= d1 ? lerp(PIT_FLOOR_H, top, (cum[i] - d0) / (d1 - d0)) : lerp(land[i], 0, smooth((cum[i] - yardD + 120) / 120))));
  // ease the two ends of the ramp so a truck does not kink onto it
  return movingAvg(h, 2);
})();
export const FACE: V2 = pitPts[0];
export const LOAD_D = 34; // where the tipper stands to be loaded
/** Loading zone: a circle on the pit floor round the face (set by GPS in the plan). ZONE_R is how far along the route a tipper leaves it. */
export const ZONE_RAD = 80;
export const ZONE_C: V2 = (() => { const c = cumOf(pitPts), i = c.findIndex((d) => d >= LOAD_D + 56), a = pitPts[i - 1], b = pitPts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [pitPts[i][0] + ((b[1] - a[1]) / L) * 28, pitPts[i][1] - ((b[0] - a[0]) / L) * 28] as V2; })();
export const ZONE_R = (() => { const c = cumOf(pitPts); for (let i = 0; i < pitPts.length; i++) if (c[i] > LOAD_D && Math.hypot(pitPts[i][0] - ZONE_C[0], pitPts[i][1] - ZONE_C[1]) > ZONE_RAD) return c[i]; return 170; })();

/** Waste dumper (build tour): follows the haul route out of the pit, then peels off south to its tip. INDICATIVE. */
export const DUMP_C: V2 = [3292, -842];
const pitCum = cumOf(pitPts);
const nearIdx = (pts: V2[], p: V2) => { let b = 0, bd = 1e18; pts.forEach((q, i) => { const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (d < bd) { bd = d; b = i; } }); return b; };
const iFork = nearIdx(pitPts, [3312, -584]);
export const WASTE_FORK_D = 300;
/** Distance along the haul route at which the waste dumper peels off. */
export const PIT_FORK_D = pitCum[iFork];
const wastePts: V2[] = (() => {
  const i0 = pitCum.findIndex((d) => d >= pitCum[iFork] - WASTE_FORK_D);
  const lead = pitPts.slice(i0, iFork + 1).filter((_, i) => i % 3 === 0);
  return spline([...lead, pitPts[iFork], [3282, -640], [3274, -720], [3284, -790], [3296, -838]], 10);
})();

// ---------- the night chapter and the exits (INDICATIVE) ----------
const R2 = W.otherRoads[2]; // real village road along the workings' south-west edge (listed south-east to north-west)
/** Where a side track leaves the haul route, between the pit and the lake. */
const iTurn = nearIdx(pitPts, [3196, -560]);
export const TURN: V2 = pitPts[iTurn];
export const TURN_D = pitCum[iTurn];
export const THIEF_TURN_D = 245;
export const CROSSING: V2 = [3116.2, -1008.8]; // where the side track meets the village road (a mapped vertex of that road)
const thiefPts: V2[] = (() => {
  const i0 = pitCum.findIndex((d) => d >= TURN_D - THIEF_TURN_D);
  const lead = pitPts.slice(i0, iTurn).filter((_, i) => i % 2 === 0);
  const iX = R2.findIndex((p) => Math.hypot(p[0] - CROSSING[0], p[1] - CROSSING[1]) < 1);
  const south = R2.slice(0, iX).reverse(); // onward to the south-east
  return [...lead, ...spline([pitPts[iTurn - 2], TURN, [3176, -640], [3160, -770], [3138, -900], [3126, -972], [3146, -1026], south[1]], 12), ...south.slice(2)];
})();
/** A minor track off the haul route that the plan closes with a trench (build tour). */
export const SIDE_TRACK: V2[] = spline([pitPts[nearIdx(pitPts, [3040, -528])], [3034, -610], [3020, -700], [3004, -790], [2992, -850]], 12);
/** Level patches under the tip and the device sites, so their kit stands square. */
export const MAST_AT: V2 = [3640, -1010], TETHER_AT: V2 = [3546, -978];
const PADS: Pad[] = [
  { c: DUMP_C, r: 130, blend: 60 },
  { c: [(MAST_AT[0] + TETHER_AT[0]) / 2, (MAST_AT[1] + TETHER_AT[1]) / 2], r: 110, blend: 60 },
];

// ---------- yard lane and public-road leg ----------
export const LANE = makePath([yardPt(215, LANE_V), yardPt(-215, LANE_V)]);
export const laneD = (u: number) => 215 - u;

/**
 * Dispatch to Majri siding. REAL: the traced road from the mine weighbridge vertex (W.haul[2]) to the
 * ILMS siding point, 6,186 m. The road tipper joins it from the yard along the village road, is weighed
 * on a deck just short of the weighbridge vertex (the deck itself is INDICATIVE: at this scale it would
 * otherwise stand in the stream), and stops at the siding gate before the rails.
 */
export const MAPPED: V2[] = W.haul.slice(2).filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 0.05);
export const MAPPED_KM = MAPPED.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - MAPPED[i - 1][0], p[1] - MAPPED[i - 1][1]) : 0), 0) / 1000;
const onRoad = MAPPED.slice(1, -1); // without the 15 m stub at the weighbridge and the point on the rails
const hl = onRoad[onRoad.length - 1];
// stop short of the track: the last real point is the siding geofence centre, on the rails
const roadEnd: V2 = [lerp(hl[0], W.sidingPoint[0], 0.55), lerp(hl[1], W.sidingPoint[1], 0.55)];
// round the last, sharp turn toward the siding
const tA = onRoad[onRoad.length - 2], tB = hl;
const toward = (p: V2, q: V2, m: number): V2 => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [p[0] + ((q[0] - p[0]) / L) * m, p[1] + ((q[1] - p[1]) / L) * m]; };
const roadTail = spline([onRoad[onRoad.length - 3], tA, toward(tB, tA, 42), toward(tB, roadEnd, 42), roadEnd], 10);
const roadLead = spline([[2096, 446], [2052, 462], [2014, 490], [1984, 522], toward(onRoad[0], [1988.2, 514.7], 62)], 8);
const roadPts: V2[] = [...roadLead, ...resample([toward(onRoad[0], [1988.2, 514.7], 52), ...onRoad.slice(0, -3)], 16).slice(0, -1), ...roadTail];
// ---------- build the ground with the haul roads graded in ----------
const wasteH = (() => {
  const cum = cumOf(wastePts), iF = wastePts.length - 1, base = surface0(DUMP_C[0], DUMP_C[1]).h;
  const iJoin = nearIdx(wastePts, pitPts[iFork]);
  return wastePts.map((p, i) => { if (i <= iJoin) return pitH[nearIdx(pitPts, p)]; return lerp(pitH[iFork], base, smooth((cum[i] - cum[iJoin]) / (cum[iF] - cum[iJoin] - 30))); });
})();
// the public road is eased into the land too: a wide, gentle band, so the coarse regional ground does not tilt across it
const roadH = movingAvg(roadPts.map((p) => surface0(p[0], p[1]).h), 6);
const GRADES: Grade[] = [
  { pts: pitPts, hs: pitH, half: 32, blend: 46 },
  { pts: wastePts, hs: wasteH, half: 24, blend: 36 },
  { pts: roadPts, hs: roadH, half: 26, blend: 120 },
];
buildTerrain(GRADES, PADS);
BARE_SITES.push({ c: DUMP_C, r: 128 }, { c: MAST_AT, r: 30 }, { c: TETHER_AT, r: 26 }, { c: [1946, 571], r: 56 });
export { groundH, APRON };

/** A path that lies exactly on the finished ground: sampled every `step` metres, so a vehicle on it never floats or sinks between vertices. */
export const draped = (pts: V2[], step = 8) => { const d = resample(pts, step); return makePath(d, d.map((p) => groundH(p))); };
export const PIT = makePath(pitPts, pitH);
export const WASTE = makePath(wastePts, wasteH);
export const THIEF = draped(thiefPts);
export const ROAD = draped(roadPts);
/** The road as drawn: the lead from the yard, then the whole traced road to its mapped end at the ILMS point. */
export const ROAD_DRAWN: V2[] = [...roadLead, ...MAPPED.slice(1)];
/** Along ROAD: where the mapped road begins (the vertex beside the weighbridge point), and the dispatch deck just before it. */
export const ROAD_D0 = ROAD.cum[nearIdx(ROAD.pts, onRoad[0])];
export const DISPATCH_D = ROAD_D0 - 36;
export const SIDING_WB_D = ROAD.total - 55;
/** Kilometres along the mapped road for a distance along ROAD (the mapped length is shown, not the drawn approach). */
export const roadKmAt = (d: number) => MAPPED_KM * clamp((d - ROAD_D0) / (SIDING_WB_D - ROAD_D0));


/** Response vehicle: from the yard side, along the village road. */
export const RESPONSE = draped([...R2].reverse());
export const DUMP_H = groundH(DUMP_C);
/** The side track itself: from the haul route down to the village road. */
export const THIEF_TRACK: V2[] = THIEF.pts.filter((p, i) => THIEF.cum[i] > THIEF_TURN_D - 20 && p[1] > CROSSING[1] - 30);

// ---------- siding and rake ----------
export const SPUR = makePath(W.spur);
/** Rake runs east -> west along the KECM spur, then on through Majri yard (real track). */
export const RAKE = makePath([...[...W.spur].reverse(), ...W.rails[0].pts.slice(1)]);
export const WAGONS = 58;
export const WAGON_L = 18.5; // spacing; shortened so a full rake fits the spur
export const IMWB_D = SPUR.total - 28; // in-motion weighbridge, west end of the spur
/** Coal stock beside the spur (south side), kept clear of the road end. */
export const yardSpot = (k: number) => SPUR.at(SPUR.total * (0.7 + (k % 6) * 0.05), 100);
export function nearestD(path: Path, p: V2) {
  let b = 0, bd = 1e9;
  for (let d = 0; d <= path.total; d += 5) { const q = path.at(d); const e = Math.hypot(q.x - p[0], q.y - p[1]); if (e < bd) { bd = e; b = d; } }
  return b;
}

export const to3 = (p: V2, h = 0): [number, number, number] => [p[0], h, -p[1]];
export const CROSSING_D = nearestD(THIEF, CROSSING);
