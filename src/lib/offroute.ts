/**
 * "Night diversion, T-214": the off-route scenario. A loaded pit tipper leaves the haul corridor at night,
 * jams its GPS, crosses the buried fibre at the coal-zone edge and unloads in a field.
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

/** Key moments, in scenario seconds (the table in SOFTWARE_DEMO_BRIEF.md, section 4). */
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

// ---------- camera cues: the shot cuts or flies to each device as it fires ----------
const G = (c: V2, h: number, az: number, el: number, dist: number): Cam => ({ c, h, az, el, dist });
const GG = (c: V2, h: number, az: number, el: number, dist: number): Cam => ({ c, h: h + groundH(c), az, el, dist });
const mid = (a: V2, b: V2, u = 0.5): V2 => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
export type Cue = { t: number; why: string; cam: (t: number) => Cam };
export const OFF_CUES: Cue[] = [
  { t: 0, why: "Truck leaves the pit zone", cam: (t) => { const p = offTruck(t); return G([p.x, p.y], p.h + 6, lerp(-150, -120, t / 9), 28, 430); } },
  { t: OT.onCorridor, why: "LoRa position on the corridor", cam: (t) => GG(mid(offAt(t), A.GW_PIT, 0.35), 8, -128, 32, 620) },
  { t: OT.off, why: "Outside the corridor geofence", cam: (t) => GG(offAt(t), 0, -160, 46, 720) },
  { t: OT.radar, why: "Radar R-1 finds the truck", cam: (t) => GG(mid(offAt(t), A.PILOT_MAST, 0.5), 10, 160, 30, 900) },
  { t: OT.ptz, why: "PTZ-1 swings to it", cam: (t) => GG(mid(A.PILOT_MAST, offAt(t), 0.62), 14, 150, 16, 420) },
  { t: OT.still, why: "Critical alert", cam: (t) => GG(mid(offAt(t), A.PILOT_MAST, 0.4), 0, 170, 42, 1050) },
  { t: OT.drone, why: "Tethered drone D-1 up", cam: (t) => { const d = droneAt(t); return GG(mid(A.TETHER, offAt(t), 0.45), d.h - groundH(A.TETHER) * 0 - 30, 205, 18, 560); } },
  { t: OT.jam, why: "GPS lost, hidden tracker alive", cam: (t) => { const p = offTruck(t); return G([p.x, p.y], p.h + 6, lerp(-210, -190, (t - OT.jam) / 3), 26, 270); } },
  { t: OT.das, why: "Fibre segment alarms", cam: (t) => GG(A.OFF_FIBRE.at, 2, lerp(-140, -120, (t - OT.das) / 4), 22, 330) },
  { t: OT.stop - 0.6, why: "Body raised in a field", cam: (t) => GG(DUMP_AT, 4, lerp(-120, -100, (t - OT.stop) / 4), 20, 230) },
  { t: OT.overdue, why: "Crusher gate stays quiet", cam: () => G(mid(DUMP_AT, A.HOPPER_AT, 0.5), 0, -150, 50, 3600) },
  { t: OT.autoAck, why: "Team on its way", cam: (t) => GG(mid(DUMP_AT, A.PILOT_MAST, 0.45), 10, lerp(150, 175, clamp((t - OT.autoAck) / 8)), 34, 760) },
];
/** The camera for the scenario at time t (With the system), or following the truck (Today). */
export function offCam(t: number, today = false): Cam {
  if (today) { const p = offTruck(t, true); return G([p.x, p.y], p.h + 6, lerp(-150, -110, smooth(t / 15)), lerp(28, 36, smooth(t / 15)), lerp(460, 640, smooth(t / 15))); }
  let k = 0;
  while (k < OFF_CUES.length - 1 && t >= OFF_CUES[k + 1].t) k++;
  return OFF_CUES[k].cam(t);
}

// ---------- the sensor events ----------
const jitter = (p: V2, k: number): V2 => [p[0] + 9 * Math.sin(k * 2.3), p[1] + 9 * Math.cos(k * 1.7)];
let n = 0;
const ev = (t: number, device: string, type: SensorEvent["type"], extra: Partial<SensorEvent> = {}): SensorEvent => ({ id: `off-${n++}`, t, device, type, truck: OFF_TRUCK, trip: OFF_TRIP, ...extra });
/** Everything the devices report, in time order. qrt.acknowledged and evidence.sealed are added by the bus (they depend on the presenter). */
export const OFF_EVENTS: SensorEvent[] = [
  ev(OT.open, "LT-214", "trip.opened", { pos: offAt(OT.open), payload: { zone: "Pit 1", loadT: OFF_LOAD_T } }),
  ev(0.2, "LT-214", "lora.position", { pos: offAt(0.2), payload: { fix: true, gw: "GW-P" } }),
  ev(OT.onCorridor, "LT-214", "lora.position", { pos: offAt(OT.onCorridor), payload: { fix: true, gw: "GW-P" } }),
  ev(6.5, "LT-214", "lora.position", { pos: offAt(6.5), payload: { fix: true, gw: "GW-P" } }),
  ev(OT.off, "LT-214", "lora.position", { pos: offAt(OT.off), payload: { fix: true, gw: "GW-P" } }),
  ev(10.8, "LT-214", "lora.position", { pos: offAt(10.8), payload: { fix: true, gw: "GW-P" } }),
  ev(OT.radar, "R-1", "radar.track", { truck: undefined, pos: jitter(offAt(OT.radar), 1), payload: { offRoad: true, size: "vehicle", range: Math.round(Math.hypot(offAt(OT.radar)[0] - A.PILOT_MAST[0], offAt(OT.radar)[1] - A.PILOT_MAST[1])) } }),
  ev(OT.ptz, "PTZ-1", "ptz.slew", { truck: undefined, pos: offAt(OT.ptz) }),
  ev(OT.ptz + 0.5, "PTZ-1", "ptz.snapshot", { truck: undefined, pos: offAt(OT.ptz + 0.5), payload: { thermal: true, heavy: true } }),
  ev(OT.still, "LT-214", "lora.position", { pos: offAt(OT.still), payload: { fix: true, gw: "GW-P" } }),
  ev(OT.drone, "D-1", "drone.dispatched", { pos: A.TETHER }),
  // once it has the truck, the drone's heat camera keeps a position on it every few seconds, GPS or no GPS
  ...[OT.droneLock, 20.5, 23.5, 26.5, 29.5].map((t) => ev(t, "D-1", "drone.track", { pos: offAt(t), payload: { thermal: true } })),
  ev(OT.jam, "LT-214", "gps.lost", { pos: offAt(OT.jam), payload: { lastFix: offAt(OT.still) } }),
  ev(OT.jam + 0.6, "HT-07", "lora.heartbeat", { pos: undefined, payload: { fix: false, gw: "GW-P", rssi: -104 } }),
  ev(OT.das, "DAS-1", "das.alarm", { truck: undefined, pos: A.OFF_FIBRE.at, payload: { segment: A.OFF_FIBRE.seg, heavy: true, fromBox: Math.round(A.OFF_FIBRE.fromBox) } }),
  // the sensor reports over LoRa; with GPS jammed, the position it is filed at is the drone's
  ev(OT.bodyUp, "BU-214", "bodyup.changed", { pos: DUMP_AT, payload: { raised: true, angle: 48, posFrom: "D-1" } }),
];

offHook.truck = offTruck;
