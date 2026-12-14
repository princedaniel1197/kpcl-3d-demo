/**
 * The control room's rules engine. Pure TypeScript with no imports, so it runs the same in the browser and in
 * the unit tests (tests/rules.test.ts, run with `npm test`).
 *
 * A scenario emits sensor events. The engine reads every event emitted so far, and each rule returns the
 * alerts it raises, with the exact events that satisfied it. The catch chain, the witness matrix and the
 * evidence pack are all built from those matched events, never from typed text.
 *
 * Geometry (is this point in the corridor, in a dump zone, in the Majri yard?) comes in through a Ctx, so the
 * rules do not depend on the 3D model.
 */

export type V2 = [number, number];
export type EventType =
  | "trip.opened" | "trip.closed" | "gps.position" | "lora.heartbeat" | "lora.silent" | "gps.lost" | "vts.position"
  | "radar.track" | "ptz.slew" | "ptz.snapshot" | "drone.dispatched" | "drone.track" | "das.alarm" | "bodyup.changed"
  | "load.changed" | "rfid.read" | "camera.capture" | "weighbridge.weight" | "pass.issued" | "pass.requested" | "qrt.acknowledged" | "evidence.sealed";

export type SensorEvent = {
  /** unique within a scenario */
  id: string;
  /** scenario seconds */
  t: number;
  /** device id from the registry (anchors UNITS), or "SYS" for the software itself */
  device: string;
  type: EventType;
  truck?: string;
  trip?: string;
  pos?: V2;
  payload?: Record<string, unknown>;
};

export type Ctx = {
  inCorridor: (p: V2) => boolean;
  /** hopper, overburden dumps (pit trucks may unload here) */
  inDumpZone: (p: V2) => boolean;
  inMajriYard: (p: V2) => boolean;
  /** DAS segments masked because people cross there every day */
  masked: number[];
  /** seconds a trip may stay open before it is overdue */
  tripLimit: number;
  /** a radar track this close to a tracker's last fix is the same vehicle, metres */
  matchRadius: number;
  /** how long a truck must stay outside its corridor before it is escalated, seconds */
  dwell: number;
  /** allowed difference between two weighings of the same load, tonnes */
  weightTol: number;
  /** which kind of truck a number is */
  kind: (truck: string) => "pit" | "road";
  /** the hidden tracker fitted to a truck, if any */
  hiddenOf: (truck: string) => string | undefined;
  /** the main tracker fitted to a truck */
  trackerOf: (truck: string) => string | undefined;
};

export type Tier = "warning" | "critical";
/** What a witness confirmed. The witness matrix has one row per stage. */
export type Stage = "left corridor" | "identity" | "crossed boundary" | "unloaded" | "jammer" | "not delivered" | "weight" | "pass";
export const STAGES: Stage[] = ["left corridor", "identity", "crossed boundary", "unloaded", "jammer", "not delivered", "weight", "pass"];

export type RuleId =
  | "load_gone_outside" | "geofence_breach" | "offroute_confirmed" | "radar_offroad" | "radar_matched" | "jammer" | "both_dark" | "das_breach"
  | "bodyup_outside_dump" | "trip_not_closed" | "weight_mismatch" | "duplicate_pass" | "identity_mismatch" | "unload_outside_majri";

export type Match = {
  rule: RuleId;
  tier: Tier;
  /** scenario seconds at which the rule was satisfied */
  t: number;
  truck?: string;
  /** the events that satisfied the rule, in time order */
  events: SensorEvent[];
  /** which stage each matched event confirms */
  stages: Partial<Record<Stage, string[]>>;
  title: string;
};

type Rule = { id: RuleId; name: string; tier: Tier; run: (ev: SensorEvent[], ctx: Ctx, now: number) => Match[] };

const dist = (a: V2, b: V2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const byT = (a: SensorEvent, b: SensorEvent) => a.t - b.t;
const fix = (e: SensorEvent) => e.payload?.fix !== false && !!e.pos;
const openTrips = (ev: SensorEvent[]) => ev.filter((e) => e.type === "trip.opened");
const lastBefore = (ev: SensorEvent[], f: (e: SensorEvent) => boolean, t: number) => { let r: SensorEvent | undefined; for (const e of ev) if (e.t <= t && f(e)) r = e; return r; };
const stage = (pairs: [Stage, SensorEvent[]][]) => { const o: Partial<Record<Stage, string[]>> = {}; for (const [s, es] of pairs) o[s] = [...new Set([...(o[s] ?? []), ...es.map((e) => e.device)])]; return o; };
const m = (rule: RuleId, tier: Tier, t: number, truck: string | undefined, events: SensorEvent[], stages: Partial<Record<Stage, string[]>>, title: string): Match => ({ rule, tier, t, truck, events: [...new Set(events)].sort(byT), stages, title });

/** The first position fix outside the corridor, for each truck with an open trip. */
function firstBreach(ev: SensorEvent[], ctx: Ctx) {
  const out = new Map<string, SensorEvent>();
  for (const e of ev) if (e.type === "gps.position" && e.truck && fix(e) && !ctx.inCorridor(e.pos!) && !out.has(e.truck) && openTrips(ev).some((o) => o.truck === e.truck && o.t <= e.t)) out.set(e.truck, e);
  return out;
}

export const RULES: Rule[] = [
  {
    id: "geofence_breach", name: "Geofence breach", tier: "warning",
    run: (ev, ctx) => [...firstBreach(ev, ctx)].map(([truck, e]) => m("geofence_breach", "warning", e.t, truck, [e], stage([["left corridor", [e]]]), `${truck} off corridor`)),
  },
  {
    // still outside after the dwell time: not a GPS wobble. A radar track at the same spot, where one is fitted, is added as a second witness
    id: "offroute_confirmed", name: "Off route, confirmed", tier: "critical",
    run: (ev, ctx) => {
      const out: Match[] = [];
      for (const [truck, b] of firstBreach(ev, ctx)) {
        const still = ev.find((e) => e.type === "gps.position" && e.truck === truck && fix(e) && e.t >= b.t + ctx.dwell && !ctx.inCorridor(e.pos!));
        if (!still) continue;
        const radar = ev.find((e) => e.type === "radar.track" && e.t >= b.t && e.t <= still.t && e.pos && nearTruck(ev, truck, e, ctx));
        const evs = [b, ...(radar ? [radar] : []), still];
        out.push(m("offroute_confirmed", "critical", still.t, truck, evs, stage([["left corridor", evs]]), `${truck} still outside the pit geofence`));
      }
      return out;
    },
  },
  {
    id: "radar_offroad", name: "Radar: vehicle off the road", tier: "warning",
    run: (ev) => ev.filter((e) => e.type === "radar.track" && e.payload?.offRoad === true).slice(0, 1).map((e) => m("radar_offroad", "warning", e.t, undefined, [e], stage([["left corridor", [e]]]), "Vehicle off the road")),
  },
  {
    id: "radar_matched", name: "Radar track matched to a tracker", tier: "warning",
    run: (ev, ctx) => {
      const out: Match[] = [];
      for (const r of ev.filter((e) => e.type === "radar.track" && e.pos)) {
        const lp = lastBefore(ev, (e) => e.type === "gps.position" && fix(e) && dist(e.pos!, r.pos!) <= ctx.matchRadius && r.t - e.t <= 6, r.t);
        if (lp && !out.some((x) => x.truck === lp.truck)) out.push(m("radar_matched", "warning", r.t, lp.truck, [lp, r], stage([["identity", [r]]]), `Radar track is ${lp.truck}`));
      }
      return out;
    },
  },
  {
    // a jammer blinds GPS, not the LoRa radio: the hidden tracker keeps checking in, with no location
    id: "jammer", name: "Jammer suspected", tier: "critical",
    run: (ev, ctx) => {
      const out: Match[] = [];
      for (const g of ev.filter((e) => e.type === "gps.lost" && e.truck)) {
        const hid = ctx.hiddenOf(g.truck!);
        const hb = ev.find((e) => e.type === "lora.heartbeat" && e.device === hid && e.payload?.fix === false && e.t >= g.t - 2 && e.t <= g.t + 60);
        if (hb && !out.some((x) => x.truck === g.truck)) out.push(m("jammer", "critical", Math.max(g.t, hb.t), g.truck, [g, hb], stage([["jammer", [g, hb]]]), `${g.truck}: jammer suspected`));
      }
      return out;
    },
  },
  {
    // both trackers silent: pulled or destroyed, not jammed
    id: "both_dark", name: "Both trackers dark", tier: "critical",
    run: (ev, ctx) => {
      const out: Match[] = [];
      for (const a of ev.filter((e) => e.type === "lora.silent" && e.truck)) {
        const other = a.device === ctx.trackerOf(a.truck!) ? ctx.hiddenOf(a.truck!) : ctx.trackerOf(a.truck!);
        const b = ev.find((e) => e.type === "lora.silent" && e.device === other && Math.abs(e.t - a.t) <= 120);
        if (b && !out.some((x) => x.truck === a.truck)) out.push(m("both_dark", "critical", Math.max(a.t, b.t), a.truck, [a, b], stage([["jammer", [a, b]]]), `${a.truck}: both trackers dark`));
      }
      return out;
    },
  },
  {
    id: "das_breach", name: "Fibre: crossing outside a masked segment", tier: "critical",
    run: (ev, ctx) => ev.filter((e) => e.type === "das.alarm" && !ctx.masked.includes(Number(e.payload?.segment)) && e.payload?.heavy !== false).slice(0, 1).map((e) => {
      const truck = e.truck ?? truckNear(ev, e, ctx);
      return m("das_breach", "critical", e.t, truck, [e], stage([["crossed boundary", [e]]]), `Heavy vehicle over the fibre, segment ${e.payload?.segment}`);
    }),
  },
  {
    id: "bodyup_outside_dump", name: "Unloaded outside a dump zone", tier: "critical",
    run: (ev, ctx) => ev.filter((e) => e.type === "bodyup.changed" && e.payload?.raised === true && e.pos && e.truck && ctx.kind(e.truck) === "pit" && !ctx.inDumpZone(e.pos)).slice(0, 1)
      .map((e) => m("bodyup_outside_dump", "critical", e.t, e.truck, [e], stage([["unloaded", [e]]]), `${e.truck}: body raised outside the pit and crusher geofences`)),
  },
  {
    // the load sensor on the axle says the truck went from loaded to empty, somewhere it may not unload
    id: "load_gone_outside", name: "Load gone outside the geofences", tier: "warning",
    run: (ev, ctx) => ev.filter((e) => e.type === "load.changed" && e.payload?.loaded === false && e.pos && e.truck && (ctx.kind(e.truck) === "pit" ? !ctx.inDumpZone(e.pos) : !ctx.inMajriYard(e.pos))).slice(0, 1)
      .map((e) => m("load_gone_outside", "warning", e.t, e.truck, [e], stage([["unloaded", [e]]]), `${e.truck}: load sensor reads empty outside the geofences`)),
  },
  {
    id: "unload_outside_majri", name: "Road truck unloaded outside the Majri yard", tier: "critical",
    run: (ev, ctx) => ev.filter((e) => e.type === "bodyup.changed" && e.payload?.raised === true && e.pos && e.truck && ctx.kind(e.truck) === "road" && !ctx.inMajriYard(e.pos)).slice(0, 1)
      .map((e) => m("unload_outside_majri", "critical", e.t, e.truck, [e], stage([["unloaded", [e]]]), `${e.truck} unloaded outside the Majri yard`)),
  },
  {
    id: "trip_not_closed", name: "Trip not closed in time", tier: "warning",
    run: (ev, ctx, now) => openTrips(ev).filter((o) => now - o.t >= ctx.tripLimit && !ev.some((e) => e.trip === o.trip && (e.type === "trip.closed" || (e.type === "rfid.read" && e.payload?.at === "hopper") || (e.type === "bodyup.changed" && e.payload?.raised === true && !!e.pos && ctx.inDumpZone(e.pos)))))
      .map((o) => m("trip_not_closed", "warning", o.t + ctx.tripLimit, o.truck, [o], stage([["not delivered", [o]]]), `${o.truck}: trip ${o.trip} not closed`)),
  },
  {
    id: "weight_mismatch", name: "Weight mismatch", tier: "warning",
    run: (ev, ctx) => {
      const out: Match[] = [];
      const w = ev.filter((e) => e.type === "weighbridge.weight");
      for (const b of w) {
        // the same trip weighed twice (dispatch against arrival), or an empty truck against its own record
        const a = w.find((x) => x !== b && x.t < b.t && x.trip && x.trip === b.trip && x.payload?.what === b.payload?.what);
        const rec = b.payload?.record as number | undefined;
        const diff = a ? Math.abs(Number(a.payload?.tonnes) - Number(b.payload?.tonnes)) : rec != null ? Math.abs(rec - Number(b.payload?.tonnes)) : 0;
        if (diff > ctx.weightTol) out.push(m("weight_mismatch", "warning", b.t, b.truck, a ? [a, b] : [b], stage([["weight", a ? [a, b] : [b]]]), `${b.truck}: ${diff.toFixed(1)} t difference`));
      }
      return out;
    },
  },
  {
    id: "duplicate_pass", name: "Duplicate transit pass", tier: "critical",
    run: (ev) => ev.filter((e) => e.type === "pass.requested").flatMap((r) => {
      const first = ev.find((e) => e.type === "pass.issued" && e.trip === r.trip && e.t < r.t);
      return first ? [m("duplicate_pass", "critical", r.t, r.truck, [first, r], stage([["pass", [first, r]]]), `Second pass for trip ${r.trip} flagged`)] : [];
    }),
  },
  {
    // a heavy vehicle on camera with no tag read, or a tag read where its own tracker says the truck is not
    id: "identity_mismatch", name: "Identity mismatch", tier: "warning",
    run: (ev, ctx) => {
      const out: Match[] = [];
      for (const c of ev.filter((e) => e.type === "camera.capture" && e.payload?.heavy === true)) {
        const read = ev.find((e) => e.type === "rfid.read" && e.device === c.payload?.reader && Math.abs(e.t - c.t) <= 5);
        if (read) continue;
        // a truck whose GPS went dark (and has had no fix since) is the likely one: tie the capture to it
        const dark = ev.filter((e) => e.type === "gps.lost" && e.truck && e.t <= c.t && !ev.some((x) => x.type === "gps.position" && x.truck === e.truck && fix(x) && x.t > e.t && x.t <= c.t));
        const truck = c.truck ?? dark[dark.length - 1]?.truck;
        out.push(m("identity_mismatch", "warning", c.t, truck, [c], stage([["identity", [c]]]), truck ? `Untagged heavy truck at a crossing: likely ${truck}` : "Heavy vehicle with no tag"));
      }
      for (const r of ev.filter((e) => e.type === "rfid.read" && e.truck && e.pos)) {
        const lp = lastBefore(ev, (e) => e.type === "gps.position" && e.truck === r.truck && fix(e), r.t);
        if (lp && r.t - lp.t < 30 && dist(lp.pos!, r.pos!) > 500) out.push(m("identity_mismatch", "warning", r.t, r.truck, [lp, r], stage([["identity", [lp, r]]]), `${r.truck}: tag read away from its tracker`));
      }
      return out;
    },
  },
];

/** Is radar track r where this truck's tracker last put it? */
function nearTruck(ev: SensorEvent[], truck: string, r: SensorEvent, ctx: Ctx) {
  const lp = lastBefore(ev, (e) => e.type === "gps.position" && e.truck === truck && fix(e), r.t);
  return !!lp && dist(lp.pos!, r.pos!) <= ctx.matchRadius;
}
/** The truck whose recent fix (its tracker, or a drone following it) is nearest an event's position (for sensors that do not identify what they feel). */
function truckNear(ev: SensorEvent[], e: SensorEvent, ctx: Ctx) {
  let best: string | undefined, bd = ctx.matchRadius * 6;
  for (const p of ev) if ((p.type === "gps.position" || p.type === "drone.track") && p.truck && fix(p) && e.pos && p.t <= e.t && e.t - p.t < 10 && dist(p.pos!, e.pos) < bd) { bd = dist(p.pos!, e.pos); best = p.truck; }
  return best;
}

/** Every alert the events so far raise, in time order. */
export function evaluate(ev: SensorEvent[], ctx: Ctx, now: number): Match[] {
  const sorted = [...ev].sort(byT);
  return RULES.flatMap((r) => r.run(sorted, ctx, now)).filter((x) => x.t <= now).sort((a, b) => a.t - b.t);
}

// ---------- incident: one truck's alerts, read together ----------
export type Witness = {
  device: string;
  /** the event that made this device a witness */
  event: SensorEvent;
  stages: Stage[];
  /** points it adds to the confidence meter */
  weight: number;
};
/** How much each kind of witness adds to the confidence that the truck was diverted (it is independent evidence). */
export const WEIGHT: Partial<Record<EventType, number>> = { "gps.position": 30, "radar.track": 18, "ptz.snapshot": 14, "drone.track": 10, "das.alarm": 14, "bodyup.changed": 12, "load.changed": 12, "lora.heartbeat": 0, "gps.lost": 0, "trip.opened": 2, "camera.capture": 25, "pass.requested": 60 };
const WITNESS_TYPES: EventType[] = ["gps.position", "radar.track", "ptz.snapshot", "drone.track", "das.alarm", "bodyup.changed", "load.changed", "camera.capture", "pass.requested"];

/**
 * One truck's incident: its alerts and the independent witnesses that agreed, in the order they spoke.
 * Each device counts once, on the first event of its that any rule matched. Jammer evidence (GPS lost, the
 * hidden tracker's heartbeat) is kept apart: it explains a silence, it does not see the truck.
 */
export function incident(matches: Match[], truck: string, ev: SensorEvent[] = []) {
  const mine = matches.filter((x) => x.truck === truck || (!x.truck && x.rule === "radar_offroad"));
  const seen = new Map<string, Witness>();
  for (const x of mine) for (const e of x.events) {
    if (!WITNESS_TYPES.includes(e.type)) continue;
    const st = (Object.entries(x.stages) as [Stage, string[]][]).filter(([, ds]) => ds.includes(e.device)).map(([s]) => s);
    const w = seen.get(e.device);
    if (!w) seen.set(e.device, { device: e.device, event: e, stages: st, weight: WEIGHT[e.type] ?? 5 });
    else { w.stages = [...new Set([...w.stages, ...st])]; if (e.t < w.event.t) w.event = e; }
  }
  // the drone follows the truck once it is up; it is a witness when the drone's own track is part of the record
  for (const e of ev) if (e.type === "drone.track" && e.truck === truck && !seen.has(e.device) && mine.some((x) => x.tier === "critical" && x.t <= e.t)) seen.set(e.device, { device: e.device, event: e, stages: ["identity"], weight: WEIGHT["drone.track"]! });
  const witnesses = [...seen.values()].sort((a, b) => a.event.t - b.event.t);
  const jam = mine.find((x) => x.rule === "jammer");
  const dark = mine.find((x) => x.rule === "both_dark");
  const critical = mine.find((x) => x.tier === "critical");
  // a jammer is itself strong evidence of intent; a duplicate pass on its own is an attempt on record
  const confidence = Math.min(99, witnesses.reduce((s, w) => s + w.weight, 0) + (jam ? 30 : 0));
  return { truck, matches: mine, witnesses, jammer: jam, dark, critical, tier: critical ? "critical" as Tier : mine.length ? "warning" as Tier : null, confidence };
}
export type Incident = ReturnType<typeof incident>;
