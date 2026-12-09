/**
 * The ground under the demo.
 *
 * REAL (src/data/baranj.json, prepared offline by scripts/prepare-baranj.mjs): the height grid
 * (SRTM-derived, 80 m), and OpenStreetMap roads, rail, water, rivers, forest, residential areas,
 * building footprints, spoil heaps, conveyors, power lines and place names.
 *
 * INDICATIVE (authored here, placed from satellite reference but not surveyed): the outlines of the
 * two pit lakes and their water level, the active south-east pit and its benches, the black coal
 * handling yard, the pale old benches, and the wooded hill. The height grid is too coarse and too
 * old to show any of the workings, so they are cut into it.
 *
 * One height contract: `groundH(p)` is the surface every vehicle, device, road and label stands on.
 * It samples the same nested grids the terrain meshes are built from (80 m region, 20 m workings,
 * 10 m pit / lakes / yard), with the same triangle split, so nothing can float above or sink below
 * the drawn ground.
 */
import raw from "../data/baranj.json";
import world from "../data/world.json";
import type { V2 } from "./geom";

// ---------- the prepared data ----------
type Raw = {
  meta: { credit: string; source: string; prepared: string; datum: number; mappedRoadM: number };
  dem: { x0: number; y0: number; step: number; nx: number; ny: number; b64: string };
  roads: Record<"trunk" | "tertiary" | "street" | "service" | "track", number[][]>;
  rail: number[][]; water: number[][]; rivers: { n: string; pts: number[] }[]; forest: number[][]; residential: number[][];
  spoil: number[][]; quarry: { n: string; pts: number[] }[]; industrial: number[][]; conveyors: number[][]; power: number[][];
  towers: V2[]; cliffs: number[][]; buildings: number[]; places: { n: string; k: string; p: V2 }[];
};
export const DATA = raw as unknown as Raw;
export const CREDIT = DATA.meta.credit;
const Wd = world as unknown as { pit: V2[]; wcl: V2[]; spur: V2[]; rails: { svc: string; pts: V2[] }[] };
export const unflat = (a: number[]): V2[] => { const o: V2[] = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; };

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const smooth = (u: number) => { u = clamp(u); return u * u * (3 - 2 * u); };

// ---------- height grid ----------
const DEM = DATA.dem;
export const EXT = { x0: DEM.x0, y0: DEM.y0, x1: DEM.x0 + (DEM.nx - 1) * DEM.step, y1: DEM.y0 + (DEM.ny - 1) * DEM.step };
const demM = (() => {
  const bin = atob(DEM.b64), n = bin.length / 2, out = new Float32Array(n);
  for (let i = 0; i < n; i++) { let v = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8); if (v > 32767) v -= 65536; out[i] = v / 10; }
  return out;
})();
/** Source height above the 195 m datum, bilinear (used only while composing the surface). */
export function demH(x: number, y: number) {
  const fx = clamp((x - DEM.x0) / DEM.step, 0, DEM.nx - 1.001), fy = clamp((y - DEM.y0) / DEM.step, 0, DEM.ny - 1.001);
  const i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, k = j * DEM.nx + i;
  return (demM[k] * (1 - a) + demM[k + 1] * a) * (1 - b) + (demM[k + DEM.nx] * (1 - a) + demM[k + DEM.nx + 1] * a) * b;
}

// ---------- small tools ----------
/** Smooth value noise, 0..1. */
export function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let tx = x - xi, ty = y - yi; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
  const h = (i: number, j: number) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  return (h(xi, yi) * (1 - tx) + h(xi + 1, yi) * tx) * (1 - ty) + (h(xi, yi + 1) * (1 - tx) + h(xi + 1, yi + 1) * tx) * ty;
}
/** A closed outline with a bounding box and a signed distance (negative inside). */
export class Outline {
  pts: V2[]; x0 = 1e9; y0 = 1e9; x1 = -1e9; y1 = -1e9;
  constructor(pts: V2[]) {
    this.pts = pts;
    pts.forEach((p) => { this.x0 = Math.min(this.x0, p[0]); this.x1 = Math.max(this.x1, p[0]); this.y0 = Math.min(this.y0, p[1]); this.y1 = Math.max(this.y1, p[1]); });
  }
  has(x: number, y: number) {
    if (x < this.x0 || x > this.x1 || y < this.y0 || y > this.y1) return false;
    const P = this.pts; let c = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const xi = P[i][0], yi = P[i][1], xj = P[j][0], yj = P[j][1];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  /** Signed distance to the outline; `far` is returned as soon as the point is further than that from the box. */
  sd(x: number, y: number, far = 1e9) {
    if (x < this.x0 - far || x > this.x1 + far || y < this.y0 - far || y > this.y1 + far) return far;
    const P = this.pts; let best = 1e18;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const ax = P[j][0], ay = P[j][1], dx = P[i][0] - ax, dy = P[i][1] - ay;
      const u = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
      const ex = x - ax - u * dx, ey = y - ay - u * dy, d = ex * ex + ey * ey;
      if (d < best) best = d;
    }
    const d = Math.sqrt(best);
    return this.has(x, y) ? -d : d;
  }
}
/** Closed Catmull-Rom through control points, sampled about every `step` metres: turns a rough trace into a natural outline. */
export function rounded(ctrl: V2[], step = 12, tension = 0.5): V2[] {
  const n = ctrl.length, out: V2[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i + n - 1) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
    const k = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let s = 0; s < k; s++) {
      const t = s / k, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => b + tension * ((c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}
export function lineDist(x: number, y: number, pts: V2[]) {
  let best = 1e18;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], ay = pts[i][1], dx = pts[i + 1][0] - ax, dy = pts[i + 1][1] - ay;
    const u = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
    const ex = x - ax - u * dx, ey = y - ay - u * dy, d = ex * ex + ey * ey;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

// ---------- authored landscape (INDICATIVE outlines, from satellite reference) ----------
/** The flooded old pit: the long main lake and the narrow eastern one, with a dry rib between them. */
export const LAKES = [
  { name: "main", level: -11.5, k: 1, o: new Outline(rounded([[2682, 520], [2785, 562], [2900, 540], [2990, 478], [3052, 360], [3066, 200], [3104, 0], [3150, -205], [3146, -350], [3080, -400], [2990, -366], [2906, -278], [2830, -166], [2754, -32], [2700, 125], [2676, 300], [2672, 430]])) },
  { name: "east", level: -10, k: 0.5, o: new Outline(rounded([[3128, 590], [3176, 606], [3222, 520], [3238, 400], [3236, 290], [3214, 160], [3176, 128], [3156, 250], [3150, 400], [3134, 500]])) },
];
/** The working pit at the south-east edge. */
export const PIT_RIM = new Outline(rounded([[3335, -585], [3470, -400], [3680, -125], [3850, -290], [4010, -480], [4150, -700], [4010, -800], [3840, -895], [3580, -760]], 12, 0.32));
export const PIT_CUT = { rim: 7, lifts: 4, lift: 12, pitch: 36, face: 0.5 };
export const PIT_FLOOR_H = PIT_CUT.rim - PIT_CUT.lifts * PIT_CUT.lift;
/**
 * Metres inside the working pit's rim (negative outside), with the small wander the bench lines carry.
 * The cut is a pure function of this distance, so the ground shader can redraw the benches exactly, per pixel.
 */
export function pitDi(x: number, y: number) {
  const d = PIT_RIM.sd(x, y, 90);
  return d >= 0 ? -d : -d + (noise(x * 0.02, y * 0.02) - 0.5) * 4 * smooth(-d / 20);
}
/** The coal handling plant's black apron, on the east bank of the stream. Level, at the datum. */
export const APRON = new Outline(rounded([[1990, 660], [2040, 730], [2150, 782], [2290, 840], [2362, 800], [2392, 660], [2412, 520], [2440, 392], [2420, 268], [2336, 212], [2250, 226], [2170, 322], [2096, 440], [2036, 548]]));
/** Pale, bare ground of the old workings: the western bench the haul road follows and the ground round the lakes. */
export const PALE = new Outline(rounded([[2380, 470], [2640, 620], [2900, 640], [3110, 660], [3270, 560], [3270, 120], [3200, -200], [3250, -440], [3330, -560], [3250, -640], [3050, -590], [2850, -500], [2650, -290], [2500, -30], [2390, 190]], 20));
/** Woodland masks (the mapped forest polygons in this extract lie elsewhere). */
export const HILL = new Outline(rounded([[2494, 1380], [2629, 1559], [2897, 1657], [3211, 1684], [3525, 1626], [3704, 1492], [3704, 1268], [3592, 1088], [3435, 999], [3211, 1030], [3032, 887], [2808, 887], [2584, 1021], [2485, 1200]], 25));
export const SCRUB = [
  new Outline(rounded([[2410, 870], [2850, 880], [3100, 880], [3170, 720], [3100, 640], [2900, 620], [2720, 610], [2600, 540], [2420, 560]], 25)),
  new Outline(rounded([[3560, 330], [4300, 340], [5100, 160], [5100, -150], [4500, -240], [4300, -60], [3600, 60]], 30)),
  new Outline(rounded([[4850, 800], [5180, 800], [5180, 570], [4880, 560]], 30)),
];
/** Fallow grass east of the workings: few fields. */
export const FALLOW = new Outline([[3300, 1050], [4330, 1700], [5200, 1500], [5200, -500], [4400, -1000], [4330, -830], [4300, -600], [3750, -250], [3300, -200]]);
export const QUARRY = new Outline(Wd.pit.slice(0, -1));
const WCL = new Outline(Wd.wcl.slice(0, -1));
const SPOIL = DATA.spoil.map((s) => new Outline(unflat(s)));
export const VILLAGES = DATA.residential.map((s) => new Outline(unflat(s)));
/** The two settlements that sit between the workings: nothing is dug within reach of them. */
const KEEP = VILLAGES.filter((v) => v.x1 > 3000 && v.x0 < 3600 && v.y1 > -400 && v.y0 < 1000);
/** The stream past the coal handling plant and round the hill (two mapped reaches, joined). */
export const STREAM: V2[] = (() => {
  const near = DATA.rivers.map((r) => unflat(r.pts)).filter((l) => l.some((p) => Math.hypot(p[0] - 2129, p[1] - 883) < 30));
  const north = near.find((l) => l.some((p) => p[1] > 1500)) ?? [], south = near.find((l) => l.some((p) => p[1] < 300)) ?? [];
  const a = Math.hypot(north[0][0] - 2129, north[0][1] - 883) < 30 ? [...north].reverse() : north;
  const b = Math.hypot(south[0][0] - 2129, south[0][1] - 883) < 30 ? south : [...south].reverse();
  return [...a, ...b.slice(1)];
})();
/** A line `off` metres to the right of a polyline's direction of travel. */
export const offsetLine = (pts: V2[], off: number): V2[] => pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] + ((b[1] - a[1]) / L) * off, p[1] - ((b[0] - a[0]) / L) * off] as V2; });
const SPUR_PTS = Wd.spur, RAKE_PTS: V2[] = [...[...Wd.spur].reverse(), ...Wd.rails[0].pts.slice(1)];
/** Where the road tipper is weighed out: a small level pad beside the public road, joined to the apron. */
export const DISPATCH_PAD: V2 = [1946, 571];
/** Centre line of the siding's working strip: the stock side of the spur, from where the loading line starts. */
export const SIDING_BAND: V2[] = offsetLine(SPUR_PTS.slice(4), 70);

/** Height above the water of a pit lake, by distance from its shore (negative = under water): wet shelf, bench, bench. */
function basin(d: number) {
  if (d <= 0) return -Math.min(9, -d * 0.25);
  if (d < 8) return (1.6 * d) / 8;
  if (d < 24) return lerp(1.6, 2.2, (d - 8) / 16);
  if (d < 34) return lerp(2.2, 7.5, smooth((d - 24) / 10));
  if (d < 66) return lerp(7.5, 8.2, (d - 34) / 32);
  if (d < 78) return lerp(8.2, 13.5, smooth((d - 66) / 12));
  return 13.5 + (d - 78) * 0.25;
}

/** What the composed surface is at a point: height, how far it was dug below the source ground, and what covers it. */
export type Surf = { h: number; cut: number; coal: number; pale: number; apron: number };
const S: Surf = { h: 0, cut: 0, coal: 0, pale: 0, apron: 0 };
/** The surface before roads are graded into it. Returns a shared object: read it before calling again. */
export function surface0(x: number, y: number): Surf {
  const g = demH(x, y);
  let h = g, coal = 0, pale = 0, apron = 0;
  if (x > 1700 && x < 4700 && y > -1400 && y < 2000) {
    // nothing is dug close to the two villages between the workings
    let keep = 1;
    for (const v of KEEP) { const d = v.sd(x, y, 70); if (d < 60) keep = Math.min(keep, smooth((d - 8) / 40)); }
    for (const L of LAKES) {
      const d = L.o.sd(x, y, 150);
      if (d >= 140) continue;
      const dd = d > 20 ? d + (noise(x * 0.011, y * 0.011) - 0.5) * 22 * smooth((d - 20) / 30) : d;
      const t = L.level + basin(dd / L.k);
      if (t < h) h = lerp(h, t, keep);
    }
    {
      const P = PIT_CUT, d = PIT_RIM.sd(x, y, 90);
      if (d < 60) {
        if (d > 0) h = lerp(lerp(P.rim, h, smooth(d / 55)), h, 1 - keep);
        else {
          const di = pitDi(x, y), l = di / P.pitch, k = Math.floor(l);
          // an even slope on each face, so a 10 m grid can carry it without stair-stepping
          const lv = Math.min(P.lifts, k + clamp((l - k) / P.face));
          h = Math.min(Math.max(h, P.rim), P.rim - P.lift * lv);
          coal = smooth((di - (P.lifts - 1 + P.face) * P.pitch - 3) / 10);
        }
      }
    }
    {
      const d = APRON.sd(x, y, 110);
      if (d < 100) { h = lerp(0, h, smooth(d / 70)); apron = 1 - smooth((d + 10) / 14); }
      const dd = Math.hypot(x - DISPATCH_PAD[0], y - DISPATCH_PAD[1]);
      if (dd < 150) h = lerp(0, h, smooth((dd - 70) / 70));
    }
    if (PALE.has(x, y) || PIT_RIM.sd(x, y, 70) < 60) pale = 1;
  } else if (x < -1400 && x > -4100 && y > -1100 && y < 1100) {
    // Majri siding and yard tracks: graded level at the datum, as a rail yard is
    const d = Math.min(lineDist(x, y, RAKE_PTS) - 130, lineDist(x, y, SPUR_PTS) - 250);
    if (d < 220) h = lerp(0, h, smooth(d / 220));
  }
  if (x < -2300) {
    // WCL New Majri, to the west: its quarry and spoil heaps, from the mapped outlines (heights illustrative)
    const d = WCL.sd(x, y, 100);
    if (d < 0) { h -= Math.min(46, -d * 0.3); pale = 1; }
    for (const s of SPOIL) { const ds = s.sd(x, y, 60); if (ds < 0) { h += Math.min(38, -ds * 0.42); pale = 0.8; } }
  }
  S.h = h; S.cut = Math.max(0, g - h); S.coal = coal; S.pale = pale; S.apron = apron;
  return S;
}

// ---------- nested grids ----------
/** A road graded into the ground: within `half` metres the ground takes the road's height, then blends back over `blend`. */
export type Grade = { pts: V2[]; hs: number[]; half: number; blend: number };
/** A level patch for a device or a tip: radius r at the height the ground has at its centre, blending out over `blend`. */
export type Pad = { c: V2; r: number; blend: number };
type Box = { x0: number; y0: number; x1: number; y1: number };
/** `pit` (only on the grid that carries the working pit): metres inside the rim, the inward direction (east, north), and how far the plain cut applies (0 where a road or a pad reshapes it). */
export type Grid = Box & { step: number; nx: number; ny: number; h: Float32Array; at: Float32Array[]; pit?: Float32Array[]; holes: Box[] };
const mkGrid = (b: Box, step: number): Grid => {
  const nx = Math.round((b.x1 - b.x0) / step), ny = Math.round((b.y1 - b.y0) / step), n = (nx + 1) * (ny + 1);
  return { ...b, step, nx, ny, h: new Float32Array(n), at: [0, 1, 2, 3].map(() => new Float32Array(n)), holes: [] };
};
/** Sample one channel of a grid with the mesh's own triangle split (diagonal from (i+1, j) to (i, j+1)). */
function tri(g: Grid, a: Float32Array, x: number, y: number) {
  const fx = clamp((x - g.x0) / g.step, 0, g.nx - 1e-6), fy = clamp((y - g.y0) / g.step, 0, g.ny - 1e-6);
  const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, k = j * (g.nx + 1) + i;
  const h00 = a[k], h10 = a[k + 1], h01 = a[k + g.nx + 1], h11 = a[k + g.nx + 2];
  return u + v <= 1 ? h00 + (h10 - h00) * u + (h01 - h00) * v : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
}
const inBox = (b: Box, x: number, y: number) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;

const L0 = mkGrid(EXT, DEM.step);
/** The workings at 20 m, and the three places a camera goes close at 10 m. All boxes sit on the 80 m grid lines. */
const L1 = mkGrid({ x0: 1840, y0: -1360, x1: 4480, y1: 1920 }, 20);
const L2 = [
  mkGrid({ x0: 3280, y0: -960, x1: 4240, y1: -80 }, 8), // active pit: one sample a vertex (no smoothing), so benches are real steps; the shader draws their edges
  mkGrid({ x0: 2640, y0: -480, x1: 3280, y1: 640 }, 10), // lakes
  mkGrid({ x0: 1840, y0: 160, x1: 2480, y1: 880 }, 10), // coal handling yard and the stream
];
L0.holes.push(L1); L1.holes.push(...L2);
{ const n = (L2[0].nx + 1) * (L2[0].ny + 1); L2[0].pit = [0, 1, 2, 3].map(() => new Float32Array(n)); }
export const GRIDS = { L0, L1, L2 };
let built = false;

/** Final ground height. Before `buildTerrain` has run (while routes are being laid out) it is the pre-road surface. */
export function groundH(p: V2): number {
  const x = p[0], y = p[1];
  if (!built) return surface0(x, y).h;
  for (const g of L2) if (inBox(g, x, y)) return tri(g, g.h, x, y);
  if (inBox(L1, x, y)) return tri(L1, L1.h, x, y);
  return tri(L0, L0.h, x, y);
}
/** 0..1: how much loose coal is underfoot (pit floor or the yard apron). Used for the colour of wheel dust. */
export function coalAt(x: number, y: number) {
  if (!built) return 0;
  for (const g of L2) if (inBox(g, x, y)) return Math.max(tri(g, g.at[1], x, y), tri(g, g.at[3], x, y));
  return 0;
}

export function buildTerrain(grades: Grade[], pads: Pad[]) {
  // spatial index of every graded road's sample points
  const CELL = 64, idx = new Map<number, number[]>(), gx: number[] = [], gy: number[] = [], gh: number[] = [], gHalf: number[] = [], gBlend: number[] = [];
  let reach = 0;
  grades.forEach((gr) => {
    reach = Math.max(reach, gr.half + gr.blend);
    for (let i = 0; i < gr.pts.length - 1; i++) {
      const a = gr.pts[i], b = gr.pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5));
      for (let q = 0; q < n; q++) {
        const u = q / n, x = lerp(a[0], b[0], u), y = lerp(a[1], b[1], u), key = Math.floor(x / CELL) * 100003 + Math.floor(y / CELL);
        if (!idx.has(key)) idx.set(key, []);
        idx.get(key)!.push(gx.length);
        gx.push(x); gy.push(y); gh.push(lerp(gr.hs[i], gr.hs[i + 1], u)); gHalf.push(gr.half); gBlend.push(gr.blend);
      }
    }
  });
  const padH = pads.map((p) => surface0(p.c[0], p.c[1]).h);
  const R = Math.ceil(reach / CELL);
  const out = [0, 0, 0, 0, 0, 0];
  const final = (x: number, y: number) => {
    const s = surface0(x, y);
    let h = s.h, pale = s.pale, shaped = 0;
    pads.forEach((p, i) => { const d = Math.hypot(x - p.c[0], y - p.c[1]); if (d < p.r + p.blend) { const u = smooth((d - p.r) / p.blend); h = lerp(padH[i], h, u); shaped = Math.max(shaped, 1 - u); } });
    if (reach > 0) {
      const ci = Math.floor(x / CELL), cj = Math.floor(y / CELL);
      let best = 1e18, bk = -1;
      for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) {
        const l = idx.get(i * 100003 + j);
        if (!l) continue;
        for (const k of l) { const d = (gx[k] - x) ** 2 + (gy[k] - y) ** 2; if (d < best) { best = d; bk = k; } }
      }
      if (bk >= 0) {
        const d = Math.sqrt(best), w = 1 - smooth((d - gHalf[bk]) / gBlend[bk]);
        if (w > 0) { h = lerp(h, gh[bk], w); pale = Math.max(pale, w * 0.8); shaped = Math.max(shaped, w); }
      }
    }
    out[0] = h; out[1] = Math.max(0, demH(x, y) - h); out[2] = s.coal; out[3] = pale; out[4] = s.apron; out[5] = shaped;
  };
  const fill = (g: Grid, parent?: Grid) => {
    for (let j = 0; j <= g.ny; j++) for (let i = 0; i <= g.nx; i++) {
      const k = j * (g.nx + 1) + i, x = g.x0 + i * g.step, y = g.y0 + j * g.step;
      if (parent && (i === 0 || j === 0 || i === g.nx || j === g.ny)) {
        // the rim of a finer patch lies exactly on its parent's surface: no cracks, no T-junction gaps
        g.h[k] = tri(parent, parent.h, x, y);
        for (let c = 0; c < 4; c++) g.at[c][k] = tri(parent, parent.at[c], x, y);
        if (g.pit) { g.pit[0][k] = pitDi(x, y); g.pit[1][k] = 1; }
        continue;
      }
      if (g.pit) {
        // the working pit: the plain cut, one sample a vertex, and what the shader needs to redraw the benches per pixel
        final(x, y);
        g.h[k] = out[0];
        for (let c = 0; c < 4; c++) g.at[c][k] = out[c + 1];
        const di = pitDi(x, y), e = 3;
        let gx = pitDi(x + e, y) - pitDi(x - e, y), gy = pitDi(x, y + e) - pitDi(x, y - e);
        const L = Math.hypot(gx, gy) || 1; gx /= L; gy /= L;
        g.pit[0][k] = di; g.pit[1][k] = gx; g.pit[2][k] = gy; g.pit[3][k] = di > 0 ? 1 - out[5] : 0;
        continue;
      }
      if (g.step <= 10) {
        // the close-up patches take the mean of four samples a vertex: bench faces that run across the grid stop stair-stepping
        const q = g.step / 4, acc = [0, 0, 0, 0, 0];
        for (const [ox, oy] of [[-q, -q], [q, -q], [-q, q], [q, q]]) { final(x + ox, y + oy); for (let c = 0; c < 5; c++) acc[c] += out[c] / 4; }
        g.h[k] = acc[0];
        for (let c = 0; c < 4; c++) g.at[c][k] = acc[c + 1];
        continue;
      }
      final(x, y);
      g.h[k] = out[0];
      for (let c = 0; c < 4; c++) g.at[c][k] = out[c + 1];
    }
  };
  fill(L0); fill(L1, L0); L2.forEach((g) => fill(g, L1));
  built = true;
}

// ---------- land cover (what the ground shader and the tree planter read) ----------
/** Places the scene clears to bare earth (tips, device sites). Filled by lib/geo before the mask is first asked for. */
export const BARE_SITES: { c: V2; r: number }[] = [];
export const LAND = { w: 2048, h: 1299, x0: EXT.x0, y0: EXT.y0, mpp: (EXT.x1 - EXT.x0) / 2048 };
let land: Uint8Array | null = null;
/**
 * RGBA land cover over the whole extent, about 9.6 m a texel, with soft edges so the shader can threshold it crisply:
 * R = water, G = tree canopy, B = bare or built ground (workings, heaps, settlements), A = not farmed.
 */
export function landMask(): Uint8Array {
  if (land) return land;
  const { w, h, x0, y0, mpp } = LAND, n = w * h;
  const ch = [0, 1, 2, 3].map(() => new Float32Array(n));
  const px = (x: number) => (x - x0) / mpp, py = (y: number) => (y - y0) / mpp;
  /** Scanline fill, max-combined. */
  const poly = (c: number, pts: V2[], v = 1) => {
    let a = 1e9, b = -1e9;
    pts.forEach((p) => { a = Math.min(a, p[1]); b = Math.max(b, p[1]); });
    const j0 = Math.max(0, Math.floor(py(a))), j1 = Math.min(h - 1, Math.ceil(py(b)));
    const xs: number[] = [];
    for (let j = j0; j <= j1; j++) {
      const y = y0 + (j + 0.5) * mpp;
      xs.length = 0;
      for (let i = 0, k = pts.length - 1; i < pts.length; k = i++) {
        const p = pts[i], q = pts[k];
        if (p[1] > y !== q[1] > y) xs.push(px(p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0])));
      }
      xs.sort((u, v2) => u - v2);
      for (let s = 0; s + 1 < xs.length; s += 2) {
        const i0 = Math.max(0, Math.round(xs[s])), i1 = Math.min(w - 1, Math.round(xs[s + 1]) - 1);
        for (let i = i0; i <= i1; i++) { const k = j * w + i; if (ch[c][k] < v) ch[c][k] = v; }
      }
    }
  };
  /** A band along a line: full value within `half` metres, fading over `soft`. */
  const line = (c: number, pts: V2[], half: number, soft: number, v = 1) => {
    const r = half + soft;
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s], b = pts[s + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
      const i0 = Math.max(0, Math.floor(px(Math.min(a[0], b[0]) - r))), i1 = Math.min(w - 1, Math.ceil(px(Math.max(a[0], b[0]) + r)));
      const j0 = Math.max(0, Math.floor(py(Math.min(a[1], b[1]) - r))), j1 = Math.min(h - 1, Math.ceil(py(Math.max(a[1], b[1]) + r)));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = x0 + (i + 0.5) * mpp, y = y0 + (j + 0.5) * mpp;
        const u = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / L2);
        const val = v * clamp(0.5 + (half - Math.hypot(x - a[0] - u * dx, y - a[1] - u * dy)) / (2 * soft));
        const k = j * w + i;
        if (ch[c][k] < val) ch[c][k] = val;
      }
    }
  };
  const blur = (c: number, passes: number) => {
    const a = ch[c], t = new Float32Array(n);
    for (let p = 0; p < passes; p++) {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i; t[k] = (a[k - (i > 0 ? 1 : 0)] + 2 * a[k] + a[k + (i < w - 1 ? 1 : 0)]) / 4; }
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i; a[k] = (t[k - (j > 0 ? w : 0)] + 2 * t[k] + t[k + (j < h - 1 ? w : 0)]) / 4; }
    }
  };
  const grow = (o: Outline, m: number): V2[] => { const cx = (o.x0 + o.x1) / 2, cy = (o.y0 + o.y1) / 2; return o.pts.map((p) => { const L = Math.hypot(p[0] - cx, p[1] - cy) || 1; return [p[0] + ((p[0] - cx) / L) * m, p[1] + ((p[1] - cy) / L) * m] as V2; }); };
  const rivers = DATA.rivers.map((r) => ({ n: r.n, pts: unflat(r.pts) }));
  // R: water
  DATA.water.forEach((p) => poly(0, unflat(p)));
  blur(0, 1);
  rivers.forEach((r) => line(0, r.pts, r.n ? 60 : 10, 14));
  line(0, STREAM, 13, 14);
  // G: canopy
  DATA.forest.forEach((p) => poly(1, unflat(p), 0.85));
  poly(1, HILL.pts, 1);
  SCRUB.forEach((s, i) => poly(1, s.pts, i ? 0.42 : 0.3));
  blur(1, 4);
  rivers.forEach((r) => line(1, r.pts, r.n ? 110 : 34, 30, 0.75));
  line(1, STREAM, 40, 30, 0.9);
  // B: bare or built ground
  poly(2, PALE.pts, 1); poly(2, grow(PIT_RIM, 70), 1); poly(2, WCL.pts, 0.9);
  SPOIL.forEach((s) => poly(2, s.pts, 0.8));
  DATA.industrial.forEach((p) => poly(2, unflat(p), 0.6));
  VILLAGES.forEach((v) => poly(2, v.pts, 0.62));
  const disc = (c: V2, r: number): V2[] => Array.from({ length: 24 }, (_, i) => [c[0] + Math.cos((i / 24) * 6.283) * r, c[1] + Math.sin((i / 24) * 6.283) * r] as V2);
  // cleared sites are ragged, half-bare patches, not discs: the shader's noise breaks the rest of the edge up
  const blob = (c: V2, r: number, seed: number): V2[] => Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * 6.283, k = 1 + 0.2 * Math.sin(a * 2 + seed) + 0.14 * Math.sin(a * 3 + seed * 2.3) + 0.1 * Math.sin(a * 5 + seed * 4.1) + 0.06 * Math.sin(a * 9 + seed); return [c[0] + Math.cos(a) * r * k, c[1] + Math.sin(a) * r * k] as V2; });
  void disc;
  BARE_SITES.forEach((s, i) => { poly(2, blob(s.c, s.r * 0.95, i * 1.7 + 1), 0.3); poly(2, blob(s.c, s.r * 0.55, i * 2.9 + 4), 0.46); poly(3, blob(s.c, s.r + 24, i * 1.3 + 2), 1); });
  blur(2, 5);
  // the siding: a band of coal-stained ground on the stock side of the track only
  line(2, SIDING_BAND, 78, 30, 0.5);
  // A: not farmed
  poly(3, grow(QUARRY, 30), 1); poly(3, grow(PIT_RIM, 110), 1); poly(3, WCL.pts, 1); poly(3, FALLOW.pts, 0.72);
  SPOIL.forEach((s) => poly(3, grow(s, 30), 1));
  DATA.industrial.forEach((p) => poly(3, unflat(p), 1));
  DATA.forest.forEach((p) => poly(3, unflat(p), 1));
  VILLAGES.forEach((v) => poly(3, grow(v, 14), 1));
  DATA.water.forEach((p) => poly(3, unflat(p)));
  poly(3, grow(APRON, 60), 1);
  blur(3, 2);
  rivers.forEach((r) => line(3, r.pts, r.n ? 90 : 26, 16));
  line(3, STREAM, 30, 16);
  line(3, SIDING_BAND, 112, 34);
  line(3, SPUR_PTS, 40, 24);
  line(3, RAKE_PTS, 60, 30);
  const out = new Uint8Array(n * 4);
  // texture row 0 is the south edge; the shader maps v from world north
  for (let k = 0; k < n; k++) for (let c = 0; c < 4; c++) out[k * 4 + c] = Math.round(255 * clamp(ch[c][k]));
  land = out;
  return out;
}
/** Land cover at a point (nearest texel), each 0..1: [water, canopy, bare, notFarmed]. */
export function landAt(x: number, y: number, c: 0 | 1 | 2 | 3) {
  const m = landMask();
  const i = clamp(Math.floor((x - LAND.x0) / LAND.mpp), 0, LAND.w - 1), j = clamp(Math.floor((y - LAND.y0) / LAND.mpp), 0, LAND.h - 1);
  return m[(j * LAND.w + i) * 4 + c] / 255;
}
