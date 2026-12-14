# Progress

## MD meeting simplification: "four plus two" (branch `md-four-plus-two`)

Done on 14 Dec 2026, on top of the software demo below.

- **One complete solution, no phases.** Four new devices (GPS tracker AIS-140 4G, load sensor on the axle, body-up sensor at the hinge, RFID tag) and two integrated (geofences in our software, 4 new automatic weighbridges).
- **Pit to crusher:** tracker, load sensor and body-up only. No RFID, cameras, exits, trenches or village checkpoints in the mine. Trip closes on body-up inside the crusher geofence.
- **Crusher to Majri:** RFID and weighbridges (crusher empty in / full out, Majri full in / empty out); stockyard balance = weighed in at Majri − railway receipts out.
- **Removed from the story:** fibre, drones, radar, thermal cameras, LoRa, sampling, SCADA, fences, bays, wind nets, wagon cameras, number-plate and evidence cameras, the rail scale, the phase selector and every price and percentage. One "Premium options" card (fibre, drones), "Not in base scope", closes the Close chapter.
- **Build tour:** 7 stops (pit, haul, crusher hopper, crusher weighbridges, road, Majri, everything). **Theft chapter:** four scenarios on screen; jammer and shale hidden (indices kept).
- **Software:** off-route run uses LT-214, LS-214 and BU-214 only; confidence % became a count of signals; the debit note became an incident record in tonnes.
- Tests: 19 pass. `tsc`, `check-paths` and `npm run build` pass.

# Earlier: control-room software demo

Branch `software-demo` in `princedaniel1197/kpcl-3d-demo` (origin). Ved's repository is `upstream`, and pushing to it is disabled.
The brief is in `SOFTWARE_DEMO_BRIEF.md`. The reference material is in `docs/PHASE1.md` and `docs/SHOWCASE_PLAN.md`, and the style study is in `docs/STYLE_NOTES.md`.

## Plan

1. **Docs.** Save the brief and appendices, write the style notes, and write this plan.
2. **Core (no UI).**
   - `src/lib/devices.ts`: the device registry. Every installed device has an id, a catalogue entry (`DEVICES` in `buildTour.ts`, extended with `network`, `edge` and `phase`), a position from `anchors.ts`, a network and an edge box.
   - `src/lib/rules.ts`: a pure TypeScript rules engine (12 rules). Geofence tests come in through a context object, so the rules unit-test without three.js.
   - `src/lib/scenario.ts`: the scenario format (timed sensor events and camera cues) and the event bus. The events emitted so far are a pure function of the scenario clock, so the 3D model, the software and the system map read the same list and cannot drift.
   - `tests/rules.test.ts`: one test per rule, run with `npm test` (Node's own runner, no new dependencies).
3. **Layout.** Split view (62/38), full 3D and full software, cycled with V or the header switch. The phone overlay is closed with N or Esc. View, phone, tab, slow motion and the acknowledgement go in `story.ts`'s store.
4. **Software screens.** Live, Alert, How it was caught, System map, Evidence (ivory documents, SHA-256 in the browser, snapshots rendered from the 3D scene).
5. **The off-route scenario "Night diversion, T-214".** A sixth theft scenario (Today / With the system), with camera cues, the radar sweep, the PTZ thermal inset, the tethered drone, the fibre pulse and the body-up dump.
6. **Tour.** Add a "How we build it" stop, "Everything working together", before the power plant. Convert the jammer and duplicate-pass scenarios to the event format.
7. **Costs and honesty.** Phase costs and device phases from `docs/PHASE1.md`. The KPCL railway-receipt and transit-pass figures on screen become labelled illustrative figures.
8. **Checks.** Build, the autoplay of both talks, stills of split view, frame pacing, and the acceptance list.

## Decisions

- **Running cost.** The brief gives ₹0.74–1.46 cr a year. The 9 Dec PDF, which the brief calls the source of truth, gives ₹0.7–1.35 cr (₹70–135 lakh). The demo uses the PDF's figure.
- **PDFs stay out of the repo.** This repository is public, and the Phase 1 PDF quotes KPCL's road-versus-rail gap. Only the appendix text (which has no KPCL figures) is saved, as `docs/*.md`.
- **Phase filter.** A device whose phase is above the chosen phase is "not installed": its events never reach the rules engine and it is hidden in the model. Pit tippers carry trackers from Phase 2, so with Phase 1 only the off-route truck goes unseen; with Phase 2 it raises a geofence warning and the body-up alert; Phase 3 adds radar, heat camera, drone and fibre. That shows what each phase adds.
- **Registry in `anchors.ts`.** The device registry (`UNITS`) sits beside the positions it uses instead of a separate `devices.ts`; the catalogue (`DEVICES`) stays in `buildTour.ts`.
- **Event bus in `control.ts`.** The scenario format, bus, phone state and catch-chain text live in `src/lib/control.ts`; the off-route run itself is `src/lib/offroute.ts`.
- **The 14,000 t/day headline** is the transit-pass total divided by 23 days, so it became "Thousands of tonnes".
- **Pull request.** The PR is opened in the user's own repository (`software-demo` into `main`). A PR to Ved's repository is left to the user.

## Status

- [x] 1. Docs
- [x] 2. Core: registry, rules engine (13 rules, 16 tests), event bus, off-route run
- [x] 3. Layout: split / 3D / software, V, N, Esc, `?view=`, `?scenario=offroute`, phone (bottom sheet under 900 px)
- [x] 4. Software screens: Live, Alert, How it was caught, System map, Evidence with debit note
- [x] 5. Off-route scenario in 3D: gateway rings, breach trail, radar lock, PTZ beam, drone on its tether, fibre pin, coal heap
- [x] 6. Tour stop "Everything working together"; jammer and duplicate-pass converted to events
- [x] 7. Phase costs from the 9 Dec plan; confidential figures replaced with labelled illustrative ones
- [ ] 8. Checks: `npm run build`, `npm test`, `tsc` and `check-paths` pass; split-view stills checked by hand in the browser

## Not done yet

- **PTZ thermal inset** (a small heat-camera picture in the 3D view). The heat camera's beam and the evidence frames are in; the inset is not.
- **Autoplay capture of both talks and frame-pacing numbers.** Playwright is not installed here, so these were checked by hand in the browser, not recorded.
- **Vercel preview and password protection.** The Vercel CLI is not installed and needs the user's account. Password protection is a Vercel project setting (Deployment Protection), available on paid plans.
