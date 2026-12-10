# Brief: add the integrated control-room software to the KPCL 3D demo

Read this whole file first, then look through the existing codebase before changing anything.

## 0. What this is

This repo is the web 3D demo of the KPCL Baranj coal custody system (deployed at `kpcl-3d-demo.vercel.app`). It has chapters, a tour, scenarios and a phases screen.

Add a **control-room software demo** beside the 3D model. It must show how every piece of hardware works together: trucks, LoRa trackers, body-up sensors, RFID, weighbridges, cameras, radar, the thermal PTZ, the buried fibre, the tethered drone, the gateways, the edge boxes and the control room.

The centrepiece is a **tour scenario in which a truck goes off route.** It runs with three things side by side:
- the 3D model on the left
- the control-room software on the right
- a phone notification that pops up

The software must explain **which devices caught the truck, in what order, and how their readings confirmed each other.**

The reference material is at the end of this message: **Appendix A** (the updated Phase 1: phases, hardware and costs; the source of truth) and **Appendix B** (the 3D showcase plan: stations, solo showcases and tour order). Save both appendices into `docs/` as `PHASE1.md` and `SHOWCASE_PLAN.md`, and save this whole brief as `SOFTWARE_DEMO_BRIEF.md` in the repo root.

Do not break existing chapters or scenarios. Keep the current visual quality.

## 0b. This repo: build on what is already here

This is Vedanth Bora's `kpcl-3d-demo`:
- **Stack:** Next.js 16 (static export), React 19, three.js, @react-three/fiber 9, drei 10, @react-three/postprocessing, GSAP, Motion and Tailwind CSS 4.
- **No backend, no API keys, no tracking.** Keep it that way.

**Read first:** `README.md`, then `STORYBOARD.md` (its visual direction, interaction and honesty rules apply to everything you add), then:
- `src/lib/story.ts`: the playback store (chapter, mode, play state, selection). The new view mode, the scenario clock and the phone state go **in this store**, not in a second store.
- `src/lib/chapters.ts`: the "Follow the coal" chapters.
- `src/lib/buildTour.ts`: the "How we build it" stops, the **device catalogue** and the phase costs (`PHASE_COST`, `COST_ONE_TIME`, `COST_RUNNING`).
- `src/lib/anchors.ts`: device positions. Use the **existing device catalogue and anchors as the device registry**. Extend them with `network` (LoRa / 4G / fibre), `edgeBox` and `phase`; do not create a parallel list.
- `src/lib/scenarios.ts`: the five theft scenarios with "Today" and "With the system". The off-route scenario follows the same structure and the T/S keys.
- `src/lib/sim.ts`: where every truck and vehicle is at any moment. The off-route truck's path comes from here.
- `src/scene/`: terrain, vehicles, devices, particles, camera, lights. The drone, the fibre cutaway pulse, the radar sweep and the PTZ thermal inset live here.
- `src/ui/`: captions, the **chain bar**, cards and labels. **Reuse the chain bar and card components** for the software panel and "How it was caught" so they look native.

**Existing keys you must not break:**
- Space (play/pause)
- Left / Right (chapters)
- 1–9 (jump to a chapter)
- R (replay)
- B (switch talk)
- T / S (theft today/with the system, next scenario)
- P (phases)
- Q (quality)

**New keys:**
- **V** cycles the view: split, full 3D, full software
- **N** dismisses the phone
- Esc also dismisses the phone

Do not use F1 or F3, because browsers take them for help and search.

**URL params:** add `view=split|3d|software` and `scenario=offroute`. For example, `/?c=5&scenario=offroute&view=split` opens the theft chapter on the new scenario in split view.

**Where the scenario goes:** add it as a sixth theft scenario in "Follow the coal", with its "Today" and "With the system" versions:
- **Today:** the truck slips away and nothing records it.
- **With the system:** the full catch, with the software panel and the phone.

Also add one "How we build it" stop called **"Everything working together"**, just before the power plant stop. It replays the off-route catch in split view, with the System map tab open.

**Honesty:** follow `STORYBOARD.md`. Device positions stay labelled "indicative layout", and truck numbers, tags and weights are sample data. Replace any quoted figure that comes from KPCL's confidential railway-receipt or transit-pass data with a labelled illustrative one, because this site is public.

**Costs:** update `PHASE_COST`, `COST_ONE_TIME`, `COST_RUNNING`, the Close card in `src/ui/Panels.tsx` and the device phases to match Appendix A (`docs/PHASE1.md`):
- Phase 1: ₹1.35–2.0 cr one-time, ₹0.74–1.46 cr a year
- Phase 2: ₹2.9–6.0 cr
- Phase 3: ₹1.6–4.6 cr
- KPCL-owned wired LoRa trackers instead of AIS-140
- body-up sensors on road trucks in Phase 1
- the corrected jammer rule

**Tools to use for checks:**
- `scripts/autoplay.cjs`: add the new scenario and confirm both talks still end on Close.
- `scripts/shots.cjs`: take stills of split view for review.
- `scripts/frametime.cjs`: frame pacing.
- `bun scripts/check-paths.ts` after moving any device.

**Git:** this is Ved's repository. Work on a branch (`software-demo`), commit in small steps, and open a pull request for him to review. Never push to `main`.

## 1. Non-negotiables

1. **Everything is client-side and works offline once loaded (the site is a static export).** No backend is needed for the demo. One in-browser event bus drives both the 3D model and the software, so they can never drift out of sync.
2. **Alerts come from a rules engine, not hard-coded text.**
   - A scenario emits sensor events: device id, type, time, position, payload.
   - A small TypeScript rules engine evaluates those events and raises the alerts.
   - The "how it was caught" chain is built from the events that satisfied the rule.
3. **Illustrative data only.**
   - No real railway receipt, transit-pass or truck figures.
   - Every software screen shows a permanent banner: "Simulated feed for demonstration; trucks, times and weights are illustrative."
   - Data points carry a provenance chip (SYNTHETIC).
4. **Hardware matches the updated Phase 1 PDF:**
   - KPCL-owned wired LoRa GPS trackers on all trucks. There is no AIS-140; the state VTMS feed is a second check.
   - Body-up sensors on road trucks and pit tippers.
   - Hidden backup LoRa trackers.
   - The jammer behaviour: GPS lost while the LoRa radio keeps checking in with "no location fix". "Both dark" is a separate alert.
5. **Match the existing demo's style exactly.** The new software panel, phone and system map must look like they were always part of this demo.
   - **Before writing any UI, study the repo's styling:** colours, fonts, spacing, panel and card styles, buttons, icons, labels, chips, the way chapters and scenario text are presented, and animation timing and easing. Look in its CSS, Tailwind config, theme or tokens files, and its shared components.
   - **Write down what you find** in `docs/STYLE_NOTES.md`: the palette, type scale, components to reuse, and motion. Pull any hard-coded values into one shared theme file if they aren't already.
   - **Reuse the existing components and tokens** for every new screen. Build a new component only when nothing suitable exists, and style it from the same tokens.
   - **Keep the same voice:** short plain sentences, and the same "today" against "with the system" framing the chapters use.
   - **Colour meaning:** red only for critical alerts and amber for warnings, using the demo's own red and amber if it has them.
   - **Document views** (evidence pack, debit note) should be clean, printable and light-background, in the demo's fonts.
   - Only where the demo has no style for something, fall back to the Orianode system: gold accent `#C9A84C`, ivory `#F5F1E8`, Cormorant Garamond for display, DM Sans for UI, IBM Plex Mono for IDs and numbers.
6. **Phase tags.** Every device carries its phase (1/2/3). The software and the 3D model respect the existing phase filter.

## 2. Layout: one screen, three parts

- **Split view (default during software scenes):**
  - 3D model on the left, about 62% of the width.
  - Control-room software on the right, about 38%.
  - The **phone overlay** floats at the bottom-right corner of the 3D area.
- **Hotkeys and buttons:**
  - V cycles split view, full 3D and full software (full software is for reading the evidence pack and debit note large)
  - N or Esc: dismiss the phone
  - A small segmented control in the header does the same.
- **The phone:**
  - It is a phone frame, hidden by default.
  - On a critical or warning alert it **slides in**, showing a lock-screen push notification and playing a short sound (unmuted only after the first user click, as browsers require).
  - After about 2 seconds it opens the **quick-response app view**: an alert summary, the camera or drone snapshot, the distance to the location, a "Navigate" button and an "Acknowledge" button.
  - Acknowledging on the phone updates the control room immediately.
  - It slides away 8 seconds after acknowledgement, or on Esc.
- **Projector-friendly:**
  - Readable at 1080p: body text 15 px or larger, alert titles 20 px or larger.
  - Holds 60 fps.
- **Small screens:** stack the panels vertically, with the phone as a bottom sheet.

## 3. Software screens (right panel)

Tabs across the top: **Live · Alert · How it was caught · System map · Evidence**.

1. **Live**
   - KPIs: trips open, trips closed today, open alerts by tier, custody coverage %.
   - Mini-map with trucks, geofences, devices and the fibre ring.
   - Trip list with a custody confidence score (0–100) for each trip.
   - Scrolling event log: green, amber or red; device chip, time and plain-English text.
2. **Alert detail**
   - One-sentence summary.
   - Tier badge and the truck.
   - Map trace showing the approved corridor against the actual path.
   - Actions: Acknowledge, Propose close, Approve close. Closing needs a second person: show a "needs second approver (different role)" state.
3. **How it was caught.** This is the key screen.
   - **The catch chain:** a vertical timeline of each device that contributed. For each device:
     - device chip with icon, id and phase
     - time
     - what it saw
     - how it confirmed or escalated the previous step (for example: "Radar R-1 detected a vehicle-size target off the haul road. Matches LoRa position of T-214 within 40 m → confirmed it's our truck.")
   - **The witness matrix:** devices across, the stages they confirmed down the side ("left corridor", "identity", "crossed boundary", "unloaded"), with ticks. It shows that no single device decided; independent witnesses agreed.
   - **Confidence meter:** how sure the system is, and which witness added how much.
   - Clicking any device in the chain flies the 3D camera to it and highlights it.
4. **System map.** A live diagram of how everything connects. It must have these layers, with lines between them:
   - **Field devices:** truck trackers, body-up sensors, RFID readers, weighbridges, cameras, radar, PTZ, fibre, drone.
   - **Networks:** LoRaWAN gateways, 4G, fibre backhaul.
   - **Edge boxes** at each site.
   - **Core:** event store, rules engine, coal ledger, evidence.
   - **Apps:** control room, phone app, vigilance.

   During a scenario, **animate pulses** travelling from each firing device, through its network and edge box, into the rules engine, and out to the control room and the phone. A device that goes silent turns grey with a dashed outline. Clicking a node focuses it in the 3D model.
5. **Evidence**
   - The evidence pack: event timeline, map trace, device snapshots (rendered from the 3D camera at that device), weights, and a SHA-256 hash for each item. Compute these in the browser.
   - A draft **debit note** at landed cost (configurable rate, default ₹4,000 a tonne), addressed to the haulier with "copy to KPCL Vigilance".
   - Both are styled as ivory documents and are printable.

## 4. The off-route scenario: "Night diversion, T-214"

Add it as a **tour step** (after the hardware stations, before the control-room finale) and also as a standalone scenario. Starting it switches to split view.

Times are scenario seconds. Each event drives the 3D model (camera, effects) **and** the software (event log, chain, system-map pulses). The 3D camera cuts or flies to each device as it fires.

| t | Event (emitted) | 3D model shows | Software shows |
|---|---|---|---|
| 0 | `trip.opened` T-214 leaves Pit 1 zone, loaded | Truck exits the pit geofence at night | Trip opens; ribbon stage 1 green |
| 4 | `lora.position` on the corridor | Truck on the haul road; LoRa rings from the gateway | Log: on corridor |
| 9 | `lora.position` **outside the corridor geofence** | Truck turns onto a dirt track; the geofence line flashes | **Warning:** off corridor (geofence). Phone does not pop yet |
| 11 | `radar.track` off-road vehicle, R-1 | Radar mast sweep finds the truck | Chain: radar track matches the LoRa position → it's T-214 |
| 12 | `ptz.slew` + `ptz.snapshot` thermal | PTZ swings; a thermal inset shows the truck's heat signature | Snapshot added to the evidence |
| 14 | `alert.escalated` to critical | — | **Critical alert.** The phone slides in: "CRITICAL · T-214 off route near Pit 1 · Radar R-1 + PTZ-1" |
| 15 | `drone.dispatched` tethered drone D-1 | Drone lifts, cable trailing, flies to overhead; thermal view follows | Chain: drone tracking. The phone app shows the drone feed thumbnail |
| 19 | `gps.lost` (main GPS) + `lora.heartbeat` no fix (hidden tracker) | GPS icon on the truck goes grey; the hidden tracker pings | Chain: "GPS lost, but hidden LoRa tracker still alive with no fix → jammer suspected" |
| 22 | `das.alarm` fibre segment 14 | Ground cutaway: a vibration pulse runs along the cable and pins the crossing point | Chain: crossed the coal-zone boundary at segment 14, not a masked village crossing |
| 27 | `bodyup.changed` raised outside any dump zone | Truck body tilts; coal dumps in a field | Chain: unloaded outside the hopper and yard zones |
| 30 | `trip.not_closed` (no hopper RFID, no crusher weighbridge) | Crusher gate stays quiet | Trip ribbon red at "At crusher" |
| 32 | `qrt.acknowledged` (when the presenter taps Acknowledge on the phone, or auto after 6 s) | — | Alert: acknowledged by the quick-response team; ETA shown |
| 35 | `evidence.sealed` | — | Evidence pack complete (hashes); debit note drafted. "How it was caught" tab auto-opens |

**The ending summary card** (generated from the chain, not typed):
> "T-214 was caught by 6 independent witnesses: LoRa geofence → radar R-1 → thermal PTZ-1 → tethered drone D-1 → fibre segment 14 → body-up sensor. Jammer attempt detected via hidden LoRa tracker. Estimated loss 26.4 t (illustrative). Evidence sealed; debit note drafted."

**Buttons:** Play, pause, step, restart, and "Show me again from device…", which replays from any chain step. A slow-motion toggle helps when explaining.

## 5. Make it general (so other scenarios plug in)

- Write a `scenario` format: a list of events with times plus 3D camera cues. Convert the existing scenarios to it where it is easy; at least the jammer and duplicate-pass scenarios.
- One rules file (`rules.ts` or JSON) with:
  - **geofence breach**
  - **radar off-road**
  - **radar matched to tracker**
  - **GPS lost + LoRa alive no fix = jammer**
  - **both dark**
  - **DAS breach outside a masked segment**
  - **body-up outside a dump zone**
  - **trip not closed in time**
  - **weight mismatch**
  - **duplicate transit pass**
  - **identity mismatch**
  - **unload outside the Majri yard** (road trucks)
- The catch chain and the witness matrix are always derived from the rule's matched events.
- The device registry holds every device in the hardware list: id, type, phase, position (in the 3D model's coordinates), its network (LoRa, 4G or fibre) and its edge box. The 3D model and the system map both read from it.

## 6. Acceptance

- The off-route scenario plays end to end in split view. The software, the system-map pulses and the 3D camera stay in step within 200 ms. The phone pops up at the critical alert, and acknowledging on it updates the control room.
- "How it was caught" lists all 6 witnesses in order, with what each saw and how it confirmed the previous one. Clicking one flies the 3D camera to that device.
- The system map shows every hardware type connected through its network and edge box. Pulses follow the real path, and a silent device turns grey.
- V, N and Esc work, and every existing key still works. 60 fps at 1080p on a normal laptop.
- No real KPCL figures anywhere; the banner and SYNTHETIC chips are visible.
- The new panels look native to the demo: same fonts, colours, components and motion as the existing chapters (compare side-by-side screenshots).
- Existing chapters, scenarios and the phases screen still work. The phase filter hides Phase 2 and 3 devices in both the 3D model and the software.
- Build passes; deploy a preview on Vercel. Turn on password protection for the production deployment.

## 7. Work order

1. Save this brief and the two appendices as files (see section 0). Read the repo and the appendices. Study the styling and write `docs/STYLE_NOTES.md` (section 1, rule 5). Write a short plan in `PROGRESS.md`.
2. The device registry, event bus, scenario format and rules engine, with unit tests for each rule.
3. The layout: split view, hotkeys, the phone overlay.
4. The software screens: Live, Alert, How it was caught, System map, Evidence.
5. The off-route scenario with 3D camera cues, the drone flight, the fibre cutaway pulse and the thermal inset.
6. Add it to the tour, then convert the jammer and duplicate-pass scenarios.
7. Polish for the projector, test against the acceptance list, deploy a preview, and report.


---

# Appendix A: Updated Phase 1 (9 Dec 2026), the source of truth

**Phase 1: crusher → Majri → plants.** About ₹1.35–2.0 crore one-time including software (₹2.28 crore if everything lands at the top of its range). About 3–4 months to go live. Running cost about ₹0.74–1.46 crore a year. KPCL pays for every device, including those on the trucks.

> Note: the PDF of 9 Dec 2026 states the running cost as ₹0.7–1.35 crore a year (₹70–135 lakh in its table). The demo shows the PDF's figure.

**What changed from the 7 Dec plan:**
- Phase 1 cut to under ₹2 crore; civil-heavy items move to Phase 2.
- The existing crusher dispatch weighbridge is made unmanned. One new 100 t unmanned weighbridge goes at the Majri gate; a second Majri weighbridge moves to Phase 2.
- KPCL-owned wired LoRa GPS trackers on all 75 road trucks (and on pit tippers in Phase 2) instead of AIS-140, on KPCL's own LoRaWAN gateways. The state VTMS feed is read as a second check. No SIMs or data plans.
- Body-up sensors in Phase 1 on the 75 road trucks, plugged into the LoRa tracker. An unload anywhere except inside the Majri yard is an alert.
- KPCL pays for devices, not the hauliers.
- The automatic belt sampler and sealed-sample kit move into Phase 1. Handling and testing go to an independent third-party agency.
- **Jammer rule:** a jammer blinds GPS, not the LoRa radio. A hidden tracker that keeps checking in with no location is the jammer signature. "Both trackers dark" is a separate critical alert for pulled or destroyed devices.
- **Moved to Phase 2:**
  - in-motion rail weighbridge at Majri
  - fenced yard with concrete bays and wind nets
  - second Majri weighbridge
  - encrypted digital load cells
  - tippler weighing (only if the plants don't weigh today)
  - full control-room build-out

**Phase 1 items (₹ lakh):**

| # | Item | Where | ₹ lakh |
|---|---|---|---|
| 1 | Software: trip and rake records, reconciliation, rules and alerts, two-person closing, evidence packs, debit notes, LoRa network server, ILMS/VTMS/FOIS links | Control room | 40–55 |
| 2 | Lean control room | Baranj | 15–22 |
| 3 | Edge boxes (5) | Crusher, Majri, BTPS, RTPS, spare | 10–12 |
| 4 | Crusher dispatch: unmanned kit on the existing weighbridge, 2 RFID readers, 2 cameras, 2 barriers, 150 tags | Crusher | 4–10 |
| 5 | Automatic cross-belt sampler and sealed-sample kit | Crusher | 10–20 |
| 6 | LoRaWAN gateways (4–5) with poles and solar | Crusher to Majri | 4–12 |
| 7 | Wired LoRa GPS trackers (75) | Road trucks | 4.5–9 |
| 8 | Body-up sensors (75) | Road trucks | 7.5–19 |
| 9 | Hidden backup LoRa trackers (~15) | Road trucks | ~1 |
| 10 | New 100 t unmanned weighbridge with RFID reader, camera, barrier | Majri gate | 22–38 |
| 11 | 16 yard cameras and a monthly drone survey | Majri | 5–11 |
| 12 | Wagon number readers (2), wagon cameras (4), tippler rotation loggers (2) | BTPS, RTPS | 8–16 |
| 13 | Network links | All sites | 5–10 |

**Phase 2 (₹2.9–6.0 cr):**
- Pit to crusher: LoRa trackers and body-up sensors on ~40 pit tippers, LoRa trackers and tags on ~60 overburden dumpers, geofences, two crusher weighbridges, hopper RFID, belt weigher, 4 gated exits, 4 village crossings with heavy-vehicle detectors, extra gateways, monthly pit drone survey.
- Plus the yard and rail upgrades moved out of Phase 1.

**Phase 3 (₹1.6–4.6 cr):** buried fibre (2 km pilot, then a ~10 km ring), ground radar with bi-spectrum PTZ (2 masts, start with 1), tethered drone with thermal camera, more hidden LoRa trackers.

**Geofences (software):** pit zones, haul corridor, hopper dump zone, overburden dumps, coal-zone boundary, road corridor to Majri, Majri yard zone.

---

# Appendix B: 3D showcase plan

**Combined stations (one scene each):**
1. **Truck kit:** RFID tag, wired LoRa GPS tracker, body-up sensor, hidden backup tracker. Cutaway truck; the body tilts and the sensor fires. (Phase 1)
2. **Crusher dispatch gate:** existing weighbridge made unmanned, 2 RFID readers, 2 cameras, 2 barriers, edge box. Tag read, weight settles, pass issued, barrier lifts; a second pass is refused. (Phase 1)
3. **Crusher quality line:** belt weigher, automatic sampler, sampling room with QR bags and camera. (Phases 1–2)
4. **Crusher checkpoint:** two weighbridges (full and empty), encrypted load cells, hopper RFID. (Phase 2)
5. **Gated exit:** RFID, camera, barrier, solar, edge box; the barrier stays down for an open trip. (Phase 2)
6. **Village crossing:** RFID, camera, heavy-vehicle detector, solar; an untagged heavy truck at night is flagged. (Phase 2)
7. **Majri gate:** new weighbridge, RFID, camera, barrier; arrival weight against dispatch weight. (Phase 1)
8. **Majri yard:** fence, numbered bays, wind nets, 16 cameras; a bay is linked to its rake. (Phases 1–2)
9. **Rail loading:** in-motion rail weighbridge, wagon number reader. (Phase 2)
10. **Plant tippler:** tippler weighing, wagon number reader, wagon camera, rotation logger. Show one plant. (Phases 1–2)
11. **Radar mast:** radar with day/thermal PTZ; the sweep finds a vehicle and the camera swings to it. (Phase 3)
12. **Control room:** everything landing in one place. (Phase 1)

**Solo showcases:**
- **Tethered drone:** lifts off with the cable, thermal view follows a truck at night. (Phase 3)
- **Buried fibre:** ground cutaway; a vibration pulse travels along the cable and pins the spot. (Phase 3)
- **LoRa network:** gateways with radio rings; jammer demo. (Phase 1)
- **Body-up sensor:** hinge close-up; the body rises and the alert fires. (Phase 1)
- **Survey drone:** flight pattern, then surface, then volume, then a match against crusher tonnes. (Phases 1–2)
- **Geofences:** map overlay; a truck crosses a line. (Phases 1–2)

**Tour order:**
1. Truck kit
2. LoRa network
3. Geofences
4. Crusher dispatch
5. Quality line
6. Road to Majri, with the body-up close-up
7. Majri gate
8. Majri yard
9. Rail loading
10. Plant tippler
11. Pit side: crusher checkpoint, exit, village crossing, survey drone
12. Hotspots: fibre, radar, tethered drone
13. Control room
