# Progress: control-room software demo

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
- **Phase filter.** A device whose phase is above the chosen phase is "not installed": its events never reach the rules engine. With Phase 1 only, the off-route truck is still caught, by fewer witnesses. That shows what each phase adds.
- **Pull request.** The PR is opened in the user's own repository (`software-demo` into `main`). A PR to Ved's repository is left to the user.

## Status

- [x] 1. Docs
- [ ] 2. Core
- [ ] 3. Layout
- [ ] 4. Software screens
- [ ] 5. Off-route scenario
- [ ] 6. Tour and conversions
- [ ] 7. Costs and honesty
- [ ] 8. Checks
