# Baranj: one truck, one tonne, pit to plant

Storyboard and build plan for the interactive 3D demo. Audience: KPCL's MD and senior officials. It runs from a laptop in a meeting, about four minutes on autoplay, or stepped by the presenter.

## The idea

The film follows one tipper-load of coal from the shovel to the power plant. At every hand-over the load gets a record that nobody types in. Halfway through, at night, a second truck tries to leave with a load: first as it would go today, then with the system running. The close puts the November gap next to what the system costs.

The chapter bar at the bottom is the custody chain itself (Mine, Pit, Haul, Crusher, Theft, Road, Rake, Plants, Close), so the audience always sees where the tonne is.

## Chapters

Durations are autoplay times. Every chapter is a pure function of its own clock, so back, next and replay always land in the same place.

| # | Name | Shot | What moves | On-screen copy | Overlay |
|---|------|------|-----------|----------------|---------|
| 1 | The mine (16 s) | High aerial from the south-east, slow orbit. Pit, crusher, haul road and Majri siding all in frame. | Ambient tippers on both legs. Place labels fade in. | **Thousands of tonnes of coal leave Baranj every day.** Today nobody can prove where all of it goes. | Gap panel: road passes 300,000 t, railway receipts 282,000 t, unreconciled 18,000 t (6%) in an illustrative month (sample figures, not KPCL data). The number counts up. |
| 2 | At the pit (17 s) | Low three-quarter close-up on the pit floor, then a short pull back as the truck leaves. | Shovel swings three buckets into the tipper. Truck drives out of a ringed loading zone. | **Every trip starts with a record.** Each tipper carries a tag, a GPS tracker and a sensor on its body. When it leaves the loading zone, a trip opens on its own. Nobody fills in a form. | Trip card opens when the truck crosses the ring: truck number, tag, live position, time. |
| 3 | Pit to crusher (20 s) | Camera lifts and follows the truck up the ramps and across open ground. | Truck climbs out trailing dust; the allowed corridor lights up ahead of it; kilometre markers pass. | **From the face to the crusher, no checkpoints.** Today this stretch is open ground with no single exit. The system draws an allowed corridor. A truck that leaves it, or stops too long, raises an alert. | Card updates: distance, speed, "inside corridor". |
| 4 | Crusher checkpoint (24 s) | Medium orbit of the crusher yard, pushing in at the hopper. | Tag read at the gate, weigh full, body up at the hopper, weigh empty, trip closes. | **The crusher closes the trip.** Tag read at the gate. Weighed full with nobody in the cabin. Body raised at the hopper, where it should be. Weighed empty on the way out. | Card steps tick one by one, ending in "coal received at crusher 18.7 t". In the last seconds the caption turns to shale: grey rock that looks and weighs like coal but barely burns; caught by an automatic sampler on the belt, not by weight. |
| 5 | Theft: five ways coal goes missing (12 s + 24 s on autoplay) | Night for the two road scenarios, day at the crusher for the other three. The camera rides with the truck. | Autoplay shows the diverted truck, first as today, then with the system. The presenter can pick any of five scenarios; each plays out and the device that catches it pulses red. | Per scenario, one headline and one line for "Today" and one for "With the system": diverted truck (haul-road corridor, crossing evidence camera), jammer (both trackers dark), shale for coal (belt sampler), ballast at the empty weigh (random empty re-weigh), duplicate transit pass (one pass per trip). | Scenario picker, "Today / With the system" toggle, alert feed, and a "Caught by" line. |
| 6 | Road to Majri (20 s) | Day again. Follow shot along the real traced road, ending at the siding weighbridge. | Road tipper leaves the crusher with one transit pass and is received at the siding. | **One trip, one pass.** About Hundreds of trips a day carry crushed coal to Majri siding. Today a second pass can be issued for the same truck minutes after the first. Here a pass is tied to the tag and the weight, and a second one is refused. | Card: pass issued, on road, received. Footnote chip: mapped road about 6.2 km; ILMS records 11.5 km. |
| 7 | Onto the rake (20 s) | Low side shot along the wagons, then a slide to the weigh point. | Loader fills wagons in sequence; the rake rolls over the in-motion weighbridge; wagon weights tick. | **Every wagon weighed as it rolls.** About three rakes leave each day, 51 to 58 wagons each. When the siding weighbridges are down, nothing is weighed. The system weighs each wagon in motion and checks the total against the railway receipt. | Rake card: wagons weighed, running total, railway receipt matched. |
| 8 | To the plants (16 s) | Fade to a stylised map of the Deccan, tilted. | A rake marker runs from Majri to Raichur (RTPS) and Ballari (BTPS). | **700 km to Karnataka.** Rakes run to Raichur and Ballari. What the railway says was sent is matched to what the plant receives, so the chain closes at the far end too. | Route and plant labels. "Stylised map, indicative route". |
| 9 | Close (holds) | Back to the mine, everything switched on, slow orbit. | Phase layers light up in turn; the presenter can then switch Overview / Phase 1 / 2 / 3 and watch each phase's hardware appear, labelled. | **Every tonne, traced to a trip.** | One card: gap bar against Phase 1's payback, the three phases with one-time costs including software (Phase 1 crusher to rail and plant ₹2.7–5.7 cr; Phase 2 pit to crusher ₹1.14–2.3 cr; Phase 3 hotspot pilot ₹1.5–2.75 cr; one-time total ₹5.3–10.8 cr), total and running cost. Phases follow the master plan of 7 Dec 2026. Choosing a phase swaps the card to that phase's item list and cost. |

Transitions: the camera never cuts inside the mine. It eases from the last pose into the next chapter over about 1.8 s. Day to night and back is a two-second light fade. The only hard change (mine to map) hides under a full-screen fade.

Changes to the brief's outline: the shale point sits at the crusher belt, where the sampler physically is; the ILMS distance mismatch is a footnote on the road chapter; the close contrasts the gap with break-even instead of inventing an "after" number.

## Visual direction

- **Look:** a realistic scale model of the real site. Perspective camera with a narrow lens (30°). The optical centre is shifted left and up so the action sits in the area the card and caption leave free.
- **Terrain:** all surface detail is procedural, computed from world position: mottled dry soil that pales to dust near the workings, layered overburden over a coal seam on the pit's cut faces, eroded dumps built in lifts, rutted soft-edged haul roads, drifting cloud shadows. Colours are taken from the site photos (ash-beige ground, ochre and grey dumps, blue sheeted sheds, yellow sheeted road tippers, blue-grey wagons).
- **Light:** a low warm sun with soft shadows that the pit and dumps cast, cool sky fill, a sky dome with sun glow and clouds, light haze. Night is moonlit navy with stars; only lamps, headlights and the system layer glow (bloom is thresholded so nothing else blooms).
- **System colours:** blue `#2f6bff` only ever means "tracked". Amber means warning, red means breach, green means confirmed.
- **Typography:** Instrument Serif for headlines, Inter for body and UI, JetBrains Mono for truck numbers, tags and weights. The whole overlay scales with the window so it stays legible on a projector.
- **UI:** white glass cards with hairline borders (dark glass at night). One card on the right at a time. Caption block bottom-left. Chain bar along the bottom.

## Interaction

- Autoplay by default; Space pauses. Left/Right or the buttons step chapters; 1–9 jump to chapters 1–9; R replays the chapter. In the theft chapter T flips "Today" and "With the system" and S steps to the next scenario. In the close chapter P steps through the phases. Q switches picture quality.
- Click any truck for its card (number, tag, live position, leg, load). Close it to return to the story card.
- While paused, drag to orbit and scroll to zoom. Resuming hands the camera back to the story.
- Close chapter: the Overview / Phase 1 / 2 / 3 switch drives both the card and the map. Phases build up: Phase 2 keeps Phase 1 on the map.
- Picture quality: Presentation by default (steady on any laptop or projector); High from the settings button, the Q key or `?q=high`. If frames keep arriving late the demo gives up quality one notch at a time (render scale, post-processing, shadows, particles and trees) and never steps back up on its own. `?perf=1` shows the current level and frame figures.
- URL parameters for rehearsal and screenshots: `?c=5&t=12&m=system&s=3&paused=1` (chapter, seconds in, today or system, scenario 1–5, start paused), `&phase=2` on the close chapter, `&q=high`, `&auto=0` (no automatic quality changes), `&fps=max`, `&perf=1`.

## Second talk: How we build it

A switch under the title (also the B key) picks between two talks. **Follow the coal** is the story above. **How we build it** walks the plan's hardware in place on the same map: Mine, then 14 build stops, then Close. Opened with no chapter in the address, the demo plays the build tour; `?tour=coal` or any `?c=1..9` plays the coal story.

| # | Stop (slug) | Chain | Seconds | What is shown working |
|---|-------------|-------|---------|----------------------|
| 1 | Loading face (`pit`) | Pit | 11 | Tag, GPS tracker and body-up sensor as enlarged details tied to the tipper; trip opens as it leaves the GPS loading zone |
| 2 | Over the pit (`survey`) | Pit | 8 | Mapping drone flies the pit in parallel passes; a point cloud fills in behind its scan line; the change map (metres dug since last month, one warm colour ramp with a key) is draped on the floor and face |
| 3 | Haul road (`haul`) | Haul | 9 | Coal tipper in the corridor; waste dumper peels off and unloads inside the dump zone |
| 4 | Exits and crossings (`crossings`) | Haul | 12 | Trenched side track; kept exit with solar pole, reader, evidence camera and barrier; village crossing at night, where the camera records a vehicle with no tag (cameras are evidence only; they do not read number plates) |
| 5 | Lease edge (`fibre`) | Haul | 10 | Buried fibre opened to view; a vehicle crosses, a pulse runs to the sensing box, the place is marked |
| 6 | Hotspot mast (`mast`) | Haul | 12 | Pilot mast: radar sweep cues the day and heat camera; tethered drone on its cable |
| 7 | On the tipper (`backup`) | Haul | 9 | Hidden backup tracker pings a radio gateway; both signals lost is the alert |
| 8 | Crusher intake (`crusher-intake`) | Crusher | 16 | Tag at the gate, full on scale 1, tag and body-up at the hopper, empty on scale 2, trip closes |
| 9 | Product belt (`belt`) | Crusher | 11 | Belt weigher under the belt; cross-belt sampler cutter, chute and sealed pot; the sample bagged in a QR bag and sealed under a camera |
| 10 | Crusher dispatch (`dispatch`) | Crusher | 14 | Tag read and camera clip, settled weight, one pass, barrier lifts, second pass refused; control room (a building and a label only) |
| 11 | Road to Majri (`road`) | Road | 9 | Time-stamped positions along the mapped road |
| 12 | Majri gate and stockyard (`majri`) | Majri | 16 | Two scales (in and out) with digital load cells, arrival weight against dispatch weight; stockyard cameras; numbered bays between precast concrete walls (bay 4 loaded to rake R-118); a wide shot of the chain-link fence (the gate is the only way in) and the wind nets on the windward side; the daily balance |
| 13 | Rake loading line (`rake`) | Rake | 12 | The same wagon read and weighed empty coming in and full going out; it records the bay it was loaded from |
| 14 | At the power plant (`plants`) | Plants | 15 | Map with a rake to each plant; RTPS tippler turns the wagon over (the rotation logger records a full 162° turn), weighed full and empty, the wagon camera photographs it empty, matched to Majri |

- **Card:** stop name, phase badges, one live status line, and its device rows, three on show at a time (what it does, quantity, planning cost from the master plan). Clicking a row pauses on that device's working moment. A stop picker and a "Phase costs" button sit at the bottom.
- **Chain bar:** Mine · Pit · Haul · Crusher · Road · Majri · Rake · Plants · Costs, with a dot per stop. Clicking a name goes to its first stop.
- **Keys:** Left/Right move one stop, R replays the stop, Space pauses, B switches talk.
- **Addresses:** `?tour=build` (from the Mine), `?c=10&stop=<slug>&t=<seconds into the stop>&paused=1`, or `?c=10&t=<seconds into the tour>`. Capture mode (`?capture=1`) works the same way.
- **Code:** `src/lib/anchors.ts` holds every device position (all indicative); `src/lib/buildTour.ts` the stops, timings, catalogue, camera and vehicle positions; `src/scene/BuildTour.tsx` and `src/scene/kitBuild.ts` the hardware and its motion.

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
- `scripts/check-paths.ts` (`bun scripts/check-paths.ts`): samples every vehicle path each 5 m for finite heights, ground clearance at the centre and both road edges, grade, distance to the lakes, water and rail crossings, and checks every device anchor. `scripts/shots.cjs` takes stills (and prints draw calls and triangles); `scripts/shots-all.sh <dir>` takes the whole set for a visual pass (chapters, theft scenarios, Close phases, every build stop, Presentation-quality aerials, the four reference views); `scripts/frametime.cjs` reports frame pacing in headless Chromium; `scripts/autoplay.cjs coal|build` plays a whole talk and confirms it holds on Close. Capture-only cameras: `?ref=x,y,span` (north-up, straight down, overlays off, for comparing with the satellite reference) and `?view=x,y,h,az,el,dist` (inspection camera).
- `src/lib/chapters.ts`: per chapter: copy, duration, camera keyframes, card steps.
- `src/lib/sim.ts`: where every actor is at chapter time t (hero truck, thief, response vehicle, rake, ambient traffic).
- `src/scene/*`: `Terrain` (nested terrain meshes with the pit lakes drawn on them, dumps, mapped roads and haul roads, rail, trees, villages from footprints, pylons, sky), `mat` (the procedural ground shader: field parcels, strata, coal, water, with its baked noise texture and the land-cover mask), `kit` (merged low-poly models: tipper, excavator, wagons, loco, payloader, masts), `Actors` (trucks, excavator, crusher plant with moving belts, siding, rake, overhead line), `Particles` (dust puffs and falling coal), `System` (corridor, zones, devices, alerts, labels), `India`, `Rig` (camera, lights, shader pre-compile), `Experience` (canvas, bloom and vignette, adaptive render scale).
- `src/ui/*`: Demo (caption, chain bar, keys), Panels (one right-hand card per chapter).
- Performance: instanced trees, scrub, houses, wagons, masts and particles; merged kit meshes; shader noise read from one baked texture; render scale capped at 1.5 and stepped down automatically if frames drop; one 4096 shadow map that follows the camera; logarithmic depth buffer; every shader compiled before the first chapter. `?dpr=2` forces the render scale and `?fx=0` turns post-processing off, for testing on other screens.
