/**
 * "Night diversion, T-214": the off-route scenario. A loaded pit tipper leaves the pit geofence at night,
 * drives out across the fields and unloads there. Three devices on the truck see it: the GPS tracker
 * (AIS-140, 4G), the load sensor on the axle and the body-up sensor at the body hinge.
 *
 * This file owns the truck's path and timing, the camera cues and the sensor events it emits. Positions
 * come from lib/anchors (INDICATIVE); the truck number, trip, times and weights are sample data. Everything is
 * a pure function of scenario time, so seeking, replay and frame-stepped capture always land in the same place.
 */
import type { Cam } from "./chapters";
import type { SensorEvent } from "./rules";
import * as A from "./anchors";
import { PIT, clamp, groundH, lerp, makePath, ramp, smooth, type V2 } from "./geo";
import { offHook, type Pose } from "./sim";

/** Scenario lengths in seconds: Today, With the system. */
export const OFF_DUR: [number, number] = [15, 40];
export const OFF_TRUCK = "T-214", OFF_TRIP = "TR-7731";
/** Sample load and landed cost for the debit note. */
export const OFF_LOAD_T = 26.4;

// ---------- the path: the end of the pit ramp, then the dirt track ----------
const PIT_FROM = 700, PIT_TO = A.OFF_TURN_D - 40;
export const OFF_ALL = (() => {
  const pts: V2[] = [], hs: number[] = [];
  for (let d = PIT_FROM; d < PIT_TO; d += 8) { const p = PIT.at(d); pts.push([p.x, p.y]); hs.push(p.h); }
  A.OFF_PATH.pts.forEach((p, i) => { pts.push(p); hs.push(A.OFF_PATH.hs![i]); });
  return makePath(pts, hs);
})();
/** Distance along OFF_ALL where the dirt track begins, and where the truck crosses the fibre. */
const S_TURN = PIT_TO - PIT_FROM + 40;
const S_FIBRE = PIT_TO - PIT_FROM + A.OFF_FIBRE.d;
const S_END = OFF_ALL.total - 6;

/** Key moments, in scenario seconds. radar/ptz/drone/das are kept only as path timing beats; nothing is fitted there. */
export const OT = { open: 0, onCorridor: 4, off: 9, radar: 11, ptz: 12, still: 14, drone: 15, droneLock: 17, jam: 19, das: 22, stop: 25.8, tip0: 26, bodyUp: 27, tipDone: 28.4, overdue: 30, autoAck: 32, sealed: 35 };

// distance along the path against time: steady speeds between the beats, easing into the stop
const D_KEYS: [number, number][] = [[0, 60], [OT.onCorridor, 140], [OT.off, S_TURN + 70], [OT.still, S_TURN + 190], [OT.jam, S_FIBRE - 95], [OT.das, S_FIBRE], [OT.stop, S_END]];
function dAt(t: number) {
  if (t <= 0) return D_KEYS[0][1];
  for (let i = 1; i < D_KEYS.length; i++) {
    const [t0, d0] = D_KEYS[i - 1], [t1, d1] = D_KEYS[i];
    if (t <= t1) {
      const u = (t - t0) / (t1 - t0);
      // the last leg eases out to a stop; the others are near-constant speed
      return i === D_KEYS.length - 1 ? lerp(d0, d1, 1 - (1 - u) ** 2) : lerp(d0, d1, u);
    }
  }
  return S_END;
}
/** Today: the same drive, nobody watching, at twice the pace. */
const todayT = (t: number) => Math.min(t * 2, 30);

/** Where T-214 is at scenario time t. */
export function offTruck(t: number, today = false): Pose {
  const T = today ? todayT(t) : t;
  const d = dAt(T), p = OFF_ALL.at(d);
  const tip = ramp(T, OT.tip0, OT.tip0 + 1.4) - ramp(T, 29.2, 30.4);
  return { x: p.x, y: p.y, h: p.h, ang: p.ang, pitch: p.pitch, tip, load: 1 - ramp(T, OT.tip0 + 0.6, OT.tipDone), vis: true, moving: T < OT.stop - 0.1 };
}
/** Where the truck is, on the ground plan. */
export const offAt = (t: number): V2 => { const p = OFF_ALL.at(dAt(t)); return [p.x, p.y]; };
/** The track it has driven so far (for the map traces). */
export const offTrace = (t: number, step = 12): V2[] => { const out: V2[] = [], end = dAt(t); for (let d = 60; d <= end; d += step) { const p = OFF_ALL.at(d); out.push([p.x, p.y]); } out.push(offAt(t)); return out; };
export const DUMP_AT: V2 = (() => { const p = OFF_ALL.at(S_END); return [p.x, p.y]; })();

// ---------- the tethered drone: up from its pad, then out to the truck as far as its cable allows ----------
export const TETHER_REACH = 150;
export function droneAt(t: number): { x: number; y: number; h: number } {
  const pad = A.TETHER, up = ramp(t, OT.drone, OT.drone + 1.6), go = ramp(t, OT.drone + 1.2, OT.droneLock + 1);
  const tr = offAt(t), dx = tr[0] - pad[0], dy = tr[1] - pad[1], L = Math.hypot(dx, dy) || 1, reach = Math.min(L - 30, TETHER_REACH) * go;
  const x = pad[0] + (dx / L) * reach, y = pad[1] + (dy / L) * reach;
  return { x, y, h: groundH(pad) + lerp(6, A.TETHER_H, up) };
}

// ---------- camera cues: the shot follows the truck and cuts to each alert ----------
const G = (c: V2, h: number, az: number, el: number, dist: number): Cam => ({ c, h, az, el, dist });
const GG = (c: V2, h: number, az: number, el: number, dist: number): Cam => ({ c, h: h + groundH(c), az, el, dist });
const mid = (a: V2, b: V2, u = 0.5): V2 => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
export type Cue = { t: number; why: string; cam: (t: number) => Cam };
export const OFF_CUES: Cue[] = [
  { t: 0, why: "Loaded truck leaves the loading zone", cam: (t) => { const p = offTruck(t); return G([p.x, p.y], p.h + 6, lerp(-150, -120, t / 9), 28, 430); } },
  { t: OT.onCorridor, why: "4G position inside the pit geofence", cam: (t) => GG(offAt(t), 8, -128, 32, 620) },
  { t: OT.off, why: "Outside the pit geofence", cam: (t) => GG(offAt(t), 0, -160, 46, 720) },
  { t: OT.still, why: "Still outside: critical", cam: (t) => GG(offAt(t), 0, lerp(-170, -150, (t - OT.still) / 5), 40, 980) },
  { t: OT.jam, why: "Tracker keeps reporting", cam: (t) => { const p = offTruck(t); return G([p.x, p.y], p.h + 6, lerp(-210, -190, (t - OT.jam) / 3), 26, 300); } },
  { t: OT.stop - 0.6, why: "Body raised in a field", cam: (t) => GG(DUMP_AT, 4, lerp(-120, -100, (t - OT.stop) / 4), 20, 230) },
  { t: OT.overdue, why: "Crusher geofence stays quiet", cam: () => G(mid(DUMP_AT, A.HOPPER_AT, 0.5), 0, -150, 50, 3600) },
  { t: OT.autoAck, why: "Team on its way", cam: (t) => GG(DUMP_AT, 10, lerp(150, 175, clamp((t - OT.autoAck) / 8)), 34, 760) },
];
/** The camera for the scenario at time t (With the system), or following the truck (Today). */
export function offCam(t: number, today = false): Cam {
  if (today) { const p = offTruck(t, true); return G([p.x, p.y], p.h + 6, lerp(-150, -110, smooth(t / 15)), lerp(28, 36, smooth(t / 15)), lerp(460, 640, smooth(t / 15))); }
  let k = 0;
  while (k < OFF_CUES.length - 1 && t >= OFF_CUES[k + 1].t) k++;
  return OFF_CUES[k].cam(t);
}

// ---------- the sensor events ----------
let n = 0;
const ev = (t: number, device: string, type: SensorEvent["type"], extra: Partial<SensorEvent> = {}): SensorEvent => ({ id: `off-${n++}`, t, device, type, truck: OFF_TRUCK, trip: OFF_TRIP, ...extra });
/** Everything the devices report, in time order. qrt.acknowledged and evidence.sealed are added by the bus (they depend on the presenter). */
export const OFF_EVENTS: SensorEvent[] = [
  ev(OT.open, "LS-214", "trip.opened", { pos: offAt(OT.open), payload: { zone: "Pit 1", loadT: OFF_LOAD_T } }),
  // the tracker reports every few seconds over 4G; with no signal it stores the points and sends them later
  ...[0.2, OT.onCorridor, 6.5, OT.off, 11.5, OT.still, 16.5, OT.jam, 21.5, 24, OT.stop].map((t) => ev(t, "LT-214", "gps.position", { pos: offAt(t), payload: { fix: true, net: "4G" } })),
  ev(OT.bodyUp, "BU-214", "bodyup.changed", { pos: DUMP_AT, payload: { raised: true, angle: 48 } }),
  ev(OT.tipDone, "LS-214", "load.changed", { pos: DUMP_AT, payload: { loaded: false, fromT: OFF_LOAD_T } }),
];

offHook.truck = offTruck;
