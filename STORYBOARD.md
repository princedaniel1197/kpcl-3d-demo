# Baranj: one truck, one tonne, pit to railway

Storyboard and build plan for the interactive 3D demo. Audience: KPCL's MD and senior officials. It runs from a laptop in a meeting, about four minutes on autoplay, or stepped by the presenter.

## The idea

The film follows one tipper-load of coal from the shovel to the railway. At every hand-over the load gets a record that nobody types in. Halfway through, at night, a second truck tries to leave with a load: first as it would go today, then with the system running. The close shows the one complete solution, "four plus two", with quantities and a 6-month timeline. No phases, no prices, no percentages; every number is illustrative.

**Four new devices:** GPS tracker (AIS-140, 4G, KPCL-owned, stores points with no signal), load sensor (on the axle and suspension: shows when a truck is loaded), body-up sensor (at the body hinge: shows when it unloads), RFID tag.
**Two existing, integrated:** geofences (set up in our software) and weighbridges (4 new automatic ones).

- **Pit to crusher:** tracker, load sensor and body-up sensor only. A truck leaving the pit geofence is an alert. A body raised outside the pit or crusher geofence is an alert.
- **Crusher to Majri:** adds the RFID tag and the 4 weighbridges. Crusher: empty on entry, full on exit. Majri: full on arrival, empty on exit. RFID links every weight to its truck; the tracker and body-up sensor watch the road. Stockyard balance = coal weighed in at Majri minus railway receipts out.
- **Wording:** the system tracks, alerts and gives visibility. It never "prevents" or "enforces".
- **Premium options (not in base scope):** buried fibre and drones, on one card at the end.

The chapter bar at the bottom is the custody chain itself (Mine, Pit, Haul, Crusher, Theft, Road, Stockyard, Plants, Close), so the audience always sees where the tonne is.

## Chapters

Durations are autoplay times. Every chapter is a pure function of its own clock, so back, next and replay always land in the same place.

| # | Name | What moves | On-screen copy | Overlay |
|---|------|-----------|----------------|---------|
| 1 | The mine (16 s) | Ambient tippers on both legs. Place labels fade in. | **Thousands of tonnes of coal leave Baranj every day.** Today nobody can prove where all of it goes. | Gap panel: road 300,000 t, railway receipts 282,000 t, 18,000 t not reconciled, in an illustrative month. |
| 2 | At the pit (17 s) | Shovel loads the tipper; it drives out of the loading zone. | **Every trip starts with a record.** GPS tracker, load sensor and body-up sensor; loaded and out of the loading zone, a trip opens on its own. | Trip card: truck, tracker, live position. |
| 3 | Pit to crusher (20 s) | The pit geofence lights up along the haul road. | **From the face to the crusher, one geofence.** Leaving it, or a body raised outside the pit or crusher geofence, raises an alert. | Card: distance, "inside the pit geofence". |
| 4 | At the crusher (24 s) | Enters the crusher geofence, body up at the hopper, load sensor empty. | **The crusher closes the trip.** | Card steps tick, ending "Trip closed at the crusher". |
| 5 | Four ways coal goes missing | Autoplay: truck leaves the pit, today then with the system. Picker: Truck leaves the pit, Heavier empty truck, Short at Majri, Night diversion (software in split view). | One headline, a "Today" line and a "With the system" line each. | Scenario picker, Today / With the system, alert feed, "Caught by". Jammer and shale are hidden (outside the base scope). |
| 6 | Road to Majri (20 s) | Road truck from the crusher weighbridges to Majri. | **Weighed at both ends.** | Card: empty in, full out, on the road, full in at Majri, 0.0 t short. |
| 7 | Majri stockyard (20 s) | A rake loads at the siding. | **The stockyard balances every day.** | Card: weighed in 4,120 t, railway receipts out 3,950 t, stock change +170 t (illustrative). |
| 8 | To the plants (16 s) | Map: rakes to RTPS and BTPS. | **700 km to Karnataka.** Each rake with its railway receipt. | Route and plant labels. |
| 9 | Close (holds) | The solution lights up: crusher to Majri, then the pit. | **Every tonne, traced to a trip.** | Solution card: four new, two integrated, 6 months, an illustrative month (trucks, trips, tonnes, alerts). Below it, one "Premium options" card: fibre and drones, "Not in base scope". |

## Visual direction

- **Look:** a realistic scale model of the real site. Perspective camera with a narrow lens (30°). The optical centre is shifted left and up so the action sits in the area the card and caption leave free.
- **Terrain:** all surface detail is procedural, computed from world position: mottled dry soil that pales to dust near the workings, layered overburden over a coal seam on the pit's cut faces, eroded dumps built in lifts, rutted soft-edged haul roads, drifting cloud shadows. Colours are taken from the site photos (ash-beige ground, ochre and grey dumps, blue sheeted sheds, yellow sheeted road tippers, blue-grey wagons).
- **Light:** a low warm sun with soft shadows that the pit and dumps cast, cool sky fill, a sky dome with sun glow and clouds, light haze. Night is moonlit navy with stars; only lamps, headlights and the system layer glow (bloom is thresholded so nothing else blooms).
- **System colours:** blue `#2f6bff` only ever means "tracked". Amber means warning, red means breach, green means confirmed.
- **Typography:** Instrument Serif for headlines, Inter for body and UI, JetBrains Mono for truck numbers, tags and weights. The whole overlay scales with the window so it stays legible on a projector.
- **UI:** white glass cards with hairline borders (dark glass at night). One card on the right at a time. Caption block bottom-left. Chain bar along the bottom.

## Interaction

- Autoplay by default; Space pauses. Left/Right or the buttons step chapters; 1–9 jump to chapters 1–9; R replays the chapter. In the theft chapter T flips "Today" and "With the system" and S steps to the next scenario. Q switches picture quality.
- Click any truck for its card (number, tag, live position, leg, load). Close it to return to the story card.
- While paused, drag to orbit and scroll to zoom. Resuming hands the camera back to the story.
- Picture quality: Presentation by default (steady on any laptop or projector); High from the settings button, the Q key or `?q=high`. If frames keep arriving late the demo gives up quality one notch at a time (render scale, post-processing, shadows, particles and trees) and never steps back up on its own. `?perf=1` shows the current level and frame figures.
- URL parameters for rehearsal and screenshots: `?c=5&t=12&m=system&s=3&paused=1` (chapter, seconds in, today or system, scenario 1, 4, 5 or 6, start paused), `&q=high`, `&auto=0` (no automatic quality changes), `&fps=max`, `&perf=1`.

## Second talk: How we build it

A switch under the title (also the B key) picks between two talks. **Follow the coal** is the story above. **How we build it** walks the hardware in place on the same map: Mine, then 7 build stops, then Close. Opened with no chapter in the address, the demo plays the build tour; `?tour=coal` or any `?c=1..9` plays the coal story.

| # | Stop (slug) | Chain | Seconds | What is shown working |
|---|-------------|-------|---------|----------------------|
| 1 | Loading face (`pit`) | Pit | 11 | Load sensor (axle), GPS tracker and body-up sensor (hinge) as enlarged details on the tipper; the trip opens as it leaves the loading zone |
| 2 | Haul road (`haul`) | Haul | 9 | Coal tipper inside the pit geofence; the waste dumper unloads at the dump, inside the pit geofence |
| 3 | Crusher hopper (`crusher-intake`) | Crusher | 16 | Enters the crusher geofence, body up at the hopper, load sensor empty, trip closes |
| 4 | Crusher weighbridges (`dispatch`) | Crusher | 14 | Road truck: RFID tag read, empty in 12.5 t, full out 41.2 t, 28.7 t on the trip; the control room |
| 5 | Road to Majri (`road`) | Road | 9 | 4G positions along the mapped road, body down |
| 6 | Majri weighbridges and stockyard (`majri`) | Majri | 16 | Full in 41.2 t (0.0 t short), an empty truck out at 12.5 t; stockyard balance 4,120 t in − 3,950 t out = +170 t |
| 7 | Everything working together (`everything`) | Control | 40 | Night diversion: tracker sees T-214 leave the pit geofence, body-up and load sensors see it unload in a field; the software beside the model, the phone |

- **Card:** stop name, one live status line and its device rows, three on show at a time (what it does, quantity, where it is fitted; "New" or "Integrated"). Clicking a row pauses on that device's working moment. A stop picker and "The full solution" button sit at the bottom.
- **Chain bar:** Mine · Pit · Haul · Crusher · Road · Majri · Control · Summary, with a dot per stop.
- **Keys:** Left/Right move one stop, R replays the stop, Space pauses, B switches talk.
- **Addresses:** `?tour=build` (from the Mine), `?c=10&stop=<slug>&t=<seconds into the stop>&paused=1`, or `?c=10&t=<seconds into the tour>`. Capture mode (`?capture=1`) works the same way.
- **Code:** `src/lib/anchors.ts` holds every device position (all indicative) and the software's device registry; `src/lib/buildTour.ts` the stops, timings, catalogue, camera and vehicle positions; `src/scene/BuildTour.tsx` and `src/scene/kitBuild.ts` the hardware and its motion.

## Honesty rules

- Real, from source data: terrain heights (SRTM grid, 1:1, 195 m datum), lease outline, quarry outline, mapped roads by class, NH930, rail, the KECM spur and Majri yard, rivers and tanks, residential areas, building footprints, power lines and towers, WCL New Majri's quarry, spoil heaps and conveyors, place names, the mine weighbridge point, the ILMS siding point, the traced weighbridge-to-siding road (6,186 m) and all quoted figures.
- Placed from satellite reference, not surveyed (so "indicative"): the outlines and water level of the two pit lakes, the working pit's rim, benches and depth, the coal handling yard's apron (its site is real; its layout is not), the pale old benches, the wooded hill's edge, the fresh dumps, the seeded houses inside mapped residential areas, field parcels and trees.
- Stand-ins, labelled "indicative layout" on screen and in code: the yard layout, the in-lease haul route (drawn 2.4 km; the chapter's line no longer states a distance), loading face, side tracks, device positions, the response vehicle's start. The dispatch deck stands 36 m short of the mapped weighbridge vertex, on the village road, because at vehicle scale it would otherwise reach the stream. The Majri siding and yard tracks are graded level at the datum (the source grid reads 193 to 198 m along them).
- On screen: "Indicative layout. Terrain, mapped roads and rail use source data. Equipment layouts and sample loads are illustrative." with the credit "Map data © OpenStreetMap contributors (ODbL). Elevation: SRTM via AWS Terrain Tiles." under it. The satellite reference images used while building are not in this repository and were never used as textures.
- Truck numbers, tags and weights on cards are sample data and say so.
- The map is a cropped, stylised regional view with an indicative rail route.

## Architecture

- Next.js App Router, static export, one client-only page. React 19, three, @react-three/fiber 9, drei 10, Motion for overlay UI, GSAP for chapter-to-chapter camera blends and the fade, Tailwind v4.
- `src/lib/story.ts`: tiny external store (chapter, mode, playing, selection) plus a mutable per-frame clock. UI reads the clock at 10 Hz; the scene reads it every frame.
- `scripts/prepare-baranj.mjs`: offline data preparation. Reads `research/baranj-area.json` and `src/data/world.json`, clips, simplifies and packs them into `src/data/baranj.json` (about 290 KB). The browser calls no map or tile service. Re-run it only if the research inputs change.
- `src/lib/terrainData.ts`: the ground. Decodes the height grid, holds the authored outlines (lakes, working pit, apron, old benches, hill), composes the surface, and builds three nested grids (80 m region, 20 m workings, 10 m pit / lakes / yard). `groundH(p)` samples those same grids with the mesh's own triangle split: it is the one height everything stands on. Also rasterises the land-cover mask (water, tree cover, bare ground, farmed or not) that the ground shader and the tree planter read.
- `src/lib/geo.ts`: the routes and frames, in the local metre frame (origin 20.139 N 79.074 E): yard frame, haul route with its ramp profile (graded into the ground), waste spur, side tracks, the public-road leg from `W.haul[2:]`, the siding and rake track. It calls `buildTerrain` once, then drapes the other paths on the result.
- `scripts/check-paths.ts` (`bun scripts/check-paths.ts`): samples every vehicle path each 5 m for finite heights, ground clearance at the centre and both road edges, grade, distance to the lakes, water and rail crossings, and checks every device anchor. `scripts/shots.cjs` takes stills (and prints draw calls and triangles); `scripts/shots-all.sh <dir>` takes the whole set for a visual pass (every chapter, the four theft scenarios on screen, the Close card and every build stop); `scripts/frametime.cjs` reports frame pacing in headless Chromium; `scripts/autoplay.cjs coal|build` plays a whole talk and confirms it holds on Close. Capture-only cameras: `?ref=x,y,span` (north-up, straight down, overlays off, for comparing with the satellite reference) and `?view=x,y,h,az,el,dist` (inspection camera).
- `src/lib/chapters.ts`: per chapter: copy, duration, camera keyframes, card steps.
- `src/lib/sim.ts`: where every actor is at chapter time t (hero truck, thief, response vehicle, rake, ambient traffic).
- `src/scene/*`: `Terrain` (nested terrain meshes with the pit lakes drawn on them, dumps, mapped roads and haul roads, rail, trees, villages from footprints, pylons, sky), `mat` (the procedural ground shader: field parcels, strata, coal, water, with its baked noise texture and the land-cover mask), `kit` (merged low-poly models: tipper, excavator, wagons, loco, payloader, masts), `Actors` (trucks, excavator, crusher plant with moving belts, siding, rake, overhead line), `Particles` (dust puffs and falling coal), `System` (corridor, zones, devices, alerts, labels), `India`, `Rig` (camera, lights, shader pre-compile), `Experience` (canvas, bloom and vignette, adaptive render scale).
- `src/ui/*`: Demo (caption, chain bar, keys), Panels (one right-hand card per chapter).
- Performance: instanced trees, scrub, houses, wagons, masts and particles; merged kit meshes; shader noise read from one baked texture; render scale capped at 1.5 and stepped down automatically if frames drop; one 4096 shadow map that follows the camera; logarithmic depth buffer; every shader compiled before the first chapter. `?dpr=2` forces the render scale and `?fx=0` turns post-processing off, for testing on other screens.
