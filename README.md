# KPCL 3D demo: Baranj coal, pit to plant

An interactive 3D model of the Baranj coal mine and its route to Majri siding. It explains one complete coal-tracking solution, "four plus two", in two talks:

- **Four new devices:** GPS tracker (AIS-140, 4G, KPCL-owned, stores points with no signal), load sensor (on the axle and suspension: shows when a truck is loaded), body-up sensor (at the body hinge: shows when it unloads) and RFID tag.
- **Two existing, integrated:** geofences (set up in our software) and weighbridges (4 new automatic ones: crusher empty in and full out, Majri full in and empty out).

- **Follow the coal**: one tipper-load from the shovel to the railway in nine chapters: the trip record, the crusher, four ways coal goes missing ("Today" and "With the system"), the road to Majri, the stockyard balance and the rakes to the plants. It ends on the solution summary and one "Premium options" card (fibre, drones), marked not in base scope.
- **How we build it**: the hardware shown working in place, in 7 stops from the loading face to Majri, ending on "Everything working together".

Wording on screen: the system tracks, alerts and gives visibility. No phases, no prices, no percentages; quantities only (tonnes, trucks, trips, alerts); a 6-month timeline. Every number is illustrative.

It is a static site with no backend, no API keys and no tracking. Everything it needs, terrain included, is in this repository.

## Run it locally

You need Node.js 20 or newer (it is built and tested on Node 26).

```bash
npm install
npm run dev
```

Open http://127.0.0.1:5181. The first load compiles the 3D scene, which takes 10 to 20 seconds.

For a presentation, use the production build instead. It loads faster and runs more smoothly:

```bash
npm run build      # writes the static site to out/
npm run serve      # serves out/ at http://127.0.0.1:5181 (needs python3)
```

`npx serve out` works as well if you don't have Python.

## Presenting

Use Chrome or Edge in full screen. The demo plays on its own, and the presenter can step through it.

| Key | What it does |
|-----|-------------|
| Space | Pause or play. While paused, drag to orbit and scroll to zoom |
| Left / Right | Previous or next chapter (or stop) |
| 1 to 9 | Jump to a chapter of "Follow the coal" |
| R | Replay the chapter |
| B | Switch between "Follow the coal" and "How we build it" |
| T / S | Theft chapter: flip Today and With the system, or go to the next scenario |
| Q | Switch picture quality (Presentation or High) |
| V | Cycle the view: split (3D and control-room software side by side), 3D only, software only |
| N or Esc | Put the response officer's phone away |

You can also click any truck to see its card.

Useful addresses:

- `/?c=1`: "Follow the coal" from the start
- `/?c=9`: the Close view (solution summary and Premium options)
- `/?tour=build`: "How we build it" from the start
- `/?c=10&stop=crusher-intake`: one build stop (the slugs are in `STORYBOARD.md`)
- `/?scenario=offroute`: the theft chapter on "Night diversion, T-214", with the system on and the software beside the model (`&m=today` for Today, `&t=20` to start 20 s in)
- `&view=split`, `&view=3d` or `&view=software` picks the view; `&tab=caught` (or live, alert, map, evidence) picks the software tab
- `&paused=1` starts paused, `&q=high` uses high quality, and `&perf=1` shows frame timings

## The control-room software

With the system on, the "Night diversion" scenario (and the build stop "Everything working together") opens in split view. The truck's own three devices flag it: the GPS tracker sees it leave the pit geofence, the body-up sensor sees it unload in a field, and the load sensor shows it empty. The software beside the model has five tabs:

- **Live:** counts (trips open, alerts, devices), the area map, trips in progress with their signals, and the event log.
- **Alert:** the incident, its map trace and the response. Closing needs two people in different roles.
- **How it was caught:** each independent signal, what it saw and what it adds, and who saw what. Click a step to fly the 3D camera to that device; "Show me again" replays from it.
- **System map:** device → 4G → KPCL server → rules → screen and phone, with a pulse for every reading.
- **Evidence:** every exhibit hashed with SHA-256 in the browser, frames rendered from the model, and a printable incident record in tonnes.

One event bus (`src/lib/control.ts`) feeds the model, the software and the phone; the rules are in `src/lib/rules.ts` and tested with `npm test`. The jammer and shale scenarios are outside the base scope and hidden (their numbers, `s=2` and `s=3`, are kept so links stay stable).

All of it is simulated: a banner on every screen says so, and data points carry a SYNTHETIC chip.

## Deploy to Vercel

The site is a static export (`output: "export"` in `next.config.ts`), so it runs on Vercel with no settings changed.

1. In Vercel, choose **Add New → Project** and import this repository. The framework preset is Next.js, the build command is `next build`, and the output is detected on its own.
2. Or, from this folder, run:
   ```bash
   npx vercel        # preview deploy
   npx vercel --prod # production deploy
   ```

Any static host (Netlify, Cloudflare Pages, S3) will also work: run `npm run build` and upload `out/`.

## Where things are

| Path | What it holds |
|------|---------------|
| `app/` | The Next.js App Router page and global styles |
| `src/lib/chapters.ts` | Copy, timings, camera moves and card steps for each "Follow the coal" chapter |
| `src/lib/buildTour.ts` | The "How we build it" stops, timings and the device catalogue (four new, two integrated) |
| `src/lib/anchors.ts` | Where every device stands on the map (indicative positions) |
| `src/lib/scenarios.ts` | The five theft scenarios |
| `src/lib/sim.ts` | Where every truck, rake and vehicle is at any moment |
| `src/lib/story.ts` | The small store behind playback (chapter, mode, play state, selection) |
| `src/lib/terrainData.ts`, `src/lib/geo.ts` | The ground, routes and frames, in local metres (origin 20.139 N, 79.074 E) |
| `src/scene/` | The 3D scene: terrain, vehicles, plant, devices, particles, camera and lights |
| `src/ui/` | The overlay: captions, chain bar, cards and labels |
| `src/data/baranj.json` | The packed terrain, roads, rail and buildings the scene loads |
| `research/baranj-area.json` | The source map data (OpenStreetMap and SRTM elevation) that `baranj.json` is built from |
| `scripts/` | Offline data preparation and the screenshot, frame-time and path-check tools |
| `STORYBOARD.md` | The full storyboard: every chapter and stop, visual direction, interaction, honesty rules and architecture |

Common changes:

- **Copy:** edit `src/lib/chapters.ts`, `src/lib/buildTour.ts` and the Close card in `src/ui/Panels.tsx`.
- **Move a device:** edit `src/lib/anchors.ts`, then run `bun scripts/check-paths.ts` to confirm everything still sits on the ground and clear of water.
- **Rebuild the map data:** this is only needed if `research/baranj-area.json` or `src/data/world.json` changes. Run `node scripts/prepare-baranj.mjs`.

## Tools

These are optional and need Playwright (`npm i -D playwright && npx playwright install chromium`). Serve the build first, then:

- `BASE=http://127.0.0.1:5181/ node scripts/shots.cjs shots c9="c=9&t=14"` saves stills; `sh scripts/shots-all.sh shots` saves every chapter and stop.
- `sh scripts/shots-all.sh shots` saves the full set (set `BASE` the same way).
- `node scripts/frametime.cjs` reports frame pacing.
- `node scripts/autoplay.cjs coal` plays a whole talk and confirms it ends on Close.

## Data and honesty

- **From source data:** the terrain heights (SRTM), lease and quarry outlines, mapped roads, NH930, rail and the Majri yard, rivers, buildings, power lines, place names, the traced weighbridge-to-siding road and and the public figures quoted.
- **Indicative:** the yard and plant layouts, the in-lease haul route, device positions, pit depth and benches. They are labelled "indicative layout" on screen.
- **Sample data:** truck numbers, tags and weights on the cards, and everything in the control-room software.
- **Illustrative, in place of confidential figures:** the road-against-rail gap (300,000 t against 282,000 t in "an illustrative month"), the stockyard balance (4,120 t in, 3,950 t out), the rake receipt, and the truck, trip and alert counts. KPCL's own figures are not on this public site, and no price is shown.
- Map data © OpenStreetMap contributors (ODbL). Elevation: SRTM via AWS Terrain Tiles.

`STORYBOARD.md` has the full list.

## Stack

Next.js 16 (static export), React 19, three.js, @react-three/fiber 9, drei 10, @react-three/postprocessing, GSAP, Motion and Tailwind CSS 4.
