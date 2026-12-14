// Unit tests for the rules engine, one or more per rule. Run with: npm test (Node's own test runner, no extra packages).
import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, incident, type Ctx, type SensorEvent } from "../src/lib/rules.ts";

// A straight corridor along y = 0 (30 m either side), a dump zone round (500, 0), the Majri yard x < -1000.
const ctx: Ctx = {
  inCorridor: (p) => Math.abs(p[1]) <= 30,
  inDumpZone: (p) => Math.hypot(p[0] - 500, p[1]) < 60,
  inMajriYard: (p) => p[0] < -1000,
  masked: [1, 2],
  tripLimit: 30,
  matchRadius: 40,
  dwell: 5,
  weightTol: 0.5,
  kind: (t) => (t.startsWith("R") ? "road" : "pit"),
  hiddenOf: (t) => (t === "T-1" ? "HT-1" : t === "R-9" ? "HT-9" : undefined),
  trackerOf: (t) => (t === "T-1" ? "LT-1" : t === "R-9" ? "LT-9" : undefined),
};
let n = 0;
const e = (t: number, device: string, type: SensorEvent["type"], extra: Partial<SensorEvent> = {}): SensorEvent => ({ id: `e${n++}`, t, device, type, ...extra });
const opened = e(0, "SYS", "trip.opened", { truck: "T-1", trip: "TR-1" });
const rules = (ev: SensorEvent[], now = 100) => evaluate(ev, ctx, now).map((m) => m.rule);

test("geofence breach: a fix outside the corridor on an open trip", () => {
  const ev = [opened, e(4, "LT-1", "gps.position", { truck: "T-1", pos: [100, 5] }), e(9, "LT-1", "gps.position", { truck: "T-1", pos: [150, 80] })];
  const m = evaluate(ev, ctx, 10).find((x) => x.rule === "geofence_breach");
  assert.ok(m);
  assert.equal(m.t, 9);
  assert.equal(m.tier, "warning");
  assert.deepEqual(m.events.map((x) => x.t), [9]);
});

test("geofence breach: nothing while the truck stays inside", () => {
  assert.ok(!rules([opened, e(4, "LT-1", "gps.position", { truck: "T-1", pos: [100, 5] })]).includes("geofence_breach"));
});

test("off route, confirmed: still outside the pit geofence after the dwell time", () => {
  const out = e(9, "LT-1", "gps.position", { truck: "T-1", pos: [150, 80] });
  const radar = e(11, "R-1", "radar.track", { pos: [160, 90], payload: { offRoad: true } });
  const still = e(14, "LT-1", "gps.position", { truck: "T-1", pos: [180, 120] });
  assert.ok(rules([opened, out, still]).includes("offroute_confirmed"), "the tracker alone is enough");
  assert.ok(!rules([opened, out, radar], 12).includes("offroute_confirmed"), "dwell not yet passed");
  const m = evaluate([opened, out, radar, still], ctx, 15).find((x) => x.rule === "offroute_confirmed");
  assert.ok(m);
  assert.equal(m.tier, "critical");
  assert.equal(m.t, 14);
});

test("radar off-road: a vehicle-size target away from the road", () => {
  assert.ok(rules([e(11, "R-1", "radar.track", { pos: [0, 300], payload: { offRoad: true } })]).includes("radar_offroad"));
  assert.ok(!rules([e(11, "R-1", "radar.track", { pos: [0, 0], payload: { offRoad: false } })]).includes("radar_offroad"));
});

test("radar matched to tracker: within the match radius of the last fix", () => {
  const fixAt = e(9, "LT-1", "gps.position", { truck: "T-1", pos: [150, 80] });
  const near = evaluate([fixAt, e(11, "R-1", "radar.track", { pos: [170, 95] })], ctx, 12).find((x) => x.rule === "radar_matched");
  assert.equal(near?.truck, "T-1");
  assert.ok(!rules([fixAt, e(11, "R-1", "radar.track", { pos: [400, 400] })]).includes("radar_matched"));
});

test("jammer: GPS lost while the hidden LoRa tracker still checks in with no fix", () => {
  const lost = e(19, "LT-1", "gps.lost", { truck: "T-1" });
  const hb = e(19.6, "HT-1", "lora.heartbeat", { truck: "T-1", payload: { fix: false } });
  const m = evaluate([lost, hb], ctx, 20).find((x) => x.rule === "jammer");
  assert.ok(m);
  assert.equal(m.tier, "critical");
  // a heartbeat that still has a fix is not a jammer
  assert.ok(!rules([lost, e(19.6, "HT-1", "lora.heartbeat", { truck: "T-1", payload: { fix: true } })]).includes("jammer"));
});

test("both dark: main and hidden trackers silent together is its own alert", () => {
  const ev = [e(5, "LT-1", "lora.silent", { truck: "T-1" }), e(40, "HT-1", "lora.silent", { truck: "T-1" })];
  assert.ok(rules(ev).includes("both_dark"));
  assert.ok(!rules(ev).includes("jammer"));
  assert.ok(!rules([ev[0]]).includes("both_dark"));
});

test("DAS breach: only outside a masked segment", () => {
  assert.ok(rules([e(22, "DAS-1", "das.alarm", { pos: [0, 0], payload: { segment: 14, heavy: true } })]).includes("das_breach"));
  assert.ok(!rules([e(22, "DAS-1", "das.alarm", { pos: [0, 0], payload: { segment: 2, heavy: true } })]).includes("das_breach"));
});

test("body-up outside a dump zone: a pit tipper unloading in a field", () => {
  assert.ok(rules([e(27, "BU-1", "bodyup.changed", { truck: "T-1", pos: [900, 400], payload: { raised: true } })]).includes("bodyup_outside_dump"));
  assert.ok(!rules([e(27, "BU-1", "bodyup.changed", { truck: "T-1", pos: [510, 10], payload: { raised: true } })]).includes("bodyup_outside_dump"));
});

test("trip not closed in time: no hopper read and no close within the limit", () => {
  assert.ok(!rules([opened], 20).includes("trip_not_closed"));
  assert.ok(rules([opened], 31).includes("trip_not_closed"));
  assert.ok(!rules([opened, e(20, "RF-H", "rfid.read", { truck: "T-1", trip: "TR-1", payload: { at: "hopper" } })], 31).includes("trip_not_closed"));
});

test("weight mismatch: dispatch against arrival, and empty against the truck's record", () => {
  const a = e(1, "WB-D", "weighbridge.weight", { truck: "R-9", trip: "RT-1", payload: { what: "net", tonnes: 28.7 } });
  assert.ok(rules([a, e(30, "WB-M1", "weighbridge.weight", { truck: "R-9", trip: "RT-1", payload: { what: "net", tonnes: 26.1 } })]).includes("weight_mismatch"));
  assert.ok(!rules([a, e(30, "WB-M1", "weighbridge.weight", { truck: "R-9", trip: "RT-1", payload: { what: "net", tonnes: 28.5 } })]).includes("weight_mismatch"));
  assert.ok(rules([e(6, "WB-C2", "weighbridge.weight", { truck: "T-1", payload: { what: "empty", tonnes: 14.1, record: 12.5 } })]).includes("weight_mismatch"));
});

test("duplicate transit pass: a second request for a trip that has one", () => {
  const issued = e(1.6, "SYS", "pass.issued", { truck: "R-9", trip: "RT-1" });
  assert.ok(rules([issued, e(6.2, "SYS", "pass.requested", { truck: "R-9", trip: "RT-1" })]).includes("duplicate_pass"));
  assert.ok(!rules([issued, e(6.2, "SYS", "pass.requested", { truck: "R-9", trip: "RT-2" })]).includes("duplicate_pass"));
});

test("identity mismatch: a heavy vehicle on camera with no tag, or a tag read away from its tracker", () => {
  assert.ok(rules([e(13, "CAM-X1", "camera.capture", { payload: { heavy: true, reader: "RF-X1" } })]).includes("identity_mismatch"));
  assert.ok(!rules([e(13, "CAM-X1", "camera.capture", { payload: { heavy: true, reader: "RF-X1" } }), e(13.5, "RF-X1", "rfid.read", { truck: "T-1" })]).includes("identity_mismatch"));
  assert.ok(rules([e(1, "LT-1", "gps.position", { truck: "T-1", pos: [0, 0] }), e(10, "RF-X1", "rfid.read", { truck: "T-1", pos: [2000, 0] })]).includes("identity_mismatch"));
});

test("unload outside the Majri yard: road trucks only", () => {
  assert.ok(rules([e(9, "BU-9", "bodyup.changed", { truck: "R-9", pos: [0, 0], payload: { raised: true } })]).includes("unload_outside_majri"));
  assert.ok(!rules([e(9, "BU-9", "bodyup.changed", { truck: "R-9", pos: [-1200, 0], payload: { raised: true } })]).includes("unload_outside_majri"));
});

test("incident: witnesses come from matched events, in order, each device once", () => {
  const ev = [
    opened,
    e(9, "LT-1", "gps.position", { truck: "T-1", pos: [150, 80] }),
    e(11, "R-1", "radar.track", { pos: [160, 90], payload: { offRoad: true } }),
    e(12, "PTZ-1", "ptz.snapshot", { truck: "T-1", pos: [160, 90] }),
    e(14, "LT-1", "gps.position", { truck: "T-1", pos: [180, 120] }),
    e(17, "D-1", "drone.track", { truck: "T-1", pos: [190, 140] }),
    e(19, "LT-1", "gps.lost", { truck: "T-1" }),
    e(19.5, "HT-1", "lora.heartbeat", { truck: "T-1", payload: { fix: false } }),
    e(22, "DAS-1", "das.alarm", { pos: [200, 160], payload: { segment: 14, heavy: true } }),
    e(27, "BU-1", "bodyup.changed", { truck: "T-1", pos: [220, 200], payload: { raised: true } }),
  ];
  const inc = incident(evaluate(ev, ctx, 28), "T-1", ev);
  assert.deepEqual(inc.witnesses.map((w) => w.device), ["LT-1", "R-1", "D-1", "DAS-1", "BU-1"]);
  assert.ok(inc.jammer, "jammer kept apart from the witnesses");
  assert.equal(inc.tier, "critical");
  assert.ok(inc.confidence > 80 && inc.confidence <= 99);
  assert.ok(inc.witnesses.find((w) => w.device === "R-1")?.stages.includes("left corridor"));
});

test("identity mismatch: an untagged truck on camera is tied to a truck whose GPS is dark", () => {
  const ev = [opened, e(1, "LT-1", "gps.position", { truck: "T-1", pos: [100, 5] }), e(3, "LT-1", "gps.lost", { truck: "T-1" }), e(4, "HT-1", "lora.heartbeat", { truck: "T-1", payload: { fix: false } }), e(13, "CAM-X1", "camera.capture", { pos: [400, 300], payload: { heavy: true, reader: "RF-X1" } })];
  const m = evaluate(ev, ctx, 14).find((x) => x.rule === "identity_mismatch");
  assert.equal(m?.truck, "T-1");
  const inc = incident(evaluate(ev, ctx, 14), "T-1", ev);
  assert.ok(inc.jammer);
  assert.ok(inc.witnesses.some((w) => w.device === "CAM-X1"));
  assert.ok(inc.confidence >= 50);
});

test("load sensor: empty outside the geofences is flagged, empty at the hopper is not", () => {
  assert.ok(rules([e(28, "LS-1", "load.changed", { truck: "T-1", pos: [0, 300], payload: { loaded: false } })]).includes("load_gone_outside"));
  assert.ok(!rules([e(28, "LS-1", "load.changed", { truck: "T-1", pos: [0, 300], payload: { loaded: true } })]).includes("load_gone_outside"));
});

test("incident, base scope: tracker, body-up and load sensor are three witnesses", () => {
  const ev = [
    opened,
    e(9, "LT-1", "gps.position", { truck: "T-1", pos: [150, 80] }),
    e(14, "LT-1", "gps.position", { truck: "T-1", pos: [180, 120] }),
    e(27, "BU-1", "bodyup.changed", { truck: "T-1", pos: [220, 200], payload: { raised: true } }),
    e(28.4, "LS-1", "load.changed", { truck: "T-1", pos: [220, 200], payload: { loaded: false } }),
  ];
  const inc = incident(evaluate(ev, ctx, 29), "T-1", ev);
  assert.deepEqual(inc.witnesses.map((w) => w.device), ["LT-1", "BU-1", "LS-1"]);
  assert.equal(inc.tier, "critical");
});

test("trip closes when the body is raised inside the crusher geofence", () => {
  const ev = [opened, e(20, "BU-1", "bodyup.changed", { truck: "T-1", trip: opened.trip, pos: [500, 0], payload: { raised: true } })];
  assert.ok(!rules(ev, 100).includes("trip_not_closed"));
});
