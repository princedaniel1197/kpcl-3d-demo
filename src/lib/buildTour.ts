/**
 * "How we build it": a walk through the plan's hardware, pit to plant, in 14 stops.
 * This file owns the stops, their timings, the device catalogue (what each thing does, how
 * many, which phase, planning cost from the updated Phase 1 of 9 Dec 2026), the camera and where
 * the vehicles are. Everything is a pure function of the tour clock, so seeking, replay and
 * frame-stepped capture always land in the same place.
 *
 * Costs are planning costs in rupees, without GST. Readings on screen are sample data.
 */
import * as A from "./anchors";
import type { Cam } from "./chapters";
import { IMWB_D, LANE, LANE_V, LOAD_D, PIT, PIT_FORK_D, RAKE, ROAD, ROAD_D0, SIDING_WB_D, THIEF, WAGON_L, YARD, YARD_AZ, ZONE_R, clamp, groundH, laneD, lerp, ramp, roadKmAt, smooth, yardPt, type V2 } from "./geo";
import { HIDDEN, kf, moving, on, type Pose } from "./sim";
import { BUILD, BUILD_STARTS, DUR, clock, store } from "./story";
import { OFF_DUR, OT, offCam, offTruck } from "./offroute";
import { everythingHook } from "./control";
import { focusL } from "./focus";

export type Phase = 1 | 2 | 3;
export type Tone = "plain" | "sys" | "bad" | "ok" | "warn" | "quiet";
export type Device = { name: string; what: string; qty: string; phase: Phase; cost: string; note?: string };

// ---------- the catalogue (one entry per purchase line; a line used at several stops keeps one entry) ----------
export const DEVICES = {
  // Phase 2, on each pit vehicle (KPCL pays for every device, including those on the trucks)
  tag2: { name: "Windscreen tag", what: "A radio sticker that names the vehicle. It breaks if peeled off, so it cannot move to another truck.", qty: "100 tags", phase: 2, cost: "₹0.1–0.3 lakh", note: "40 tippers and 60 waste dumpers assumed" },
  gps: { name: "Wired LoRa GPS tracker", what: "KPCL's own tracker, wired to the truck's power. It reports where the truck is over KPCL's own radio network, with no SIM. An alert if its power is cut.", qty: "About 100: pit tippers and waste dumpers", phase: 2, cost: "In the Phase 2 budget", note: "Owned by KPCL" },
  body: { name: "Body-up sensor", what: "Tilt and hydraulic-pressure sensor, plugged into the tracker. Records when and where the tipper raises its body to unload.", qty: "About 40 pit tippers", phase: 2, cost: "In the Phase 2 budget", note: "Owned by KPCL" },
  zones: { name: "Geofences", what: "Lines drawn on the map. Leaving the loading zone opens a trip. The corridor checks the route. The dump zone records waste unloading.", qty: "Set in the software", phase: 2, cost: "No hardware" },
  survey: { name: "Drone survey", what: "A mapping drone measures how much was dug and stocked. That volume is checked against the tonnes weighed at the crusher.", qty: "Monthly", phase: 2, cost: "₹6–18 lakh" },
  // Phase 2, exits and crossings
  trench: { name: "Earth trench", what: "Cuts a minor track for good. Which tracks are cut follows the first drone survey.", qty: "As surveyed", phase: 2, cost: "Not yet costed" },
  reader2: { name: "Tag reader", what: "Reads the windscreen tag from up to about 15 m as the vehicle passes.", qty: "8 readers", phase: 2, cost: "₹4–8 lakh", note: "Crusher gate, hopper, exits, crossings" },
  cam2: { name: "Evidence camera", what: "Records every passage. Flags a vehicle that passes with no tag read.", qty: "8 cameras", phase: 2, cost: "₹0.8–2.4 lakh" },
  barrier2: { name: "Boom barrier", what: "Stays shut for a tipper whose trip is still open.", qty: "4 barriers", phase: 2, cost: "₹1.6–3.4 lakh" },
  solar: { name: "Solar panel and battery", what: "Powers a pole where there is no mains supply.", qty: "8 kits", phase: 2, cost: "₹5.2–16 lakh" },
  gateway2: { name: "LoRaWAN gateway", what: "Extra gateways on the pit side, so pit tippers stay in radio reach.", qty: "As surveyed", phase: 2, cost: "In the Phase 2 budget" },
  // Phase 3, hotspots
  fibre: { name: "Buried fibre", what: "An ordinary fibre-optic cable. A box at one end senses the shaking of a heavy vehicle or of digging, and how far along the cable it is.", qty: "2 km pilot, then a 10 km ring", phase: 3, cost: "In the Phase 3 budget" },
  radar: { name: "Ground radar", what: "Spots vehicles and people moving up to about 1 to 1.5 km away, in dust or darkness.", qty: "2 masts budgeted · start with one", phase: 3, cost: "In the Phase 3 budget" },
  ptz: { name: "Day and heat camera", what: "A steerable camera with a normal lens and a heat-sensing lens. The radar points it.", qty: "One per mast", phase: 3, cost: "In the Phase 3 budget" },
  tdrone: { name: "Tethered drone", what: "Powered through its cable, so it can hover for hours with a heat camera.", qty: "1 system", phase: 3, cost: "In the Phase 3 budget" },
  lora3: { name: "More hidden backup trackers", what: "More hidden trackers, on pit tippers too, moved between trucks.", qty: "As needed", phase: 3, cost: "In the Phase 3 budget" },
  // Phase 1, road trucks (crusher to Majri)
  lora: { name: "Hidden backup tracker", what: "A second, battery-powered LoRa tracker hidden on some trucks and moved around. A jammer blinds GPS, not this radio: if it keeps checking in with no location, that is the jammer's signature.", qty: "About 15, rotated across trucks", phase: 1, cost: "About ₹1 lakh" },
  gateway: { name: "LoRaWAN gateway", what: "A receiver on a pole with solar power. It collects the trucks' trackers over KPCL's own radio network: no SIMs or data plans.", qty: "4–5 gateways", phase: 1, cost: "₹4–12 lakh" },
  // Phase 2, crusher
  scales2: { name: "Two truck scales", what: "One weighs the tipper full, the other weighs it empty. No operator. Two are needed for about 1,500 weighings a day.", qty: "2 scales, 100 t", phase: 2, cost: "₹40–70 lakh" },
  beltw: { name: "Belt weigher", what: "Load sensors under the belt total the tonnes passing. It is a second check on the truck scales.", qty: "1 weigher", phase: 2, cost: "₹5–10 lakh" },
  sampler: { name: "Automatic sampler", what: "A cutter sweeps across the belt and takes coal for a quality test (IS 436 / ISO 13909). It is the only check that catches shale. An independent agency handles and tests the samples.", qty: "1 system", phase: 1, cost: "₹10–20 lakh", note: "With the sealing kit" },
  sealkit: { name: "Sample sealing kit", what: "QR-coded tamper-evident bags, a sealer and a camera over the bench. Each bag is tied to its shift and crusher lot.", qty: "1 kit", phase: 1, cost: "In the sampler line" },
  dlc2: { name: "Digital load cells", what: "Encrypted digital load cells, wheel-position sensors and a tamper log on both crusher scales. Readings go straight to the server.", qty: "2 scales", phase: 2, cost: "₹10–26 lakh" },
  // Phase 1, crusher to rail and plant
  kit1: { name: "Unmanned dispatch weighbridge", what: "The existing scale made unmanned: 2 tag readers, 2 evidence cameras, 2 barriers and software run it with no operator.", qty: "1 kit, 150 tags", phase: 1, cost: "₹4–10 lakh" },
  tag1: { name: "Road-truck tag", what: "The same radio sticker, on every road truck. Read at both ends of the road.", qty: "150 tags for 75 trucks", phase: 1, cost: "In the dispatch kit" },
  reader1: { name: "Tag reader", what: "Records each truck in and out.", qty: "2 at dispatch, 1 at Majri", phase: 1, cost: "In the dispatch kit and the Majri line" },
  cam1: { name: "Evidence camera", what: "Records every truck at the gate and on the scale. Does not read number plates.", qty: "2 at dispatch, 1 at Majri", phase: 1, cost: "In the dispatch kit and the Majri line" },
  barrier1: { name: "Boom barrier", what: "Lifts only when tag and weight are on record.", qty: "2 at dispatch, 1 at Majri", phase: 1, cost: "In the dispatch kit and the Majri line" },
  pass: { name: "Transit pass", what: "One pass per trip, issued against the weight. A second pass for the same trip is refused.", qty: "One per trip", phase: 1, cost: "In the software" },
  software: { name: "Software", what: "Trip and rake records, daily reconciliation, rules and tiered alerts, two-person alert closing, evidence packs, debit notes, the LoRa network server and links to ILMS, VTMS and FOIS.", qty: "1 system", phase: 1, cost: "₹40–55 lakh" },
  control: { name: "Control room", what: "A lean control room in an existing KPCL room at Baranj: workstations, screens and a server. The full build-out comes in Phase 2.", qty: "1 room", phase: 1, cost: "₹15–22 lakh" },
  edge: { name: "Edge box", what: "A small computer at each site. It records offline and signs every reading before sending it on.", qty: "5: crusher, Majri, BTPS, RTPS, spare", phase: 1, cost: "₹10–12 lakh" },
  gps1: { name: "Wired LoRa GPS tracker", what: "KPCL's own tracker on every road truck, installed and sealed. Checked against the route corridor and a time limit. No SIM: it talks to KPCL's gateways.", qty: "75 road trucks", phase: 1, cost: "₹4.5–9 lakh", note: "Owned by KPCL" },
  body1: { name: "Body-up sensor", what: "Tilt and hydraulic-pressure sensor plugged into the tracker. An unload anywhere except inside the Majri yard is an alert.", qty: "75 road trucks", phase: 1, cost: "₹7.5–19 lakh", note: "Owned by KPCL" },
  vts: { name: "State vehicle tracking", what: "The state's own tracking feed (VTMS) for these trucks, read as a second check on KPCL's trackers.", qty: "One data feed", phase: 1, cost: "No new equipment" },
  scales1: { name: "Majri truck scale", what: "A new 100 t pitless scale, unmanned, with a tag reader, an evidence camera and a barrier. Weighs every truck on arrival.", qty: "1 new scale (a second in Phase 2)", phase: 1, cost: "₹22–38 lakh", note: "Less if the siding's scales can be repaired" },
  dlc1: { name: "Digital load cells", what: "Encrypted digital load cells, wheel-position sensors and a tamper log on each Majri scale. Readings go straight to the server.", qty: "2 scales", phase: 2, cost: "₹10–26 lakh" },
  fence: { name: "Stockyard fence", what: "Chain-link fence, 1.8 m, so the siding gate is the only way in or out.", qty: "About 2 km (assumed)", phase: 2, cost: "₹16–30 lakh" },
  bays: { name: "Concrete bay walls", what: "Split the yard into numbered bays, one per day or crusher lot. Each rake records the bay it was loaded from.", qty: "About 9 walls of 40 m", phase: 2, cost: "₹30–45 lakh" },
  windnet: { name: "Wind nets", what: "Cut coal dust blown off the stockpiles, so dust loss is not mistaken for theft.", qty: "About 1 km (assumed)", phase: 2, cost: "₹10–30 lakh" },
  cctv: { name: "Outdoor cameras", what: "Watch the stockyard and the loading line. A drone surveys the yard stock once a month.", qty: "16 cameras", phase: 1, cost: "₹5–11 lakh", note: "With the monthly yard survey" },
  imwb: { name: "In-motion rail scale", what: "Scales built into the track weigh each wagon as the train rolls over. Railway-approved (RDSO).", qty: "1 scale", phase: 2, cost: "₹30–60 lakh" },
  wagoncam: { name: "Wagon number reader", what: "A camera reads the number painted on each wagon.", qty: "2: one per plant", phase: 1, cost: "₹8–16 lakh", note: "With the wagon cameras and loggers" },
  emptycam: { name: "Wagon camera", what: "Photographs each wagon after tipping, matched to its number, as proof it left empty. A tolerance allows for wet coal that sticks.", qty: "4: two per plant", phase: 1, cost: "In the plant line" },
  tiplog: { name: "Tippler logger", what: "Logs each wagon's number, time and rotation angle. A part-turn, or a wagon on the railway receipt that never reached the tippler, is flagged.", qty: "2: one per plant", phase: 1, cost: "In the plant line" },
  tippler: { name: "Tippler weighing", what: "A scale in the tippler, the machine that turns a wagon over to empty it. Weighs each wagon full and empty, at RTPS and at BTPS.", qty: "2, one per plant", phase: 2, cost: "₹20–70 lakh", note: "Only if the plants do not weigh wagons today" },
} satisfies Record<string, Device>;
export type DeviceId = keyof typeof DEVICES;

/** One-time cost by phase, including software, and the totals (updated Phase 1 of 9 Dec 2026; see docs/PHASE1.md). */
export const PHASE_COST: Record<Phase, string> = { 1: "₹1.35–2.0 cr", 2: "₹2.9–6.0 cr", 3: "₹1.6–4.6 cr" };
/** Phase 1's running cost, from the 9 Dec PDF (₹70–135 lakh a year). */
export const COST_ONE_TIME = "₹5.85–12.6 cr", COST_RUNNING = "₹0.7–1.35 cr a year";

// ---------- stops ----------
export const SEGMENTS = ["Pit", "Haul", "Crusher", "Road", "Majri", "Rake", "Plants", "Control"] as const;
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
  { slug: "pit", seg: 0, place: "Loading face", title: "Open a trip at the loading face.", line: "Every tipper carries a tag, a GPS tracker and a body sensor. Leaving the loading zone opens the trip.", dur: 11,
    rows: [{ dev: "tag2", at: TB.pit.tag }, { dev: "gps", at: TB.pit.gps }, { dev: "body", at: TB.pit.body }, { dev: "zones", at: TB.pit.open }] },
  { slug: "survey", seg: 0, place: "Over the pit", title: "Measure what changed this month.", line: "Once a month a mapping drone photographs the pit. The volume dug since last month is turned into tonnes and checked against the tonnes weighed at the crusher.", dur: 18,
    rows: [{ dev: "survey", at: 3 }] },
  { slug: "haul", seg: 1, place: "Haul road", title: "Give coal and waste separate destinations.", line: "Coal stays in the corridor to the crusher. Waste rock ends at a dump. Each unload is recorded with its place.", dur: 9,
    rows: [{ dev: "zones", at: 1 }, { dev: "gps", at: TB.haul.fork }, { dev: "body", at: TB.haul.tip + 0.6 }] },
  { slug: "crossings", seg: 1, place: "Exits and crossings", title: "Close a side track and check a crossing.", line: "Minor tracks are trenched. Kept exits get a reader, a camera and a barrier. Village roads stay open, and watched.", dur: 12,
    rows: [{ dev: "trench", at: 1.5 }, { dev: "reader2", at: TB.crossings.tag }, { dev: "cam2", at: TB.crossings.cam }, { dev: "barrier2", at: TB.crossings.up + 0.4 }, { dev: "solar", at: TB.crossings.noTag }] },
  { slug: "fibre", seg: 1, place: "Lease edge", title: "Locate a vibration along buried fibre.", line: "A cable under the edge of the coal zone feels a heavy vehicle cross it, and tells where.", dur: 10,
    rows: [{ dev: "fibre", at: TB.fibre.found }] },
  { slug: "mast", seg: 1, place: "Hotspot mast", title: "See what moved after dark.", line: "Radar spots movement and points the camera at it. A drone on a cable shows what it is. Start with one mast.", dur: 12,
    rows: [{ dev: "radar", at: TB.mast.detect }, { dev: "ptz", at: TB.mast.lock + 0.4 }, { dev: "tdrone", at: TB.mast.drone + 0.6 }] },
  { slug: "backup", seg: 1, place: "On the tipper", title: "Keep a second position record.", line: "A hidden LoRa tracker backs up the GPS. A jammer blinds GPS, not the radio. If both trackers go silent, they were pulled: that is its own alert.", dur: 9,
    rows: [{ dev: "lora", at: 1.2 }, { dev: "gateway", at: 3 }] },
  { slug: "crusher-intake", seg: 2, place: "Crusher intake", title: "Weigh the pit load in and out.", line: "Full on one scale, empty on the other. The difference is the coal received.", dur: 16,
    rows: [{ dev: "reader2", at: TB.intake.tag + 0.4 }, { dev: "scales2", at: TB.intake.full - 0.3 }, { dev: "dlc2", at: TB.intake.full + 0.5 }, { dev: "body", at: TB.intake.bodyUp + 0.6 }] },
  { slug: "belt", seg: 2, place: "Product belt", title: "Check the tonnes and take a sample.", line: "The belt weighs the crushed coal again. A cutter takes a sample for a quality test.", dur: 11,
    rows: [{ dev: "beltw", at: 2.6 }, { dev: "sampler", at: TB.belt.cut1 + 0.6 }, { dev: "sealkit", at: TB.belt.sealed }] },
  { slug: "dispatch", seg: 2, place: "Crusher dispatch", title: "Release one road load on one pass.", line: "Tag and weight make one transit pass. A second pass for the same trip is refused.", dur: 14,
    rows: [{ dev: "tag1", at: TB.dispatch.tag }, { dev: "cam1", at: TB.dispatch.cam }, { dev: "kit1", at: TB.dispatch.weighed }, { dev: "pass", at: TB.dispatch.pass + 0.2 }, { dev: "barrier1", at: TB.dispatch.up + 0.6 }, { dev: "control", at: TB.dispatch.control + 1.2 }] },
  { slug: "road", seg: 3, place: "Road to Majri", title: "Check the trip on the road to Majri.", line: "KPCL's own LoRa tracker is checked against the mapped route and a time limit, with the state's feed as a second check. An unload outside the Majri yard is an alert.", dur: 9,
    rows: [{ dev: "gps1", at: 1.5 }, { dev: "gateway", at: 3.5 }, { dev: "body1", at: 5.5 }, { dev: "vts", at: 7 }] },
  { slug: "majri", seg: 4, place: "Majri gate and stockyard", title: "Receive the truck and balance the stockyard.", line: "Each truck is weighed again on arrival. The fenced yard is split into numbered bays, and coal in minus coal out gives the stock every day.", dur: 16,
    rows: [{ dev: "reader1", at: TB.majri.tag }, { dev: "scales1", at: TB.majri.weighed - 0.2 }, { dev: "dlc1", at: TB.majri.weighed + 0.3 }, { dev: "barrier1", at: TB.majri.up + 0.5 }, { dev: "cctv", at: TB.majri.yard + 1.0 }, { dev: "bays", at: TB.majri.bays }, { dev: "fence", at: TB.majri.fence }, { dev: "windnet", at: TB.majri.nets }] },
  { slug: "rake", seg: 5, place: "Rake loading line", title: "Weigh the same wagon empty and full.", line: "Each wagon rolls over the rail scale twice. A camera reads its number.", dur: 12,
    rows: [{ dev: "wagoncam", at: TB.rake.read }, { dev: "imwb", at: TB.rake.full }] },
  { slug: "everything", seg: 7, place: "Everything working together", title: "Everything working together.", line: "The off-route catch again, with the control room beside it. Each device's reading travels through its network and edge box into the rules engine, and out to the screen and the phone.", dur: OFF_DUR[1],
    rows: [{ dev: "gps", at: OT.off }, { dev: "radar", at: OT.radar }, { dev: "ptz", at: OT.ptz + 0.5 }, { dev: "tdrone", at: OT.droneLock }, { dev: "lora3", at: OT.jam + 0.6 }, { dev: "fibre", at: OT.das }, { dev: "body", at: OT.bodyUp }, { dev: "edge", at: OT.overdue }, { dev: "software", at: OT.sealed }] },
  { slug: "plants", seg: 6, place: "At the power plant", title: "Match each wagon at its destination.", line: "At both plants, RTPS and BTPS, each wagon is weighed full and empty at the tippler and matched to its Majri weight. Its turn is logged, and a camera checks it left empty.", dur: 15,
    rows: [{ dev: "wagoncam", at: TB.plants.read }, { dev: "tippler", at: TB.plants.full }, { dev: "tiplog", at: TB.plants.turn1 }, { dev: "emptycam", at: TB.plants.back1 + 0.3 }] },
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
/** Tour time at which the plants stop starts (the regional map takes over there). */
export const PLANTS_T0 = BUILD_STARTS[BUILD_STARTS.length - 2];
export const stopOf = (slug: string) => Math.max(0, STOPS.findIndex((s) => s.slug === slug));
export const firstStopOf = (seg: number) => STOPS.findIndex((s) => s.seg === seg);
export const phasesOf = (s: Stop): Phase[] => [...new Set(s.rows.map((r) => DEVICES[r.dev].phase as Phase))].sort();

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
  return (f.stop.slug === "crossings" && f.l > TB.crossings.night) || f.stop.slug === "fibre" || f.stop.slug === "mast" || f.stop.slug === "everything";
}
/** Which card row is "live": the last one whose beat has been reached (-1 before the first). */
export const activeRow = (s: Stop, l: number) => { let k = -1; s.rows.forEach((r, i) => { if (l >= r.at - 0.5) k = i; }); return k; };

// ---------- vehicles ----------
export const WASTE_ID = 3, STRANGER_ID = 4;
const HERO = 0, HERO_ROAD = 1, GATE_TRUCK = 2;
const PIT_OUT = ZONE_R + 84;
const pitD = (l: number) => LOAD_D + (PIT_OUT - LOAD_D) * smooth((l - TB.pit.leave) / 4.2);
TB.pit.open = (() => { for (let l = TB.pit.leave; l < 11; l += 0.02) if (pitD(l) >= ZONE_R) return l; return 9.4; })();
STOPS[0].rows[3].at = TB.pit.open;
// the coal tipper runs a little ahead of the waste dumper, so the two part at the fork
const haulD = (l: number) => PIT_FORK_D - 170 + 62 * l;
const wasteD = (l: number) => kf([[0, 40], [TB.haul.stop, A.WASTE.total]], l);
const gateD = (l: number) => kf([[3.0, A.GATE_D - 118], [5.2, A.GATE_D - 30], [TB.crossings.up + 0.5, A.GATE_D - 30], [8.8, A.GATE_D + 150]], l);
const strangerD = (l: number) => lerp(A.CROSSING_D - 210, A.CROSSING_D + 150, clamp((l - TB.crossings.cross) / 3.6));
const fibreD = (l: number) => lerp(0, A.FIBRE.cross.total, clamp((l - 0.4) / 7.4));
TB.fibre.hit = 0.4 + (7.4 * A.FIBRE.crossD) / A.FIBRE.cross.total;
TB.fibre.pulse0 = TB.fibre.hit + 0.3; TB.fibre.pulse1 = TB.fibre.hit + 1.7; TB.fibre.found = TB.fibre.hit + 1.9;
STOPS[4].rows[0].at = TB.fibre.found;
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
STOPS[12].rows[0].at = TB.rake.read; STOPS[12].rows[1].at = TB.rake.full;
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
    case "pit": return l >= T.pit.open ? ["ok", "Left the loading zone · trip T-2041 opened"] : l >= T.pit.leave ? ["sys", "Loaded · leaving the loading zone"] : ["plain", "Loading at the face"];
    case "survey": return l >= T.survey.done ? ["ok", "Survey tonnes match crusher tonnes · within 2%"] : l >= T.survey.fill0 ? ["sys", "Comparing with last month's surface"] : l >= T.survey.build ? ["sys", "Photos stitched into a 3D surface"] : ["plain", "Drone flying the pit, pass by pass"];
    case "haul": return l >= T.haul.tipped ? ["ok", "Waste unloaded inside the dump zone · recorded"] : l >= T.haul.fork ? ["sys", "Coal to the crusher · waste to the dump"] : ["plain", "Both inside the haul corridor"];
    case "crossings": return l >= T.crossings.alert ? ["bad", "Untagged heavy vehicle at night · alert"] : l >= T.crossings.cross ? ["plain", "Village crossing · road stays open"] : l >= T.crossings.clear ? ["ok", "Tag read · no open trip · barrier lifts"] : l >= T.crossings.gate ? ["sys", "Kept exit · checking the truck"] : ["plain", "Side track closed by a trench"];
    case "fibre": return l >= T.fibre.found ? ["bad", `Heavy vehicle · ${A.FIBRE.km.toFixed(2)} km along the cable`] : l >= T.fibre.hit ? ["warn", "Vibration felt · locating"] : ["plain", "Cable listening, day and night"];
    case "mast": return l >= T.mast.drone ? ["sys", "Drone holds the view while a team goes out"] : l >= T.mast.lock ? ["bad", "Camera on target · vehicle, off the road"] : l >= T.mast.detect ? ["warn", "Radar: movement in a no-go zone"] : ["plain", "Radar sweeping"];
    case "backup": return l >= T.backup.dark ? ["bad", "Both trackers silent · pulled or destroyed · critical"] : ["ok", "GPS and backup tracker agree"];
    case "crusher-intake": return l >= T.intake.closed ? ["ok", "Trip closed · 18.7 t received"] : l >= T.intake.empty ? ["sys", "Weighed empty · 12.5 t"] : l >= T.intake.bodyUp ? ["sys", "Body raised at the hopper"] : l >= T.intake.full ? ["sys", "Weighed full · 31.2 t"] : l >= T.intake.tag ? ["sys", "Tag read at the gate"] : ["plain", "Tipper arrives from the pit"];
    case "belt": return l >= T.belt.done ? ["ok", "Shift tonnes to compare · sample sent for testing"] : l >= T.belt.sealed ? ["ok", "Sample bagged and sealed on camera · QR S-0412"] : l >= T.belt.cut1 ? ["sys", "Cutter takes a sample off the belt"] : ["sys", "Belt weigher totalling the shift"];
    case "dispatch": return l >= T.dispatch.control ? ["sys", "Records join in the control room"] : l >= T.dispatch.refused ? ["warn", "Second pass for this trip · refused"] : l >= T.dispatch.pass ? ["ok", "Pass issued · 28.7 t of coal"] : l >= T.dispatch.weighed ? ["sys", "Weight settled · 41.2 t gross"] : l >= T.dispatch.tag ? ["sys", "Tag read · camera recording"] : ["plain", "Sheeted road truck drives onto the scale"];
    case "road": return ["ok", `LoRa fix on route · ${roadKmAt(roadTourD(l)).toFixed(1)} of 6.2 km · due by 09:45`];
    case "majri": return l >= T.majri.balance ? ["ok", "Opening stock + receipts − wagon loads = closing stock"] : l >= T.majri.nets ? ["sys", "Wind nets keep dust loss from looking like theft"] : l >= T.majri.fence ? ["sys", "Fenced yard · the siding gate is the only way in"] : l >= T.majri.bays ? ["sys", "Numbered bays · bay 4 is loaded to rake R-118"] : l >= T.majri.yard ? ["sys", "Stockyard on camera"] : l >= T.majri.diff ? ["ok", "28.7 t sent − 28.7 t received = 0.0 t"] : l >= T.majri.weighed ? ["sys", "Weighed on arrival · 28.7 t of coal"] : ["plain", "Truck arrives at the gate"];
    case "everything": return l >= OT.sealed ? ["ok", "Evidence sealed · debit note drafted"] : l >= OT.autoAck ? ["sys", "Quick-response team acknowledged · on its way"] : l >= OT.bodyUp ? ["bad", "Body raised in a field · unloaded outside every dump zone"] : l >= OT.das ? ["bad", "Fibre: heavy vehicle over the coal-zone edge"] : l >= OT.jam ? ["bad", "GPS lost · hidden tracker alive with no fix · jammer"] : l >= OT.still ? ["bad", "Critical · off route, confirmed by radar and heat camera"] : l >= OT.off ? ["warn", "Outside the corridor geofence"] : ["sys", "Loaded, on the haul road"];
    case "rake": return l >= T.rake.total ? ["ok", "Rake total checked against the railway receipt"] : l >= T.rake.net ? ["ok", `${WAGON_NO}: 91.5 − 22.0 = 69.5 t loaded`] : l >= T.rake.full ? ["sys", `${WAGON_NO} full · 91.5 t`] : l >= T.rake.load0 ? ["plain", "Loading from bay 4 at the siding"] : l >= T.rake.empty ? ["sys", `${WAGON_NO} empty · 22.0 t`] : ["plain", "Empty rake backs in over the scale"];
    default: return l >= T.plants.match ? ["ok", `${WAGON_NO}: 69.5 t at Majri · 69.5 t at RTPS · matched`] : l >= T.plants.empty ? ["sys", `${WAGON_NO} empty · 22.0 t · photo shows it empty`] : l >= T.plants.turn1 ? ["sys", "Rotation logged · 162° · full turn"] : l >= T.plants.turn0 ? ["sys", "Tippler turns the wagon over"] : l >= T.plants.full ? ["sys", `${WAGON_NO} full · 91.5 t`] : l >= T.plants.zoom ? ["plain", "RTPS tippler shown · BTPS works the same way"] : ["plain", "Wagons are tippled at both plants"];
  }
}

everythingHook.l = () => stopL("everything");
focusL.l = () => (stopL("everything") >= 0 ? stopL("everything") : clock.t);
