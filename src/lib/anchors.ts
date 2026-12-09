/**
 * Named anchors: where every checkpoint and device sits. ALL INDICATIVE (chosen to explain the
 * plan, not surveyed). The scene, the labels and the cameras read positions from here only, so
 * a later pass can move the crusher yard or a route by editing this file and lib/geo.
 * Heights: everything stands on `groundH(at)`; the yard and the siding are level pads at 0.
 *
 * Frame: local metres, x = east, y = north. `ang` is a heading in radians (atan2(north, east)).
 * Yard anchors are given in yard coordinates (u along the lane, v across) and converted with yardPt.
 */
import { CROSSING, CROSSING_D, DISPATCH_D, DUMP_C, DUMP_H, IMWB_D, LANE_V, LOAD_D, MAST_AT, PIT, RAKE, ROAD, SIDE_TRACK, SIDING_WB_D, SPUR, TETHER_AT, THIEF, THIEF_TURN_D, WASTE, WASTE_FORK_D, YARD, EX, draped, groundH, makePath, spline, yardPt, type V2 } from "./geo";
import { PIT_FLOOR_H } from "./terrainData";

export type Site = { at: V2; ang: number };
const site = (p: { x: number; y: number; ang: number }): Site => ({ at: [p.x, p.y], ang: p.ang });
const add = (p: V2, dx: number, dy: number): V2 => [p[0] + dx, p[1] + dy];
/** A point `a` metres along heading and `b` metres to its right. */
export const local = (s: Site, a: number, b = 0): V2 => [s.at[0] + Math.cos(s.ang) * a + Math.sin(s.ang) * b, s.at[1] + Math.sin(s.ang) * a - Math.cos(s.ang) * b];

/** Ground height under a point: where its device stands. */
export const H = (p: V2) => groundH(p);

// ---------- pit ----------
const SE = EX * 1.15; // excavator scale (matches scene/kit)
/** Excavator at the loading face: stands left of the tipper, swings between the face (dig) and the truck (dump). */
export const SHOVEL_AT = (() => {
  const t = PIT.at(LOAD_D);
  const s = PIT.at(LOAD_D - 1.2 * EX, -9.5 * SE);
  const body = PIT.at(LOAD_D - 1.2 * EX);
  const dump = Math.atan2(body.y - s.y, body.x - s.x);
  return { at: [s.x, s.y] as V2, dump, dig: dump - 2.2, h: t.h };
})();
/**
 * Monthly drone survey. The drone flies the pit in parallel passes (a "lawnmower" pattern); `at(s)` is where it is
 * after `s` metres of flight. `dug` is the patch of floor and face worked since the last survey (sample data).
 */
export const SURVEY = (() => {
  const c: V2 = [3752, -500], ang = -1.196, PASSES = 5, GAP = 105, LEN = 580;
  const ax: V2 = [Math.cos(ang), Math.sin(ang)], px: V2 = [-ax[1], ax[0]];
  const leg = LEN + GAP, total = PASSES * LEN + (PASSES - 1) * GAP;
  const to = (a: number, b: number): V2 => [c[0] + ax[0] * a + px[0] * b, c[1] + ax[1] * a + px[1] * b];
  /** Position and heading after s metres of flight. */
  const at = (s: number) => {
    s = Math.max(0, Math.min(total, s));
    const i = Math.min(PASSES - 1, Math.floor(s / leg)), r = s - i * leg, dir = i % 2 ? -1 : 1, b = (i - (PASSES - 1) / 2) * GAP;
    if (r <= LEN) { const p = to(dir * (r - LEN / 2), b); return { x: p[0], y: p[1], ang: dir > 0 ? ang : ang + Math.PI }; }
    const p = to((dir * LEN) / 2, b + (r - LEN)); // the short hop across to the next pass
    return { x: p[0], y: p[1], ang: ang + Math.PI / 2 };
  };
  /** Flight distance at which the scan passes over a ground point, or -1 if the point is outside the flown block. */
  const when = (x: number, y: number) => {
    const dx = x - c[0], dy = y - c[1], a = dx * ax[0] + dy * ax[1], b = dx * px[0] + dy * px[1];
    const i = Math.round(b / GAP + (PASSES - 1) / 2);
    if (i < 0 || i >= PASSES || Math.abs(a) > LEN / 2) return -1;
    return i * leg + (i % 2 ? LEN / 2 - a : a + LEN / 2);
  };
  // the block worked since the last survey: round the loading face, running along the wall
  const dc: V2 = [SHOVEL_AT.at[0] + Math.cos(SHOVEL_AT.dig) * 46, SHOVEL_AT.at[1] + Math.sin(SHOVEL_AT.dig) * 46];
  /** Metres dug at a point since the last survey (sample data), 0 to about 6. */
  const dug = (x: number, y: number) => {
    const dx = x - dc[0], dy = y - dc[1], u = dx * Math.cos(SHOVEL_AT.dig) + dy * Math.sin(SHOVEL_AT.dig), v = -dx * Math.sin(SHOVEL_AT.dig) + dy * Math.cos(SHOVEL_AT.dig);
    const w = Math.exp(-((u / 62) ** 2 + (v / 128) ** 2) * 1.6) * (0.78 + 0.3 * Math.sin(x * 0.045 + y * 0.03) * Math.cos(y * 0.05 - x * 0.02));
    return Math.max(0, 6.4 * w - 0.5);
  };
  return { c, ang, ax, px, total, gap: GAP, len: LEN, alt: PIT_FLOOR_H + 96, at, when, dug, dugAt: dc, look: [3776, -535] as V2, lookH: PIT_FLOOR_H + 16 };
})();

// ---------- haul route: coal corridor and the waste-rock dump ----------
/** Waste dumper: follows the haul route out of the pit, then peels off to its dump (path in lib/geo, graded into the ground). */
export { WASTE, WASTE_FORK_D };
/** Dump zone: a GPS outline round the tip. Heaps stand in rows; the dumper adds one behind where it stops. */
export const DUMP = { c: DUMP_C, r: 108, h: DUMP_H, stop: (() => { const p = WASTE.at(WASTE.total); return site(p); })() };
export const HAUL_LOOK: V2 = [3284, -655];

// ---------- exits and crossings (Phase 2) ----------
/** A minor track leaving the haul route, closed by a trench. */
export { SIDE_TRACK };
export const TRENCH: Site = site(makePath(SIDE_TRACK).at(150));
/** Kept exit on the side track down to the village road: tag reader, evidence camera, barrier, solar pole. */
export const GATE_D = THIEF_TURN_D + 215;
export const EXIT_GATE: Site = site(THIEF.at(GATE_D));
/** The gate's solar pole (camera and reader) and its barrier pedestal, both on the right of the road, just past the stop line. */
export const GATE_POLE: V2 = local(EXIT_GATE, 8, 21), GATE_BARRIER: V2 = local(EXIT_GATE, 18, 17);
/** Village road crossing: reader and camera on a solar pole, road stays open. */
export const CROSSING_POLE: Site = (() => { const p = THIEF.at(CROSSING_D, -26); return { at: [p.x, p.y] as V2, ang: p.ang }; })();
export const CROSSING_SITE: Site = site(THIEF.at(CROSSING_D));
export { CROSSING, CROSSING_D };
/** Close chapter, Phase 2 map: trench lines between the workings and the village road, and gated exits. */
export const TRENCHES: V2[][] = [
  [[2330, 138], [2423, 14], [2567, -179], [2748, -427], [2927, -666]],
  [[3240, -1027], [3424, -1063], [3591, -1094], [3700, -1132]],
];
export const GATES: Site[] = [EXIT_GATE, { at: [3591, -1144], ang: -0.18 }, { at: [2204, 219], ang: 2.2 }];

// ---------- hotspot pilot (Phase 3) ----------
/** The fibre pilot: just under 2 km round the working pit, about 70 m outside its rim, ending between the pit and Baranj Mokasa. */
export const FIBRE_PTS: V2[] = ([[3710, -828], [3840, -895], [4010, -800], [4150, -700], [4010, -480], [3850, -290], [3680, -125], [3470, -400]] as V2[]).map((p) => {
  const dx = p[0] - 3760, dy = p[1] - 560 * -1, L = Math.hypot(dx, dy) || 1;
  return [p[0] + (dx / L) * 70, p[1] + (dy / L) * 70] as V2;
});
export const FIBRE_LEN = FIBRE_PTS.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - FIBRE_PTS[i - 1][0], p[1] - FIBRE_PTS[i - 1][1]) : 0), 0);
export const FIBRE_TAG: V2 = [(FIBRE_PTS[3][0] + FIBRE_PTS[4][0]) / 2, (FIBRE_PTS[3][1] + FIBRE_PTS[4][1]) / 2];
/** Close-up section at the far end of the pilot: interrogator cabinet, an opened length of trench, and where a vehicle crosses. */
export const FIBRE = (() => {
  const a = FIBRE_PTS[FIBRE_PTS.length - 2], b = FIBRE_PTS[FIBRE_PTS.length - 1];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const e: V2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  const ang = Math.atan2(e[1], e[0]);
  const along = (m: number): V2 => [b[0] - e[0] * m, b[1] - e[1] * m];
  const hit = along(134);
  let out: V2 = [e[1], -e[0]];
  if ((hit[0] - 3760) * out[0] + (hit[1] + 560) * out[1] < 0) out = [-out[0], -out[1]]; // away from the pit
  return {
    ang, cab: along(8), hit, openA: along(104), openB: along(44), open: along(74), look: along(64),
    /** Path of the vehicle that crosses the cable, from the pit side outwards (it stops short of the village). */
    cross: draped([[hit[0] - out[0] * 46, hit[1] - out[1] * 46], [hit[0], hit[1]], [hit[0] + out[0] * 58, hit[1] + out[1] * 58]], 5),
    crossD: 46,
    /** Kilometres along the pilot at the crossing (for the label). */
    km: (FIBRE_LEN - 134) / 1000,
  };
})();
/** Pilot mast: ground radar and the day/heat camera. The plan budgets two; start with one. */
export const PILOT_MAST: V2 = MAST_AT;
export const MAST_H = 46;
export const RADARS: V2[] = [PILOT_MAST];
/** Tethered drone: ground station with reel; the drone hovers above it. */
export const TETHER: V2 = TETHER_AT;
export const TETHER_H = 112;
export const DRONE_AT: V2 = TETHER;
/** Level ground the mast and the drone station share. */
export const HOTSPOT_H = groundH(MAST_AT);
/** Something moving off the road after dark. */
export const INTRUDER = draped(spline([[3868, -1088], [3762, -1062], [3652, -1078], [3540, -1052], [3428, -1064]], 8));
/** Radio gateway for the backup trackers, beside the haul route. */
export const BACKUP_D0 = PIT.total - 800;
export const GATEWAY: V2 = (() => { const p = PIT.at(BACKUP_D0 + 150, 78); return [p.x, p.y] as V2; })();

// ---------- crusher yard ----------
/** Tag reader on the hopper wall, confirms the unload. Yard coordinates. */
export const HOPPER_READER: V2 = [YARD.hopper - 15, LANE_V + 17];
export const WB_IN_AT: V2 = yardPt(YARD.wbIn, LANE_V), WB_OUT_AT: V2 = yardPt(YARD.wbOut, LANE_V), HOPPER_AT: V2 = yardPt(YARD.hopper + 8, LANE_V), GATE_AT: V2 = yardPt(YARD.gate, LANE_V);
/** Conveyors in yard coordinates [u, v, height]. The product belt (screens to stacker) carries the belt weigher and the sampler. */
export const SCREEN: V2 = [-50, 186];
export const HEAD: [number, number, number] = [YARD.bunker[0] - 4, YARD.bunker[1], 44];
export const CONV: { a: [number, number, number]; b: [number, number, number] }[] = [
  { a: [YARD.hopper + 8, LANE_V + 10, 1.5], b: [YARD.hopper + 8, YARD.house[1] - 20, 32] },
  { a: [YARD.house[0] - 20, YARD.house[1] + 4, 22], b: [SCREEN[0] + 6, SCREEN[1], 36] },
  { a: [SCREEN[0] - 10, SCREEN[1] + 2, 34], b: HEAD },
];
export const BELT = CONV[2];
export const beltAt = (f: number): [number, number, number] => [BELT.a[0] + (BELT.b[0] - BELT.a[0]) * f, BELT.a[1] + (BELT.b[1] - BELT.a[1]) * f, BELT.a[2] + (BELT.b[2] - BELT.a[2]) * f];
export const WEIGHER_F = 0.24, SAMPLER_F = 0.72;
export const WEIGHER_AT: V2 = (() => { const p = beltAt(WEIGHER_F); return yardPt(p[0], p[1]); })();
export const SAMPLER_AT: V2 = (() => { const p = beltAt(SAMPLER_F); return yardPt(p[0], p[1]); })();
export const SAMPLER_H = beltAt(SAMPLER_F)[2], WEIGHER_H = beltAt(WEIGHER_F)[2];
export const CONTROL_AT: V2 = yardPt(YARD.control[0], YARD.control[1]);
/** Dispatch: the existing scale where the road leg starts, run by the unmanned kit. Beside the mapped weighbridge point. */
export { DISPATCH_D };
export const DISPATCH: Site = site(ROAD.at(DISPATCH_D));
export const EXIT_AT: V2 = DISPATCH.at;

// ---------- Majri siding ----------
export const MAJRI_IN: Site = site(ROAD.at(SIDING_WB_D));
export const SIDING_WB_AT: V2 = MAJRI_IN.at;
const OUT_OFF = 34;
/** Empty trucks leave over the second scale, beside the first. */
export const MAJRI_OUT_PATH = makePath(spline([
  ((p) => [p.x, p.y] as V2)(ROAD.at(ROAD.total - 4, OUT_OFF)),
  ((p) => [p.x, p.y] as V2)(ROAD.at(SIDING_WB_D, OUT_OFF)),
  ((p) => [p.x, p.y] as V2)(ROAD.at(SIDING_WB_D - 44, OUT_OFF)),
  ((p) => [p.x, p.y] as V2)(ROAD.at(SIDING_WB_D - 150, -8)),
  ((p) => [p.x, p.y] as V2)(ROAD.at(SIDING_WB_D - 300, -8)),
], 8));
export const MAJRI_OUT_D = 51;
export const MAJRI_OUT: Site = site(MAJRI_OUT_PATH.at(MAJRI_OUT_D));
/** Stockyard and loading-line cameras (16 in the plan). The first is the one the tour looks at. */
export const CCTV: Site[] = (() => {
  const out: Site[] = [];
  const pole = (f: number, off: number, turn: number) => { const p = SPUR.at(SPUR.total * f, off); out.push({ at: [p.x, p.y], ang: p.ang + turn }); };
  [0.78, 0.62, 0.7, 0.86, 0.94].forEach((f) => pole(f, 62, -Math.PI / 2)); // between the track and the stock, looking at the piles
  [0.62, 0.72, 0.82, 0.92, 0.99].forEach((f) => pole(f, 182, Math.PI / 2)); // far side of the stock, looking back
  [0.3, 0.42, 0.54, 0.66, 0.78, 0.9].forEach((f) => pole(f, -22, -Math.PI / 2)); // loading line
  return out;
})();
export const STOCK_LOOK: V2 = (() => { const p = SPUR.at(SPUR.total * 0.79, 84); return [p.x, p.y] as V2; })();
/**
 * Stockyard plan (INDICATIVE): numbered bays between precast concrete walls, a chain-link fence round the
 * whole siding with the gate as its only road opening, and wind nets on the windward (south and west) side.
 * Positions are along the spur (d, metres) and across it (off, metres; + is the stock side, south).
 */
const spurPt = (d: number, off: number): V2 => { const p = SPUR.at(d, off); return [p.x, p.y]; };
export const BAY_OFF = 92, BAY_WALL: [number, number] = [72, 112];
/** Wall positions along the spur: three bays west of the truck gap, four east of it. */
export const BAY_WALLS_D: number[] = [498.5, 568.5, 638.5, 708.5, 833.6, 903.6, 973.6, 1043.6, 1113.6];
export const BAYS: { n: number; d0: number; d1: number; c: V2 }[] = (() => {
  const out: { n: number; d0: number; d1: number; c: V2 }[] = [];
  for (let i = 0; i < BAY_WALLS_D.length - 1; i++) {
    const d0 = BAY_WALLS_D[i], d1 = BAY_WALLS_D[i + 1];
    if (d1 - d0 > 90) continue; // the gap where trucks come in and tip
    out.push({ n: out.length + 1, d0, d1, c: spurPt((d0 + d1) / 2, BAY_OFF) });
  }
  return out;
})();
/** The bay the tour's rake is loaded from. */
export const TOUR_BAY = 4;
export const BAY_AT = (n: number) => BAYS[n - 1].c;
/** Fence corners (d, off), clockwise from the north-west; the gate gap is cut where it crosses the two truck scales. */
export const FENCE_D: [number, number] = [321, 1185], FENCE_OFF: [number, number] = [-45, 140];
export const FENCE_PATH: V2[] = (() => {
  const [d0, d1] = FENCE_D, [o0, o1] = FENCE_OFF, pts: V2[] = [];
  for (let d = d0; d < d1; d += 12) pts.push(spurPt(d, o0));
  for (let o = o0; o < o1; o += 12) pts.push(spurPt(d1, o));
  for (let d = d1; d > d0; d -= 12) pts.push(spurPt(d, o1));
  for (let o = o1; o >= o0; o -= 12) pts.push(spurPt(d0, o));
  pts.push(spurPt(d0, o0));
  return pts;
})();
/** Centre of the siding gate (between the in and out scales) and the half-width of the fence's opening there. */
export const GATE_GAP = { c: [(MAJRI_IN.at[0] + MAJRI_OUT.at[0]) / 2, (MAJRI_IN.at[1] + MAJRI_OUT.at[1]) / 2] as V2, r: 40 };
/** Wind net: along the south side inside the fence, and round the west end as far as the track. */
export const NET_OFF = 126;
export const NET_PATH: V2[] = (() => {
  const pts: V2[] = [];
  for (let d = FENCE_D[1] - 6; d > FENCE_D[0] + 8; d -= 20) pts.push(spurPt(d, NET_OFF));
  for (let o = NET_OFF; o >= 20; o -= 20) pts.push(spurPt(FENCE_D[0] + 8, o));
  return pts;
})();
/** The wide view of the whole fenced yard. */
export const YARD_WIDE: V2 = spurPt((FENCE_D[0] + FENCE_D[1]) / 2, 40);
export const IMWB: Site = site(RAKE.at(IMWB_D));
export const IMWB_AT: V2 = IMWB.at;

// ---------- the plants (on the regional map) ----------
const S = 5; // map units per km
export const MAP = (lon: number, lat: number): V2 => [(lon - 77.5) * 105 * S, (lat - 16.6) * 111 * S];
export const MAP_H = 30;
export const MAP_RTPS = MAP(77.34, 16.35), MAP_BTPS = MAP(76.76, 15.18);
/** Wagon tippler at RTPS, drawn at wagon scale beside the plant marker. */
export const TIPPLER: Site = { at: add(MAP_RTPS, 190, -90), ang: 0.7 };
export const TIPPLER_DECK = 16; // height of the tippler's rail deck above the map

export { add };
