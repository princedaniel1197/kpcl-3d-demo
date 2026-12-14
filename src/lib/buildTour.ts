/**
 * "How we build it": a walk through the solution's hardware, pit to Majri, in 7 stops.
 * The solution is "four plus two": four new devices (GPS tracker, load sensor, body-up sensor,
 * RFID tag) and two existing pieces, integrated (geofences in our software, and weighbridges).
 * This file owns the stops, their timings, the device catalogue, the camera and where the vehicles
 * are. Everything is a pure function of the tour clock, so seeking, replay and frame-stepped capture
 * always land in the same place.
 *
 * Quantities and readings on screen are illustrative.
 */
import * as A from "./anchors";
import type { Cam } from "./chapters";
import { IMWB_D, LANE, LANE_V, LOAD_D, PIT, PIT_FORK_D, RAKE, ROAD, ROAD_D0, SIDING_WB_D, THIEF, WAGON_L, YARD, YARD_AZ, ZONE_R, clamp, groundH, laneD, lerp, ramp, roadKmAt, smooth, yardPt, type V2 } from "./geo";
import { HIDDEN, kf, moving, on, type Pose } from "./sim";
import { BUILD, BUILD_STARTS, DUR, clock, store } from "./story";
import { OFF_DUR, OT, offCam, offTruck } from "./offroute";
import { everythingHook } from "./control";
import { focusL } from "./focus";

export type Tone = "plain" | "sys" | "bad" | "ok" | "warn" | "quiet";
/** kind: "new" hardware we fit, or "existing" pieces we integrate */
export type Device = { name: string; what: string; qty: string; kind: "new" | "existing" | "software"; where?: string };

// ---------- the catalogue: four new devices, two integrated, and the software that reads them ----------
export const DEVICES = {
  gps: { name: "GPS tracker", what: "AIS-140 tracker on 4G, owned by KPCL. Reports the truck's position every few seconds. Where there is no signal it stores its points and sends them when it reconnects.", qty: "One per truck", kind: "new", where: "In the cab, wired to the truck's power" },
  load: { name: "Load sensor", what: "Shows when the truck is loaded and when it is empty.", qty: "One per truck", kind: "new", where: "On the axle and suspension" },
  body: { name: "Body-up sensor", what: "Shows when, and where, the truck raises its body to unload.", qty: "One per truck", kind: "new", where: "At the body hinge" },
  rfid: { name: "RFID tag", what: "Names the truck at every weighbridge, so each weight is linked to its truck and trip.", qty: "One per road truck", kind: "new", where: "On the windscreen" },
  zones: { name: "Geofences", what: "Areas drawn in our software: the pit, the crusher, the road and Majri. Leaving one, or unloading outside one, raises an alert.", qty: "Set up in our software", kind: "existing" },
  wbc: { name: "Weighbridges", what: "Two new automatic weighbridges at the crusher: each road truck is weighed empty on the way in and full on the way out.", qty: "2 at the crusher", kind: "existing", where: "Crusher entry and exit" },
  wbm: { name: "Weighbridges", what: "Two new automatic weighbridges at Majri: each road truck is weighed full on arrival and empty on the way out.", qty: "2 at Majri", kind: "existing", where: "Majri entry and exit" },
  software: { name: "Control-room software", what: "Joins every reading into trips, raises the alerts, and keeps the stockyard balance.", qty: "One system", kind: "software" },
} satisfies Record<string, Device>;
export type DeviceId = keyof typeof DEVICES;

// ---------- stops ----------
export const SEGMENTS = ["Pit", "Haul", "Crusher", "Road", "Majri", "Control"] as const;
export type Slug = "pit" | "survey" | "haul" | "crossings" | "fibre" | "mast" | "backup" | "crusher-intake" | "belt" | "dispatch" | "road" | "majri" | "rake" | "everything" | "plants";
/** A card row: the device, and the stop-local second at which it does its job (its "working beat"). */
export type StopRow = { dev: DeviceId; at: number };
export type Stop = { slug: Slug; seg: number; place: string; title: string; line: string; dur: number; rows: StopRow[] };

// Timings inside each stop (seconds from the start of the stop). The scene, labels and card share them.
export const TB = {
  pit: { bucket: 1.7, tag: 3.0, gps: 4.3, body: 5.6, leave: 7.0, open: 9.4 },
  survey: { fly0: 0.8, fly1: 10.0, build: 10.0, fill0: 11.6, fill1: 13.6, done: 15.0 },
  haul: { fork: 2.6, stop: 5.0, tip: 5.5, tipped: 7.6 },
  crossings: { gate: 3.4, tag: 5.4, cam: 5.9, clear: 6.4, up: 6.5, night: 7.8, cross: 8.4, noTag: 9.9, read: 10.3, alert: 10.7 },
  fibre: { hit: 3.5, pulse0: 3.8, pulse1: 5.2, found: 5.4 },
  mast: { detect: 2.6, slew: 2.8, lock: 4.0, wide: 6.2, drone: 8.0 },
  backup: { show: 0.8, ping0: 1.4, dark: 5.6 },
  intake: { tag: 0.7, weigh0: 2.0, full: 3.8, reader: 6.2, bodyUp: 7.4, pour0: 7.0, pour1: 9.3, weigh1: 11.8, empty: 13.6, closed: 14.4 },
  belt: { weigh: 1.4, toSampler: 4.4, cut1: 5.6, cut2: 7.6, bag: 8.4, sealed: 8.8, done: 9.8 },
  dispatch: { stop: 2.4, tag: 2.7, cam: 3.3, weigh0: 3.6, weighed: 5.4, pass: 6.0, up: 6.4, leave: 7.3, refused: 9.2, control: 10.9 },
  road: { fix: [0.9, 3.0, 5.1, 7.2] },
  majri: { stop: 2.6, tag: 2.8, cam: 3.3, weigh0: 3.5, weighed: 5.1, diff: 5.6, up: 6.0, leave: 6.9, yard: 8.3, bays: 10.0, wide: 11.2, fence: 12.6, nets: 13.4, balance: 14.4 },
  rake: { in1: 4.6, read: 1.9, empty: 2.4, load0: 4.8, load1: 6.6, out0: 6.9, full: 10.2, net: 10.8, total: 11.3 },
  plants: { zoom: 4.2, in0: 5.0, in1: 6.6, read: 6.9, full: 7.6, turn0: 8.3, turn1: 9.9, back0: 11.0, back1: 12.3, empty: 12.9, match: 13.6 },
};

export const STOPS: Stop[] = [
  { slug: "pit", seg: 0, place: "Loading face", title: "A trip opens at the loading face.", line: "Every pit tipper carries three devices: a GPS tracker, a load sensor and a body-up sensor. Loaded, and out of the loading zone: the trip opens on its own.", dur: 11,
    rows: [{ dev: "load", at: TB.pit.tag }, { dev: "gps", at: TB.pit.gps }, { dev: "body", at: TB.pit.body }, { dev: "zones", at: TB.pit.open }] },
  { slug: "haul", seg: 1, place: "Haul road", title: "Coal to the crusher, waste to the dump.", line: "The pit geofence covers the haul road and the dump. A truck that leaves it raises an alert. A body raised outside the pit or crusher geofence raises an alert.", dur: 9,
    rows: [{ dev: "zones", at: 1 }, { dev: "gps", at: TB.haul.fork }, { dev: "body", at: TB.haul.tip + 0.6 }] },
  { slug: "crusher-intake", seg: 2, place: "Crusher hopper", title: "The crusher closes the pit trip.", line: "The tipper enters the crusher geofence and raises its body at the hopper. The load sensor reads empty. The trip closes on its own.", dur: 16,
    rows: [{ dev: "zones", at: 1.2 }, { dev: "body", at: TB.intake.bodyUp + 0.6 }, { dev: "load", at: TB.intake.pour1 + 0.4 }] },
  { slug: "dispatch", seg: 2, place: "Crusher weighbridges", title: "Road trucks: weighed empty in, full out.", line: "Every road truck carries an RFID tag. It is weighed empty on the way into the crusher and full on the way out. The tag links both weights to the truck.", dur: 14,
    rows: [{ dev: "rfid", at: TB.dispatch.tag }, { dev: "wbc", at: TB.dispatch.weighed }, { dev: "software", at: TB.dispatch.control + 1.2 }] },
  { slug: "road", seg: 3, place: "Road to Majri", title: "The road trip, tracked.", line: "The tracker reports over 4G and stores its points where there is no signal. A long stop, a detour or a body raised before Majri raises an alert.", dur: 9,
    rows: [{ dev: "gps", at: 1.5 }, { dev: "zones", at: 3.5 }, { dev: "body", at: 5.5 }] },
  { slug: "majri", seg: 4, place: "Majri weighbridges and stockyard", title: "Weighed again at Majri. The stockyard balances.", line: "Full on arrival, empty on the way out. Coal weighed in at Majri minus railway receipts out gives the stockyard balance, every day.", dur: 16,
    rows: [{ dev: "rfid", at: TB.majri.tag }, { dev: "wbm", at: TB.majri.weighed - 0.2 }, { dev: "software", at: TB.majri.balance }] },
  { slug: "everything", seg: 5, place: "Everything working together", title: "Everything working together.", line: "A night diversion, seen by the truck's own devices: the tracker sees it leave the pit geofence, the body-up and load sensors see it unload in a field. A phone buzzes in the response jeep.", dur: OFF_DUR[1],
    rows: [{ dev: "zones", at: OT.off }, { dev: "gps", at: OT.still }, { dev: "body", at: OT.bodyUp }, { dev: "load", at: OT.tipDone }, { dev: "software", at: OT.sealed }] },
];
export const N_STOPS = STOPS.length;
{
  let t = 0;
  BUILD_STARTS.length = 0;
  STOPS.forEach((s) => { BUILD_STARTS.push(t); t += s.dur; });
  BUILD_STARTS.push(t);
  DUR[BUILD] = t;
}
export const BUILD_TOTAL = DUR[BUILD];
/** The build tour no longer visits the plants; kept so the regional map's clock never starts inside the tour. */
export const PLANTS_T0 = BUILD_TOTAL;
export const stopOf = (slug: string) => Math.max(0, STOPS.findIndex((s) => s.slug === slug));
export const firstStopOf = (seg: number) => STOPS.findIndex((s) => s.seg === seg);

/** The active stop and the time inside it, for tour time t. */
export function buildFrame(t: number) {
  t = clamp(t, 0, BUILD_TOTAL - 0.001);
  let i = 0;
  while (i < N_STOPS - 1 && t >= BUILD_STARTS[i + 1]) i++;
  return { i, stop: STOPS[i], l: t - BUILD_STARTS[i] };
}
/** Seconds into the named stop if the build tour is on it right now, else -1. */
export function stopL(slug: Slug) {
  if (store.get().chapter !== BUILD) return -1;
  const f = buildFrame(clock.t);
  return f.stop.slug === slug ? f.l : -1;
}
export const inBuild = () => store.get().chapter === BUILD;
export const buildNow = () => buildFrame(clock.t);
/** The plants stop is drawn on the regional map, not at the mine. */
export const buildOnMap = (t = clock.t) => buildFrame(t).stop.slug === "plants";
/** After dark: the end of the crossings stop, the fibre and the mast. */
export function buildNight(t = clock.t) {
  const f = buildFrame(t);
  return f.stop.slug === "everything";
}
/** Which card row is "live": the last one whose beat has been reached (-1 before the first). */
export const activeRow = (s: Stop, l: number) => { let k = -1; s.rows.forEach((r, i) => { if (l >= r.at - 0.5) k = i; }); return k; };

// ---------- vehicles ----------
export const WASTE_ID = 3, STRANGER_ID = 4;
const HERO = 0, HERO_ROAD = 1, GATE_TRUCK = 2;
const PIT_OUT = ZONE_R + 84;
const pitD = (l: number) => LOAD_D + (PIT_OUT - LOAD_D) * smooth((l - TB.pit.leave) / 4.2);
TB.pit.open = (() => { for (let l = TB.pit.leave; l < 11; l += 0.02) if (pitD(l) >= ZONE_R) return l; return 9.4; })();
STOPS[0].rows[3].at = TB.pit.open; // the pit stop's geofence row
// the coal tipper runs a little ahead of the waste dumper, so the two part at the fork
const haulD = (l: number) => PIT_FORK_D - 170 + 62 * l;
const wasteD = (l: number) => kf([[0, 40], [TB.haul.stop, A.WASTE.total]], l);
const gateD = (l: number) => kf([[3.0, A.GATE_D - 118], [5.2, A.GATE_D - 30], [TB.crossings.up + 0.5, A.GATE_D - 30], [8.8, A.GATE_D + 150]], l);
const strangerD = (l: number) => lerp(A.CROSSING_D - 210, A.CROSSING_D + 150, clamp((l - TB.crossings.cross) / 3.6));
const fibreD = (l: number) => lerp(0, A.FIBRE.cross.total, clamp((l - 0.4) / 7.4));
TB.fibre.hit = 0.4 + (7.4 * A.FIBRE.crossD) / A.FIBRE.cross.total;
TB.fibre.pulse0 = TB.fibre.hit + 0.3; TB.fibre.pulse1 = TB.fibre.hit + 1.7; TB.fibre.found = TB.fibre.hit + 1.9;
const intruderD = (l: number) => 24 + 16 * l;
const backupD = (l: number) => A.BACKUP_D0 + 30 * l;
const INTAKE_KF: [number, number][] = [[0, 190], [TB.intake.weigh0, YARD.wbIn], [4.4, YARD.wbIn], [6.1, YARD.tipStop], [10.2, YARD.tipStop], [TB.intake.weigh1, YARD.wbOut], [14.2, YARD.wbOut], [16, -205]];
export const intakeU = (l: number) => kf(INTAKE_KF, l);
const dispatchD = (l: number) => kf([[0, A.DISPATCH_D - 64], [TB.dispatch.stop, A.DISPATCH_D], [TB.dispatch.leave, A.DISPATCH_D], [10.8, A.DISPATCH_D + 250]], l);
const ROAD_A = ROAD_D0 + 300, ROAD_B = ROAD.total - 430;
export const roadTourD = (l: number) => lerp(ROAD_A, ROAD_B, clamp(l / 9));
const majriD = (l: number) => kf([[0, SIDING_WB_D - 300], [TB.majri.stop, SIDING_WB_D], [TB.majri.leave, SIDING_WB_D], [8.7, ROAD.total]], l);
const majriOutD = (l: number) => kf([[0.6, 0], [2.6, A.MAJRI_OUT_D], [4.6, A.MAJRI_OUT_D], [8.2, A.MAJRI_OUT_PATH.total]], l);

/** Where truck `id` is at tour time t. Ids 0-4 are the tour's own actors; other ids are ambient traffic (see lib/sim). */
export function buildTruck(id: number, t: number): Pose {
  const { stop, l } = buildFrame(t);
  switch (stop.slug) {
    case "pit":
      if (id === HERO) return on(PIT, pitD(l), { load: 0.66 + 0.34 * ramp(l, TB.pit.bucket, TB.pit.bucket + 0.7), moving: l > TB.pit.leave + 0.2 });
      break;
    case "haul":
      if (id === HERO) return on(PIT, haulD(l), {});
      if (id === WASTE_ID) return on(A.WASTE, wasteD(l), { rock: true, tip: ramp(l, TB.haul.tip, TB.haul.tip + 1.1) - ramp(l, 8.3, 9), load: 1 - ramp(l, TB.haul.tip + 0.7, TB.haul.tipped), moving: l < TB.haul.stop });
      break;
    case "crossings":
      if (id === GATE_TRUCK && l > 2.9 && l < 8.9) return on(THIEF, gateD(l), { load: 0, moving: moving(gateD, l) });
      if (id === STRANGER_ID && l > TB.crossings.cross - 0.3) return on(THIEF, strangerD(l), {});
      break;
    case "fibre":
      if (id === STRANGER_ID && l > 0.2 && l < 8.2) return on(A.FIBRE.cross, fibreD(l), { moving: l < 7.8 });
      break;
    case "mast":
      if (id === STRANGER_ID) return on(A.INTRUDER, intruderD(l), {});
      break;
    case "backup":
      if (id === HERO) return on(PIT, backupD(l), {});
      break;
    case "crusher-intake":
      if (id === HERO) return on(LANE, laneD(intakeU(l)), { tip: ramp(l, 6.4, 7.6) - ramp(l, 9.2, 10.1), load: 1 - ramp(l, 7.2, 9.2), moving: moving(intakeU, l) });
      break;
    case "dispatch":
      if (id === HERO_ROAD) return on(ROAD, dispatchD(l), { moving: moving(dispatchD, l), vis: l < 11.2 });
      break;
    case "road":
      if (id === HERO_ROAD) return on(ROAD, roadTourD(l), {});
      break;
    case "everything":
      if (id === GATE_TRUCK) return offTruck(l);
      break;
    case "majri":
      if (id === HERO_ROAD) return on(ROAD, majriD(l), { moving: moving(majriD, l), vis: l < 9 });
      if (id === STRANGER_ID && l > 0.4 && l < 8.6) return on(A.MAJRI_OUT_PATH, majriOutD(l), { load: 0, moving: moving(majriOutD, l) });
      break;
  }
  return HIDDEN;
}
/** Ambient traffic is kept out of shots where it would confuse the point being made. */
export function buildAmbient(id: number, t: number) {
  const s = buildFrame(t).stop.slug;
  if (s === "plants" || s === "everything") return false;
  if (id >= 30) return s !== "dispatch" && s !== "majri" && s !== "crusher-intake" && s !== "belt";
  return s !== "haul" && s !== "backup" && s !== "pit";
}

// ---------- rake ----------
/** The wagon the tour follows (sample number W-017): its place in the rake. */
export const WAGON_K = 10;
export const WAGON_NO = "W-017";
const K_SHIFT = 25 + WAGON_K * WAGON_L; // rake shift at which that wagon stands on the scale
const IN_SHIFT = 2 * K_SHIFT;
const outShift = (x: number) => 400 * Math.pow(clamp(x), 1.45);
/** Rake position along the track during the tour: it waits to the west, backs in empty, is loaded, and leaves full. */
export function buildRake(t: number) {
  const { stop, l } = buildFrame(t);
  if (stop.slug !== "rake") return { shift: IN_SHIFT, fill: (_i: number) => 0, live: false };
  const shift = l < TB.rake.in1 ? IN_SHIFT * (1 - smooth(l / TB.rake.in1)) : outShift((l - TB.rake.out0) / (12 - TB.rake.out0));
  return { shift, fill: (i: number) => ramp(l, TB.rake.load0 + (i % 9) * 0.1, TB.rake.load1 - 0.8 + (i % 9) * 0.1), live: true };
}
TB.rake.empty = TB.rake.in1 * 0.5;
TB.rake.read = TB.rake.empty - 0.5;
TB.rake.full = (() => { for (let l = TB.rake.out0; l < 12; l += 0.02) if (outShift((l - TB.rake.out0) / (12 - TB.rake.out0)) >= K_SHIFT) return l; return 10.2; })();
TB.rake.net = TB.rake.full + 0.6; TB.rake.total = TB.rake.full + 1.1;
/** Where the followed wagon is, as distance along the rake's track. */
export const wagonKD = (shift: number) => IMWB_D - 25 - WAGON_K * WAGON_L + shift;
void RAKE;

// ---------- camera ----------
const yardAz = YARD_AZ;
const G = (c: V2, h: number, az: number, el: number, dist: number): Cam => ({ c, h, az, el, dist });
/** The same, with h measured from the ground under the point (for shots on open land). */
const GG = (c: V2, h: number, az: number, el: number, dist: number): Cam => ({ c, h: h + groundH(c), az, el, dist });
const mix = (a: V2, b: V2, u: number): V2 => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
const loadPt = PIT.at(LOAD_D);
const roadMid = ROAD.at((ROAD_A + ROAD_B) / 2);

export function buildCam(t: number): Cam {
  const { stop, l } = buildFrame(t);
  switch (stop.slug) {
    case "pit": {
      const p = PIT.at(pitD(l)), u = ramp(l, TB.pit.leave, 10.5);
      return G([lerp(loadPt.x, p.x, 0.8) - 6, lerp(loadPt.y, p.y, 0.8) + 4], lerp(loadPt.h, p.h, 0.8) + 12, lerp(-40, -24, smooth(l / 11)), lerp(15, 30, u), lerp(215, 520, u));
    }
    case "survey":
      return G(A.SURVEY.look, A.SURVEY.lookH, lerp(10, 26, l / 18), lerp(55, 47, smooth(l / 18)), lerp(1650, 1320, smooth(l / 16)));
    case "haul":
      return GG(A.HAUL_LOOK, 0, lerp(150, 164, l / 9), 36, lerp(720, 650, smooth(l / 9)));
    case "crossings": {
      const a = ramp(l, TB.crossings.gate - 0.5, TB.crossings.gate + 0.9), b = ramp(l, TB.crossings.cross - 0.4, TB.crossings.cross + 1.1);
      const c = mix(mix(A.local(A.TRENCH, 6, 0), A.local(A.EXIT_GATE, 4, 6), a), A.local(A.CROSSING_SITE, -6, 8), b);
      return GG(c, 5, lerp(lerp(-40, -24, a), -36, b) + l * 0.5, lerp(lerp(26, 21, a), 22, b), lerp(lerp(205, 215, a), 235, b));
    }
    case "fibre":
      return GG(A.FIBRE.look, 2, lerp(40, 54, l / 10), 25, lerp(310, 285, smooth(l / 10)));
    case "mast": {
      const u = ramp(l, TB.mast.wide, TB.mast.wide + 2.2);
      return G(mix(A.PILOT_MAST, [(A.PILOT_MAST[0] + A.TETHER[0]) / 2 - 16, A.PILOT_MAST[1] - 26], u), A.HOTSPOT_H + lerp(30, 52, u), lerp(-34, -22, smooth(l / 12)), lerp(11, 21, u), lerp(205, 520, u));
    }
    case "backup": {
      const p = PIT.at(backupD(l)), s = PIT.at(A.BACKUP_D0 + 100);
      return G([lerp(s.x, p.x, 0.6), lerp(s.y, p.y, 0.6)], lerp(s.h, p.h, 0.6) + 9, lerp(104, 116, l / 9), 19, lerp(250, 290, smooth(l / 9)));
    }
    case "crusher-intake": {
      const u = intakeU(l), push = ramp(l, 5.2, 6.6) - ramp(l, 10, 11.4);
      return G(yardPt(clamp(u, -150, 150) * 0.82, LANE_V + lerp(20, 16, push)), 7, yardAz + lerp(-12, 12, l / 16), lerp(23, 19, push), lerp(330, 235, push));
    }
    case "belt": {
      // weigher, then the sampler, then down to the sealing bench under it
      const u = ramp(l, TB.belt.toSampler - 0.6, TB.belt.toSampler + 1), b = ramp(l, TB.belt.bag - 0.9, TB.belt.bag + 0.4);
      return G(mix(A.WEIGHER_AT, A.SAMPLER_AT, u), lerp(lerp(A.WEIGHER_H - 2, A.SAMPLER_H - 3, u), A.SAMPLER_H - 13, b), yardAz + lerp(-14, 6, smooth(l / 11)), lerp(lerp(-3, 9, u), 14, b), lerp(lerp(112, 150, u), 88, b));
    }
    case "dispatch": {
      const u = ramp(l, TB.dispatch.control - 0.4, TB.dispatch.control + 1.3), k = ramp(l, 1.2, 3.2);
      return G(mix(A.local(A.DISPATCH, 12, 2), A.CONTROL_AT, u), 7, lerp(lerp(-74, -58, l / 11), -44, u), lerp(lerp(26, 23, k), 20, u), lerp(lerp(300, 210, k), 250, u));
    }
    case "road": {
      const p = ROAD.at(roadTourD(l));
      return G([lerp(roadMid.x, p.x, 0.35), lerp(roadMid.y, p.y, 0.35) + 150], 0, lerp(-34, -22, l / 9), 44, lerp(5600, 4900, smooth(l / 9)));
    }
    case "majri": {
      // gate, then the bays up close, then the whole fenced yard
      const u = ramp(l, TB.majri.yard - 0.5, TB.majri.yard + 1.4), k = ramp(l, 1, 3), w = ramp(l, TB.majri.wide, TB.majri.wide + 1.8);
      const near = A.local({ at: A.BAY_AT(A.TOUR_BAY), ang: 0 }, 40, 0);
      const c = mix(mix(A.local(A.MAJRI_IN, 0, 14), mix(A.STOCK_LOOK, near, 0.5), u), A.YARD_WIDE, w);
      return G(c, lerp(lerp(8, 12, u), 0, w), lerp(lerp(lerp(48, 36, l / 8), 12, u), lerp(34, 42, ramp(l, TB.majri.wide, 16)), w), lerp(lerp(lerp(26, 22, k), 27, u), 33, w), Math.exp(lerp(Math.log(lerp(lerp(360, 265, k), 340, u)), Math.log(980), w)));
    }
    case "rake":
      return G([A.IMWB.at[0] + 4, A.IMWB.at[1] - 10], 7, lerp(16, 28, smooth(l / 12)), 18, lerp(250, 215, smooth(l / 5)));
    case "everything":
      return offCam(l);
    default: {
      const u = ramp(l, TB.plants.zoom - 0.4, TB.plants.zoom + 1.6);
      return G(mix([150, 60], A.TIPPLER.at, u), lerp(0, A.MAP_H + A.TIPPLER_DECK + 6, u), lerp(-6, lerp(8, 20, (l - 5) / 10), u), lerp(55, 20, u), Math.exp(lerp(Math.log(8200), Math.log(lerp(215, 195, (l - 5) / 10)), u)));
    }
  }
}

// ---------- the card's live line ----------
/** One short status for the card, following the action. */
export function buildStatus(t: number): [Tone, string] {
  const { stop, l } = buildFrame(t);
  const T = TB;
  switch (stop.slug) {
    case "pit": return l >= T.pit.open ? ["ok", "Loaded and out of the loading zone · trip T-2041 opened"] : l >= T.pit.leave ? ["sys", "Load sensor: loaded · leaving the loading zone"] : ["plain", "Loading at the face"];
    case "survey": return l >= T.survey.done ? ["ok", "Survey tonnes match crusher tonnes · within 2%"] : l >= T.survey.fill0 ? ["sys", "Comparing with last month's surface"] : l >= T.survey.build ? ["sys", "Photos stitched into a 3D surface"] : ["plain", "Drone flying the pit, pass by pass"];
    case "haul": return l >= T.haul.tipped ? ["ok", "Body up inside the pit geofence, at the dump · recorded"] : l >= T.haul.fork ? ["sys", "Coal to the crusher · waste to the dump"] : ["plain", "Both inside the pit geofence"];
    case "crossings": return l >= T.crossings.alert ? ["bad", "Untagged heavy vehicle at night · alert"] : l >= T.crossings.cross ? ["plain", "Village crossing · road stays open"] : l >= T.crossings.clear ? ["ok", "Tag read · no open trip · barrier lifts"] : l >= T.crossings.gate ? ["sys", "Kept exit · checking the truck"] : ["plain", "Side track closed by a trench"];
    case "fibre": return l >= T.fibre.found ? ["bad", `Heavy vehicle · ${A.FIBRE.km.toFixed(2)} km along the cable`] : l >= T.fibre.hit ? ["warn", "Vibration felt · locating"] : ["plain", "Cable listening, day and night"];
    case "mast": return l >= T.mast.drone ? ["sys", "Drone holds the view while a team goes out"] : l >= T.mast.lock ? ["bad", "Camera on target · vehicle, off the road"] : l >= T.mast.detect ? ["warn", "Radar: movement in a no-go zone"] : ["plain", "Radar sweeping"];
    case "backup": return l >= T.backup.dark ? ["bad", "Both trackers silent · pulled or destroyed · critical"] : ["ok", "GPS and backup tracker agree"];
    case "crusher-intake": return l >= T.intake.pour1 + 0.4 ? ["ok", "Load sensor: empty · trip T-2041 closed"] : l >= T.intake.bodyUp ? ["sys", "Body raised at the hopper, inside the crusher geofence"] : l >= 1.2 ? ["sys", "Entered the crusher geofence"] : ["plain", "Tipper arrives from the pit"];
    case "belt": return l >= T.belt.done ? ["ok", "Shift tonnes to compare · sample sent for testing"] : l >= T.belt.sealed ? ["ok", "Sample bagged and sealed on camera · QR S-0412"] : l >= T.belt.cut1 ? ["sys", "Cutter takes a sample off the belt"] : ["sys", "Belt weigher totalling the shift"];
    case "dispatch": return l >= T.dispatch.control ? ["sys", "Both weights joined to trip RT-4410 in the control room"] : l >= T.dispatch.pass ? ["ok", "41.2 t full − 12.5 t empty = 28.7 t of coal"] : l >= T.dispatch.weighed ? ["sys", "Weighed full on the way out · 41.2 t"] : l >= T.dispatch.tag ? ["sys", "RFID tag read · weighed empty on the way in: 12.5 t"] : ["plain", "Loaded road truck drives onto the exit weighbridge"];
    case "road": return ["ok", `4G position on route · ${roadKmAt(roadTourD(l)).toFixed(1)} of 6.2 km · body down`];
    case "majri": return l >= T.majri.balance ? ["ok", "Stock change today: 4,120 t in − 3,950 t out = +170 t"] : l >= T.majri.fence ? ["sys", "Railway receipts out today · 3,950 t on rake R-118"] : l >= T.majri.bays ? ["sys", "Weighed in at Majri today · 4,120 t from 144 trips"] : l >= T.majri.yard ? ["sys", "The stockyard"] : l >= T.majri.diff ? ["ok", "28.7 t sent − 28.7 t received = 0.0 t"] : l >= T.majri.weighed ? ["sys", "Weighed full on arrival · 41.2 t · 28.7 t of coal"] : l >= T.majri.tag ? ["sys", "RFID tag read · trip RT-4410"] : ["plain", "Truck arrives at Majri"];
    case "everything": return l >= OT.sealed ? ["ok", "Evidence sealed · 26.4 t on the record"] : l >= OT.autoAck ? ["sys", "Quick-response team acknowledged · on its way"] : l >= OT.tipDone ? ["bad", "Load sensor: empty · 26.4 t unloaded in a field"] : l >= OT.bodyUp ? ["bad", "Body raised outside the pit and crusher geofences"] : l >= OT.still ? ["bad", "Critical · still outside the pit geofence"] : l >= OT.off ? ["warn", "Left the pit geofence"] : ["sys", "Loaded, on the haul road"];
    case "rake": return l >= T.rake.total ? ["ok", "Rake total checked against the railway receipt"] : l >= T.rake.net ? ["ok", `${WAGON_NO}: 91.5 − 22.0 = 69.5 t loaded`] : l >= T.rake.full ? ["sys", `${WAGON_NO} full · 91.5 t`] : l >= T.rake.load0 ? ["plain", "Loading from bay 4 at the siding"] : l >= T.rake.empty ? ["sys", `${WAGON_NO} empty · 22.0 t`] : ["plain", "Empty rake backs in over the scale"];
    default: return l >= T.plants.match ? ["ok", `${WAGON_NO}: 69.5 t at Majri · 69.5 t at RTPS · matched`] : l >= T.plants.empty ? ["sys", `${WAGON_NO} empty · 22.0 t · photo shows it empty`] : l >= T.plants.turn1 ? ["sys", "Rotation logged · 162° · full turn"] : l >= T.plants.turn0 ? ["sys", "Tippler turns the wagon over"] : l >= T.plants.full ? ["sys", `${WAGON_NO} full · 91.5 t`] : l >= T.plants.zoom ? ["plain", "RTPS tippler shown · BTPS works the same way"] : ["plain", "Wagons are tippled at both plants"];
  }
}

everythingHook.l = () => stopL("everything");
focusL.l = () => (stopL("everything") >= 0 ? stopL("everything") : clock.t);
