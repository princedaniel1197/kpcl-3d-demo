/**
 * The control room's runtime: which scenario run is playing, the event bus, and what the rules engine makes of it.
 *
 * One bus drives everything. The events a run has emitted are a pure function of its clock (plus the presenter's
 * acknowledgement), so the 3D model, the software screens, the system-map pulses and the phone all read the same
 * list at the same moment and cannot drift apart. Results are cached, so reading the feed every frame costs nothing.
 *
 * Scenario format: a run is a list of timed sensor events (lib/rules SensorEvent) plus camera cues. The off-route
 * scenario lives in lib/offroute; the jammer and duplicate-pass scenarios are converted below.
 */
import * as A from "./anchors";
import { FENCE_PATH, GATE_GAP, HOPPER_AT, UNIT, UNITS, DUMP, type Unit } from "./anchors";
import { PIT, nearestD, type V2 } from "./geo";
import { OFF_DUR, OFF_EVENTS, OFF_TRIP, OFF_TRUCK, OT, offAt } from "./offroute";
import { evaluate, incident, type Ctx, type Match, type SensorEvent } from "./rules";
import { thief } from "./sim";
import { BUILD, BUILD_STARTS, NIGHT, OFFROUTE, clock, stopIndex, store } from "./story";

// ---------- geofences (software only; INDICATIVE, like every position here) ----------
const distTo = (path: typeof PIT, p: V2) => { const q = path.at(nearestD(path, p)); return Math.hypot(q.x - p[0], q.y - p[1]); };
const inPoly = (poly: V2[], p: V2) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
export const CORRIDOR_HALF = 30;
const trackerOf = (truck: string) => UNITS.find((u) => u.truck === truck && u.type === "tracker")?.id;
const hiddenOf = (truck: string) => UNITS.find((u) => u.truck === truck && u.type === "hidden")?.id;
export const CTX: Ctx = {
  inCorridor: (p) => distTo(PIT, p) <= CORRIDOR_HALF,
  inDumpZone: (p) => Math.hypot(p[0] - HOPPER_AT[0], p[1] - HOPPER_AT[1]) < 45 || Math.hypot(p[0] - DUMP.c[0], p[1] - DUMP.c[1]) < DUMP.r,
  inMajriYard: (p) => inPoly(FENCE_PATH, p) || Math.hypot(p[0] - GATE_GAP.c[0], p[1] - GATE_GAP.c[1]) < GATE_GAP.r,
  masked: A.DAS_MASKED,
  tripLimit: 30,
  matchRadius: 40,
  dwell: 5,
  weightTol: 0.5,
  kind: (t) => (t.startsWith("R-") ? "road" : "pit"),
  hiddenOf, trackerOf,
};

// ---------- runs ----------
export type RunDef = {
  key: "offroute" | "jammer" | "dup";
  name: string;
  truck: string;
  trip: string;
  /** shown clock at scenario second 0, and how many real seconds one scenario second stands for */
  clock0: number; scale: number;
  dur: number;
  events: SensorEvent[];
  /** the presenter's acknowledgement comes in here; if nobody taps, the team acknowledges at this time */
  autoAck?: number;
  sealAt?: number;
  /** illustrative load for the evidence pack and debit note */
  loadT?: number;
};
const hms = (h: number, m: number, s = 0) => h * 3600 + m * 60 + s;
export const RUN_OFF: RunDef = { key: "offroute", name: "Night diversion, T-214", truck: OFF_TRUCK, trip: OFF_TRIP, clock0: hms(2, 10), scale: 10, dur: OFF_DUR[1], events: OFF_EVENTS, autoAck: OT.autoAck, sealAt: OT.sealed, loadT: 26.4 };

// the jammer scenario (theft chapter, scenario 2), converted to sensor events: GPS lost while the hidden tracker
// keeps checking in with no location, then the untagged truck on the crossing camera
const jamPos = (t: number): V2 => { const p = thief(NIGHT, "system", t, 1); return [p.x, p.y]; };
let k = 0;
const je = (t: number, device: string, type: SensorEvent["type"], extra: Partial<SensorEvent> = {}): SensorEvent => ({ id: `jam-${k++}`, t, device, type, truck: "T-118", trip: "TR-7702", ...extra });
export const RUN_JAM: RunDef = {
  key: "jammer", name: "Jammer, T-118", truck: "T-118", trip: "TR-7702", clock0: hms(2, 40), scale: 10, dur: 24, autoAck: 18, sealAt: 22, loadT: 26.4,
  events: [
    je(0, "LT-118", "trip.opened", { pos: jamPos(0), payload: { zone: "Pit 1", loadT: 26.4 } }),
    je(0.4, "LT-118", "lora.position", { pos: jamPos(0.4), payload: { fix: true, gw: "GW-P" } }),
    je(2.8, "LT-118", "gps.lost", { pos: jamPos(2.8), payload: { lastFix: jamPos(0.4) } }),
    je(3.3, "HT-11", "lora.heartbeat", { payload: { fix: false, gw: "GW-P", rssi: -101 } }),
    je(13.2, "CAM-X1", "camera.capture", { truck: undefined, pos: A.CROSSING_POLE.at, payload: { heavy: true, reader: "RF-X1", night: true } }),
  ],
};
// the duplicate-pass scenario (scenario 5): one pass per trip, tied to tag and weight
let d = 0;
const de = (t: number, device: string, type: SensorEvent["type"], extra: Partial<SensorEvent> = {}): SensorEvent => ({ id: `dup-${d++}`, t, device, type, truck: "R-31", trip: "RT-4410", ...extra });
export const RUN_DUP: RunDef = {
  key: "dup", name: "Duplicate pass, R-31", truck: "R-31", trip: "RT-4410", clock0: hms(9, 14), scale: 6, dur: 13, autoAck: 9, sealAt: 11, loadT: 28.7,
  events: [
    de(0.4, "RF-D1", "rfid.read", { pos: A.DISPATCH.at }),
    de(0.8, "WB-D", "weighbridge.weight", { pos: A.DISPATCH.at, payload: { what: "net", tonnes: 28.7 } }),
    de(1.6, "WB-D", "pass.issued", { pos: A.DISPATCH.at, payload: { pass: "TP-58117" } }),
    de(6.2, "WB-D", "pass.requested", { pos: A.DISPATCH.at, payload: { user: "dispatch-2" } }),
  ],
};
export const RUNS = { offroute: RUN_OFF, jammer: RUN_JAM, dup: RUN_DUP };

/** The run playing now and its clock, or null. */
export function activeRun(): { def: RunDef; t: number } | null {
  const s = store.get();
  if (s.chapter === NIGHT && s.mode === "system") {
    if (s.scenario === OFFROUTE) return { def: RUN_OFF, t: clock.t };
    if (s.scenario === 1) return { def: RUN_JAM, t: clock.t };
    if (s.scenario === 4) return { def: RUN_DUP, t: clock.t };
  }
  if (s.chapter === BUILD) { const l = everythingL(); if (l >= 0) return { def: RUN_OFF, t: l }; }
  return null;
}
/** Seconds into the build tour's "Everything working together" stop, or -1. Set by lib/buildTour (no import cycle). */
export const everythingHook = { l: () => -1 };
const everythingL = () => everythingHook.l();
/** True while a software scene is on: the off-route catch, or a converted scenario, with the system on. */
export const softwareScene = () => activeRun() != null;

/** Shown clock time for scenario second t. */
export function clockLabel(def: RunDef, t: number) {
  const x = Math.max(0, Math.round(def.clock0 + t * def.scale));
  return [Math.floor(x / 3600) % 24, Math.floor(x / 60) % 60, x % 60].map((v) => String(v).padStart(2, "0")).join(":");
}

// ---------- the bus ----------
const unitOk = (dev: string, cap: number) => dev === "SYS" || (UNIT[dev]?.phase ?? 1) <= cap;
/** Every event a run has emitted by time t, for devices installed up to `cap`, with the acknowledgement and the seal. */
export function emitted(def: RunDef, t: number, cap: number, ackT: number | null): SensorEvent[] {
  const out = def.events.filter((e) => e.t <= t && unitOk(e.device, cap));
  const crit = firstCritical(def, cap, ackT);
  if (crit != null) {
    const a = ackT != null && ackT >= crit ? ackT : def.autoAck != null && def.autoAck >= crit ? def.autoAck : null;
    if (a != null && a <= t) out.push({ id: `${def.key}-ack`, t: a, device: "SYS", type: "qrt.acknowledged", truck: def.truck, payload: { by: ackT != null ? "presenter" : "quick-response team", eta: "7 min" } });
    if (def.sealAt != null && def.sealAt <= t) out.push({ id: `${def.key}-seal`, t: def.sealAt, device: "SYS", type: "evidence.sealed", truck: def.truck });
  }
  return out.sort((a, b) => a.t - b.t);
}
// first critical alert of a run at a given cap (it does not depend on the clock)
const critCache = new Map<string, number | null>();
function firstCritical(def: RunDef, cap: number, _ack: number | null) {
  const key = `${def.key}|${cap}`;
  if (!critCache.has(key)) {
    const all = def.events.filter((e) => unitOk(e.device, cap));
    const m = evaluate(all, CTX, def.dur).find((x) => x.tier === "critical");
    critCache.set(key, m ? m.t : null);
  }
  return critCache.get(key)!;
}

export type Feed = { def: RunDef; t: number; events: SensorEvent[]; matches: Match[]; inc: ReturnType<typeof incident>; crit: number | null; ackAt: number | null; sealed: boolean };
let memo: { key: string; feed: Feed } | null = null;
/** What the control room knows at this moment. Recomputed only when a new event lands or the run changes. */
export function feed(): Feed | null {
  const r = activeRun();
  if (!r) return null;
  const s = store.get();
  const ev = emitted(r.def, r.t, s.cap, s.ackT);
  // trip-overdue checks depend on time as well as events: quantise to a quarter second
  const key = `${r.def.key}|${s.cap}|${s.ackT}|${ev.length}|${Math.floor(r.t * 4)}`;
  if (memo && memo.key === key) { memo.feed.t = r.t; return memo.feed; }
  const matches = evaluate(ev, CTX, r.t);
  const inc = incident(matches, r.def.truck, ev);
  const ack = ev.find((e) => e.type === "qrt.acknowledged");
  const f: Feed = { def: r.def, t: r.t, events: ev, matches, inc, crit: firstCritical(r.def, s.cap, s.ackT), ackAt: ack ? ack.t : null, sealed: ev.some((e) => e.type === "evidence.sealed") };
  memo = { key, feed: f };
  return f;
}

// ---------- the phone ----------
export type PhoneState = "hidden" | "lock" | "app";
/** The phone slides in at the first critical alert, opens the app two seconds later, and leaves eight seconds after the acknowledgement. */
export function phoneState(f: Feed | null): PhoneState {
  if (!f || f.crit == null || f.t < f.crit) return "hidden";
  const s = store.get();
  if (s.phoneOff) return "hidden";
  if (f.ackAt != null && f.t > f.ackAt + 8) return "hidden";
  return f.t < f.crit + 2 ? "lock" : "app";
}

// ---------- the catch chain, in words built from the matched events ----------
const m2 = (a?: V2, b?: V2) => (a && b ? Math.round(Math.hypot(a[0] - b[0], a[1] - b[1])) : 0);
export const unitOf = (id: string): Unit | undefined => UNIT[id];
/** One line for what a device saw, and one for how it confirmed (or escalated) the step before it. */
export function explain(e: SensorEvent, prev: SensorEvent | undefined, all: SensorEvent[]): { saw: string; why: string } {
  const p = e.payload ?? {};
  const lastFix = [...all].reverse().find((x) => x.type === "lora.position" && x.truck === e.truck && x.t <= e.t && x.pos && x !== e);
  switch (e.type) {
    case "lora.position": {
      const first = all.find((x) => x.type === "lora.position" && x.truck === e.truck && x.pos && !CTX.inCorridor(x.pos));
      return { saw: `${e.truck}'s tracker reported a position ${Math.round(distTo(PIT, e.pos!))} m from the haul road, outside the ${CORRIDOR_HALF * 2} m corridor.`, why: first && first !== e ? "Still outside after the dwell time: not a GPS wobble." : "Geofence breach on an open trip → warning raised." };
    }
    case "radar.track": {
      const fx = [...all].reverse().find((x) => x.type === "lora.position" && x.t <= e.t && x.pos);
      return { saw: `Radar R-1 detected a vehicle-size target off the haul road, ${p.range ?? "?"} m from the mast.`, why: fx ? `Matches the LoRa position of ${fx.truck} within ${m2(fx.pos, e.pos)} m → it is our truck, not a stray reading.` : "A vehicle where no vehicle should be." };
    }
    case "ptz.snapshot": return { saw: "PTZ-1 swung to the radar's bearing. The heat camera shows a loaded truck: hot engine and tyres, cool body.", why: "Independent picture of the same vehicle → confirmed and escalated to critical." };
    case "drone.track": return { saw: "Tethered drone D-1 rose from its pad and holds a heat-camera view of the truck from above.", why: "Keeps a position on the truck that no jammer can blind." };
    case "das.alarm": {
      const masked = A.DAS_MASKED.includes(Number(p.segment));
      return { saw: `Buried fibre felt a heavy vehicle cross segment ${p.segment}, ${p.fromBox} m from the sensing box.`, why: masked ? "Masked segment: a village crossing. Logged, not alarmed." : `Segment ${p.segment} is the coal-zone edge, not a masked village crossing → the load left the coal zone.` };
    }
    case "bodyup.changed": return { saw: `Body-up sensor: body raised ${p.angle ?? "?"}° outside the hopper and every dump zone.`, why: p.posFrom ? `Position from drone ${p.posFrom} (GPS jammed) → the coal was unloaded in a field.` : "→ the coal was unloaded where it should not be." };
    case "gps.lost": return { saw: `${e.truck}'s main tracker lost its GPS fix${lastFix ? `, ${m2(lastFix.pos, offAt(e.t))} m past its last fix` : ""}.`, why: "On its own, a fault or a jammer." };
    case "lora.heartbeat": return { saw: `Hidden tracker ${e.device} still checks in over LoRa, with no location fix.`, why: "GPS lost but the radio alive → jammer suspected (a jammer blinds GPS, not LoRa)." };
    case "camera.capture": {
      const dark = all.find((x) => x.type === "gps.lost" && x.t <= e.t);
      return { saw: "Crossing camera recorded a heavy truck at night. No tag answered.", why: dark ? `${dark.truck}'s GPS has been dark since ${Math.round(e.t - dark.t)} s before → the photo is most likely ${dark.truck}, and it is leaving the lease.` : "An untagged heavy vehicle at a crossing → identity alert." };
    }
    case "pass.requested": return { saw: `A second transit pass was requested for trip ${e.trip}.`, why: "The trip already has a pass tied to its tag and weight → refused and logged." };
    case "pass.issued": return { saw: `Pass ${p.pass ?? ""} issued for trip ${e.trip}, tied to tag and weight.`, why: "One pass per trip." };
    default: return { saw: e.type, why: prev ? "" : "" };
  }
}
/** Short witness names for the summary card. */
export function witnessName(e: SensorEvent) {
  switch (e.type) {
    case "lora.position": return "LoRa geofence";
    case "radar.track": return `radar ${e.device}`;
    case "ptz.snapshot": return `thermal ${e.device}`;
    case "drone.track": return `tethered drone ${e.device}`;
    case "das.alarm": return `fibre segment ${e.payload?.segment}`;
    case "camera.capture": return `crossing camera ${e.device}`;
    case "pass.requested": return "pass register";
    case "bodyup.changed": return "body-up sensor";
    default: return e.device;
  }
}
/** The summary card at the end of the run, generated from the chain. */
export function summary(f: Feed) {
  const w = f.inc.witnesses;
  if (!w.length) return "";
  const n = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"][w.length] ?? String(w.length);
  const parts = [`${f.def.truck} was caught by ${n} independent witness${w.length === 1 ? "" : "es"}: ${w.map((x) => witnessName(x.event)).join(" → ")}.`];
  if (f.inc.jammer) parts.push(`Jammer attempt detected via hidden LoRa tracker${f.inc.jammer.events.find((e) => e.type === "lora.heartbeat") ? "" : ""}.`);
  if (f.def.loadT && f.inc.matches.some((x) => x.rule === "bodyup_outside_dump" || x.rule === "unload_outside_majri")) parts.push(`Estimated loss ${f.def.loadT.toFixed(1)} t (illustrative).`);
  if (f.sealed) parts.push("Evidence sealed; debit note drafted.");
  return parts.join(" ");
}
/** Seek the playing run to scenario second l (theft chapter or build stop). The acknowledgement survives only if it came earlier. */
export function runSeek(l: number) {
  const s = store.get();
  l = Math.max(0, l);
  clock.t = s.chapter === BUILD ? BUILD_STARTS[stopIndex()] + l : l;
  const keep = s.ackT != null && s.ackT <= l;
  store.set({ seek: s.seek + 1, ...(keep ? {} : { ackT: null, phoneOff: false, closed: "none" as const }) });
}
/** The presenter acknowledges on the phone (or in the Alert tab). */
export function acknowledge() { const f = feed(); if (f && f.crit != null && f.t >= f.crit && f.ackAt == null) store.set({ ackT: f.t }); }
