/** Where every actor is at chapter time t. Pure functions, so replay and scrubbing are exact. */
import { CROSSING_D, DISPATCH_D, IMWB_D, LANE, LOAD_D, PIT, RAKE, RESPONSE, ROAD, ROAD_D0, SIDING_WB_D, THIEF, THIEF_TURN_D, WAGONS, WAGON_L, YARD, ZONE_R, clamp, laneD, lerp, nearestD, ramp, roadKmAt, smooth, type Path } from "./geo";
import { CLOSE, INDIA, NIGHT, type Mode } from "./story";

export type Pose = { x: number; y: number; h: number; ang: number; pitch: number; tip: number; load: number; vis: boolean; moving: boolean; k?: number; rock?: boolean };
export const HIDDEN: Pose = { x: 0, y: 0, h: 0, ang: 0, pitch: 0, tip: 0, load: 0, vis: false, moving: false };

/** Smooth stop-to-stop keyframes: [[t, value], ...] */
export function kf(k: [number, number][], t: number) {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (t <= k[i][0]) return lerp(k[i - 1][1], k[i][1], smooth((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0])));
  return k[k.length - 1][1];
}
export const moving = (f: (t: number) => number, t: number) => Math.abs(f(t + 0.05) - f(t - 0.05)) > 0.5;
export const on = (path: Path, d: number, extra: Partial<Pose>, off = 0, rev = false): Pose => {
  const p = path.at(d, rev ? -off : off);
  return { x: p.x, y: p.y, h: p.h, ang: rev ? p.ang + Math.PI : p.ang, pitch: rev ? -p.pitch : p.pitch, tip: 0, load: 1, vis: true, moving: true, ...extra };
};

// ---------- hero tipper: pit -> crusher (chapters 2-4) ----------
export const BUCKETS = [3.4, 6.4, 9.4]; // seconds at which a bucket lands
const LEAVE = 10.6;
// One continuous run from the face to the crusher gate across chapters 2 and 3: a long ease up to
// cruising speed, a steady cruise, an ease down. No stop at the chapter boundary.
const RUN_END = 17 + 19, RUN_UP = 8, RUN_DOWN = 3.5;
const rampArea = (x: number, a: number) => { const q = clamp(x / a); return a * (q * q * q - (q * q * q * q) / 2); };
function heroRun(T: number) {
  const dur = RUN_END - LEAVE, x = clamp(T - LEAVE, 0, dur);
  const total = dur - RUN_UP / 2 - RUN_DOWN / 2;
  const f = x < RUN_UP ? rampArea(x, RUN_UP) : x < dur - RUN_DOWN ? RUN_UP / 2 + (x - RUN_UP) : total - rampArea(dur - x, RUN_DOWN);
  return LOAD_D + (PIT.total - LOAD_D) * (f / total);
}
const heroD1 = (t: number) => heroRun(t);
const heroD2 = (t: number) => heroRun(17 + t);
const LANE_KF: [number, number][] = [[0, 215], [1.7, YARD.gate + 27], [3.3, YARD.gate + 27], [5.6, YARD.wbIn], [8.4, YARD.wbIn], [10.8, YARD.tipStop], [16.4, YARD.tipStop], [18.4, YARD.wbOut], [20.8, YARD.wbOut], [23.6, -215]];
export const heroU = (t: number) => kf(LANE_KF, t);
export const T4 = { tag: 2.4, full: 7.2, bodyUp: 12.6, empty: 19.8, closed: 20.8 };
/** Time in chapter 2 at which the tipper crosses the loading-zone ring. */
export const T_OPEN = (() => { for (let t = LEAVE; t < 17; t += 0.05) if (heroD1(t) >= ZONE_R) return t; return 14; })();

export function heroPit(ch: number, t: number): Pose {
  if (ch === 0) return on(PIT, LOAD_D, { load: 0, moving: false });
  if (ch === 1) {
    const load = (ramp(t, BUCKETS[0], BUCKETS[0] + 0.7) + ramp(t, BUCKETS[1], BUCKETS[1] + 0.7) + ramp(t, BUCKETS[2], BUCKETS[2] + 0.7)) / 3;
    return on(PIT, heroD1(t), { load, moving: t > LEAVE + 0.2 });
  }
  if (ch === 2) return on(PIT, heroD2(t), { moving: t < 18.9 });
  if (ch === 3) {
    const tip = ramp(t, 11.2, 12.8) - ramp(t, 14.9, 16.2);
    return on(LANE, laneD(heroU(t)), { tip, load: 1 - ramp(t, 12.4, 14.8), moving: moving(heroU, t) });
  }
  return HIDDEN;
}
/** Metres driven since the trip opened (for the card). */
export const heroDist = (ch: number, t: number) => (ch === 1 ? Math.max(0, heroD1(t) - ZONE_R) : ch === 2 ? heroD2(t) - ZONE_R : PIT.total - ZONE_R);

// ---------- hero road tipper: crusher -> siding (chapter 6) ----------
// starts on the dispatch scale, where its pass is issued
const roadD = (t: number) => kf([[0, DISPATCH_D], [2.8, DISPATCH_D], [15.6, SIDING_WB_D], [18.4, SIDING_WB_D], [20, ROAD.total]], t);
export const T6 = { pass: 1.4, dup: 6.5, recv: 16.6 };
export function heroRoad(ch: number, t: number): Pose {
  if (ch !== 5) return HIDDEN;
  return on(ROAD, roadD(t), { moving: moving(roadD, t) });
}
/** Shown against the mapped length of the real road (6.19 km from the weighbridge point). */
export const roadKm = (t: number) => roadKmAt(roadD(t));

// ---------- night chapter ----------
export const T5 = { off: 4.6, dark: 8.4, cam: 13.2, team: 14.6, stop: 20.4 };
const STOP_D = CROSSING_D + 250;
export const thiefD = (mode: Mode, t: number) =>
  mode === "today"
    ? lerp(0, CROSSING_D + 520, clamp(t / 12))
    : t < 13 ? lerp(0, CROSSING_D, clamp(t / 13) * 0.97 + 0.03 * smooth(t / 13)) : lerp(CROSSING_D, STOP_D, 1 - (1 - clamp((t - 13) / 7.4)) ** 2);
/** Night timings by scenario: 0 = diverted truck (never dark), 1 = jammer (dark before it turns off). */
export const nightT = (scen: number) => (scen === 1 ? { ...T5, off: Infinity, dark: 2.8 } : { ...T5, dark: Infinity });
// yard scenarios run the truck along the crusher lane
const SHALE_T0 = 4.6; // joins the checkpoint sequence at the weighbridge
const ballastU = (t: number) => kf([[0, YARD.tipStop], [2.8, YARD.wbOut], [9.6, YARD.wbOut], [12.6, -215]], t);
const dupD = (t: number) => kf([[0, DISPATCH_D], [7.6, DISPATCH_D], [12.6, DISPATCH_D + 460]], t);
/** The truck in the theft chapter. scen picks which attempt is playing. */
export function thief(ch: number, mode: Mode, t: number, scen = 0): Pose {
  if (ch !== NIGHT) return HIDDEN;
  if (scen === 2) {
    const T = t + SHALE_T0;
    return on(LANE, laneD(heroU(T)), { tip: ramp(T, 11.2, 12.8) - ramp(T, 14.9, 16.2), load: 1 - ramp(T, 12.4, 14.8), rock: true, moving: moving(heroU, T) });
  }
  if (scen === 3) return on(LANE, laneD(ballastU(t)), { load: 0.22, rock: true, moving: moving(ballastU, t) });
  if (scen === 4) return on(ROAD, dupD(t), { moving: moving(dupD, t) });
  if (scen === 5) return offHook.truck(t, mode === "today");
  return on(THIEF, thiefD(mode, t), { moving: mode === "today" || t < T5.stop, vis: mode === "system" || t < 11.6 });
}
/** The off-route truck lives in lib/offroute (which imports this file); it is plugged in here to avoid an import cycle. */
export const offHook: { truck: (t: number, today: boolean) => Pose } = { truck: () => HIDDEN };
/** Scenario timings the scene and labels share. */
export const TS = { shaleWeigh: 2.6, shaleTip: 8.4, shaleFlag: 12.6, ballastOn: 3.2, ballastFlag: 6.4, dupPass: 1.6, dupRefused: 6.2 };
export const thiefOffRoute = (t: number) => thiefD("system", t) > THIEF_TURN_D + 30;
const stopPt = THIEF.at(STOP_D);
const RESP_END = nearestD(RESPONSE, [stopPt.x, stopPt.y]) - 46;
const RESP_START = RESP_END - 1150;
export function response(ch: number, mode: Mode, t: number, scen = 0): Pose {
  if (ch !== NIGHT || scen > 1 || mode !== "system" || t < T5.team) return HIDDEN;
  const u = clamp((t - T5.team) / 7.2);
  return on(RESPONSE, lerp(RESP_START, RESP_END, 1 - (1 - u) ** 2), { load: 0, moving: u < 1 });
}

// ---------- ambient traffic ----------
export const N_PIT = 7, N_ROAD = 9;
function shuttle(path: Path, a: number, b: number, k: number, n: number, speed: number, e: number): Pose {
  const span = b - a;
  const s = (e * speed + (k * 2 * span) / n) % (2 * span);
  // each run fades in at its start and out at its end, so a truck never flips round on the spot
  const u = s % span, fade = smooth(Math.min(u, span - u) / 90);
  return s < span ? on(path, a + s, { k: fade }, 10) : on(path, b - (s - span), { load: 0, k: fade }, 10, true);
}
export function ambient(id: number, ch: number, e: number, dark = true): Pose {
  if (ch === INDIA) return HIDDEN;
  const night = ch === NIGHT && dark;
  if (id >= 30) {
    const k = id - 30;
    if (night && k % 3) return HIDDEN;
    return shuttle(ROAD, ROAD_D0 + 60, ROAD.total - 230, k, N_ROAD, 60, e);
  }
  const k = id - 10;
  if (night && k % 2) return HIDDEN;
  // keep clear of the loading face and the yard lane, where the hero truck works
  return shuttle(PIT, LOAD_D + 420, PIT.total - 150, k, N_PIT, night ? 34 : 55, e);
}

// ---------- rake (chapter 7) ----------
const SHIFT_MAX = 1092;
export const rakeShift = (ch: number, t: number) => (ch === 6 ? SHIFT_MAX * smooth(clamp((t - 6.2) / 13)) ** 1 : 0);
const D0 = IMWB_D - 25;
export const wagonD = (i: number, shift: number) => D0 - i * WAGON_L + shift;
export const locoD = (shift: number) => D0 + 25 + shift;
export const rakeVisible = (ch: number) => ch !== INDIA;
/** Fill of wagon i, 0..1. The last wagons fill at the start of chapter 7. */
export function wagonFill(i: number, ch: number, t: number) {
  const FIRST = WAGONS - 14;
  if (i < FIRST) return 1;
  if (ch < 6 || ch === CLOSE) return 0;
  return ramp(t, 0.4 + (i - FIRST) * 0.38, 1.1 + (i - FIRST) * 0.38);
}
export const wagonsWeighed = (ch: number, t: number) => (ch === 6 ? clamp(Math.floor((rakeShift(ch, t) - 25) / WAGON_L) + 1, 0, WAGONS) : 0);
export const RAKE_T = 3950; // tonnes on a sample 58-wagon railway receipt (illustrative)
export const wagonT = (i: number) => RAKE_T / WAGONS + 1.3 * Math.sin(i * 1.7);
export const rakeTonnes = (n: number) => (n >= WAGONS ? RAKE_T : Array.from({ length: n }, (_, i) => wagonT(i)).reduce((a, b) => a + b, 0));
export { RAKE };

// ---------- sample identities (not real vehicles) ----------
const LETTERS = ["BG", "AT", "CK", "BL", "AV", "CD", "BR", "AM", "CQ"];
export function truckInfo(id: number) {
  const n = (id * 7919 + 4127) % 9000 + 1000;
  const reg = `MH 34 ${LETTERS[id % LETTERS.length]} ${n}`;
  const tag = `E200 ${(((id + 11) * 2654435761) >>> 0).toString(16).toUpperCase().padStart(8, "0").slice(0, 4)} ${((id + 3) * 40503 % 65536).toString(16).toUpperCase().padStart(4, "0")}`;
  return { reg, tag };
}
export const HERO = 0, HERO_ROAD = 1, THIEF_ID = 2;
