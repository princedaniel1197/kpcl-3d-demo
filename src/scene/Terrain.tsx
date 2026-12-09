"use client";
/**
 * The land: real terrain, water, farms, villages, roads and rail from the prepared map data
 * (lib/terrainData), with the workings cut into it. Everything here is built once.
 *
 * Draw calls: region mesh, workings mesh, mapped roads, haul roads, rail (3), buildings, lamps,
 * trees (3), scrub, dumps, stock, conveyors, pylons, wires, lease line.
 */
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { DUMP_C, MAPPED, MAST_AT, PIT, RAKE, ROAD, ROAD_DRAWN, SIDE_TRACK, SPUR, TETHER_AT, THIEF, THIEF_TRACK, W, WASTE, groundH, type V2 } from "../lib/geo";
import { rng } from "../lib/geom";
import { BAYS, BAY_OFF, DISPATCH, FIBRE, GATEWAY } from "../lib/anchors";
import { APRON, DATA, EXT, GRIDS, LAKES, PALE, PIT_RIM, SIDING_BAND, STREAM, coalAt, landAt, noise, unflat, type Grid } from "../lib/terrainData";
import { useQuality } from "../lib/quality";
import { clock } from "../lib/story";
import { C } from "./kit";
import { U, terrain } from "./mat";

// ---------- ground ----------
/** One grid as triangles, leaving out the cells a finer patch covers. `skirt` carries the outer edge far out into the haze. */
function gridGeometry(g: Grid, skirt = false) {
  const xs: number[] = [], ys: number[] = [];
  const RING = [600, 2600, 9000, 26000, 70000];
  if (skirt) for (let k = RING.length - 1; k >= 0; k--) { xs.push(g.x0 - RING[k]); ys.push(g.y0 - RING[k]); }
  for (let i = 0; i <= g.nx; i++) xs.push(g.x0 + i * g.step);
  for (let j = 0; j <= g.ny; j++) ys.push(g.y0 + j * g.step);
  if (skirt) for (let k = 0; k < RING.length; k++) { xs.push(g.x1 + RING[k]); ys.push(g.y1 + RING[k]); }
  const NX = xs.length, NY = ys.length, pad = skirt ? RING.length : 0;
  const pos = new Float32Array(NX * NY * 3), nor = new Float32Array(NX * NY * 3), surf = new Float32Array(NX * NY * 4), wet = new Float32Array(NX * NY), pit = new Float32Array(NX * NY * 4);
  const e = g.step;
  for (let J = 0; J < NY; J++)
    for (let I = 0; I < NX; I++) {
      const k = J * NX + I, x = xs[I], y = ys[J];
      const i = Math.max(0, Math.min(g.nx, I - pad)), j = Math.max(0, Math.min(g.ny, J - pad)), gk = j * (g.nx + 1) + i;
      // beyond the data the land carries on at the edge's height, easing to the datum
      const out = Math.max(g.x0 - x, x - g.x1, g.y0 - y, y - g.y1, 0), fade = 1 / (1 + out / 6000);
      let h = g.h[gk] * fade, nx = 0, ny = 1, nz = 0, w = -50;
      if (!out) {
        nx = -(groundH([x + e, y]) - groundH([x - e, y])) / (2 * e); nz = (groundH([x, y + e]) - groundH([x, y - e])) / (2 * e);
        const L = Math.hypot(nx, 1, nz); nx /= L; ny = 1 / L; nz /= L;
        // a pit lake's surface: the bed is drawn level at the water line and carries its depth to the shader
        for (const lk of LAKES) {
          if (x < lk.o.x0 - 40 || x > lk.o.x1 + 40 || y < lk.o.y0 - 40 || y > lk.o.y1 + 40) continue;
          const d = lk.o.sd(x, y, 60);
          if (d < 40) { w = lk.level - h; if (w > 0 && d < 0) { h = lk.level; nx = 0; ny = 1; nz = 0; } else w = Math.min(w, 0); }
        }
      }
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = -y;
      nor[k * 3] = nx; nor[k * 3 + 1] = ny; nor[k * 3 + 2] = nz;
      for (let c = 0; c < 4; c++) surf[k * 4 + c] = out ? 0 : g.at[c][gk];
      if (g.pit) for (let c = 0; c < 4; c++) pit[k * 4 + c] = g.pit[c][gk]; else { pit[k * 4] = -100; pit[k * 4 + 1] = 1; }
      wet[k] = w;
    }
  const idx: number[] = [];
  for (let J = 0; J < NY - 1; J++)
    for (let I = 0; I < NX - 1; I++) {
      const cx = (xs[I] + xs[I + 1]) / 2, cy = (ys[J] + ys[J + 1]) / 2;
      if (g.holes.some((b) => cx > b.x0 && cx < b.x1 && cy > b.y0 && cy < b.y1)) continue;
      const k = J * NX + I;
      idx.push(k, k + 1, k + NX, k + 1, k + NX + 1, k + NX);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  geo.setAttribute("aSurf", new THREE.BufferAttribute(surf, 4));
  geo.setAttribute("aWet", new THREE.BufferAttribute(wet, 1));
  geo.setAttribute("aPit", new THREE.BufferAttribute(pit, 4));
  geo.setIndex(idx);
  return geo;
}

function Ground() {
  const geo = useMemo(() => ({ region: gridGeometry(GRIDS.L0, true), works: mergeGeometries([gridGeometry(GRIDS.L1), ...GRIDS.L2.map((g) => gridGeometry(g))], false)! }), []);
  const mat = useMemo(() => terrain("land"), []);
  return (
    <group>
      <mesh geometry={geo.region} material={mat} renderOrder={-5} receiveShadow frustumCulled={false} />
      <mesh geometry={geo.works} material={mat} renderOrder={-5} receiveShadow castShadow />
    </group>
  );
}

// ---------- heaps: spoil dumps, tipped loads, coal stock ----------
type Spine = { pts: V2[]; h: number | number[]; slope?: number; cap?: number; terrace?: number };
/**
 * Loose material lying at its angle of repose. Height falls away from each spine (a point, a line or a bent line)
 * at `slope`; `cap` flattens the top (a dump that trucks drive on), `terrace` builds it in lifts with a bench between,
 * and noise roughens the outline and the faces the way rain and tipping do. Points are (x, north); the mesh comes
 * back as (x, up, -north) standing on `base`. uv = (distance round the heap, height), for the heap shaders.
 */
export function pile(spines: Spine[], opts: { step?: number; seed?: number; base?: (x: number, y: number) => number; lump?: number; erode?: number; ns?: number } = {}) {
  const step = opts.step ?? 4, seed = opts.seed ?? 1, lump = opts.lump ?? 0.16, erode = opts.erode ?? 0.12, base = opts.base ?? (() => 0), ns = opts.ns ?? 1; // ns > 1: a small heap, with its roughness scaled down to match
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  spines.forEach((sp) => {
    const hm = Math.max(...(Array.isArray(sp.h) ? sp.h : [sp.h])), reach = (hm / (sp.slope ?? 0.72)) * 1.35 + step * 2;
    sp.pts.forEach((p) => { x0 = Math.min(x0, p[0] - reach); x1 = Math.max(x1, p[0] + reach); y0 = Math.min(y0, p[1] - reach); y1 = Math.max(y1, p[1] + reach); });
  });
  const nx = Math.ceil((x1 - x0) / step), ny = Math.ceil((y1 - y0) / step);
  const H = new Float32Array((nx + 1) * (ny + 1));
  const height = (x: number, y: number) => {
    let best = -2;
    // the outline and the faces wander: a heap is never a ruled cone
    const wob = (noise(x * 0.021 * ns + seed * 3.1, y * 0.021 * ns + seed) - 0.5) * 2, fineN = noise(x * 0.13 * ns + seed, y * 0.13 * ns - seed * 2) - 0.5;
    for (const sp of spines) {
      const P = sp.pts, hs = sp.h, slope = sp.slope ?? 0.72;
      let bd = 1e18, bh = 0;
      for (let i = 0; i < Math.max(1, P.length - 1); i++) {
        const a = P[i], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1];
        const u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        const d = (x - a[0] - u * dx) ** 2 + (y - a[1] - u * dy) ** 2;
        if (d < bd) { bd = d; bh = Array.isArray(hs) ? hs[i] + (hs[Math.min(hs.length - 1, i + 1)] - hs[i]) * u : hs; }
      }
      const d = Math.sqrt(bd) * (1 + erode * wob) + (fineN * erode * 6) / ns;
      let h = bh - slope * d;
      if (h <= 0) { if (h > best) best = h; continue; } // kept (negative) outside the heap, so its outline is a smooth line and not the grid's
      h = bh - Math.sqrt((slope * d) ** 2 + (bh * 0.08) ** 2) + bh * 0.08; // rounded crest
      if (sp.cap != null) h = Math.min(h, sp.cap * (1 + 0.03 * wob));
      if (sp.terrace) { const L = sp.terrace, k = Math.floor(h / L), r = h / L - k; h = (k + Math.min(1, r * 1.9)) * L; }
      h *= 1 + lump * fineN;
      if (h > best) best = h;
    }
    return best;
  };
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) H[j * (nx + 1) + i] = height(x0 + i * step, y0 + j * step);
  const id = new Int32Array((nx + 1) * (ny + 1)).fill(-1);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const vert = (i: number, j: number) => {
    const k = j * (nx + 1) + i;
    if (id[k] >= 0) return id[k];
    const x = x0 + i * step, y = y0 + j * step, h = H[k];
    id[k] = pos.length / 3;
    pos.push(x, base(x, y) + Math.max(h, -2) / (h < 0 ? ns : 1), -y);
    uv.push((x + y) * 0.7, Math.max(0, h));
    return id[k];
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * (nx + 1) + i;
    if (H[k] <= 0 && H[k + 1] <= 0 && H[k + nx + 1] <= 0 && H[k + nx + 2] <= 0) continue;
    const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1);
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------- fresh overburden dumps beyond the working pit (INDICATIVE positions; built in lifts, flat on top, faces cut by rain) ----------
export const DUMPS: { p: V2; r: number; h: number; sx: number; rot: number; seed: number }[] = [
  { p: [4140, -1100], r: 140, h: 26, sx: 1.45, rot: -0.9, seed: 3 },
  { p: [4630, -690], r: 170, h: 30, sx: 1.35, rot: 0.5, seed: 8 },
  { p: [4350, -1010], r: 96, h: 16, sx: 1.3, rot: 0.3, seed: 13 },
];
function dumpGeometry(d: (typeof DUMPS)[number]) {
  // a spine along the heap's long axis, bent a little; the top is capped where the dumpers run, in lifts of about 12 m
  const c = Math.cos(d.rot), s = Math.sin(d.rot), half = d.r * (d.sx - 0.55), slope = 0.6, crest = d.r * 0.8 * slope;
  const sp = [-1, -0.35, 0.3, 1].map((u, i) => [d.p[0] + c * u * half - s * (i % 2 ? 0.16 : -0.1) * d.r, d.p[1] + s * u * half + c * (i % 2 ? 0.16 : -0.1) * d.r] as V2);
  return pile([{ pts: sp, h: crest, slope, cap: d.h, terrace: d.h > 20 ? d.h / 2 : undefined }], { step: 10, seed: d.seed, base: (x, y) => groundH([x, y]), lump: 0.05, erode: 0.2 });
}
function Dumps() {
  const geo = useMemo(() => mergeGeometries(DUMPS.map(dumpGeometry), false)!, []);
  const mat = useMemo(() => terrain("dump"), []);
  return <mesh geometry={geo} material={mat} castShadow receiveShadow />;
}

// ---------- roads & rail ----------
/**
 * Strip along a polyline with uv (u across, v along). With `hs` it takes the path's own heights (a graded
 * road, flat across); without, each edge is laid on the ground under it.
 */
export function strip(pts: V2[], width: number, lift: number, hs?: number[], color?: THREE.Color | ((i: number) => THREE.Color)) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], col: number[] = [];
  let run = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const L = Math.hypot(dx, dy) || 1;
    dx /= L; dy /= L;
    if (i) run += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const nx = (-dy * width) / 2, ny = (dx * width) / 2;
    const l: V2 = [pts[i][0] + nx, pts[i][1] + ny], r: V2 = [pts[i][0] - nx, pts[i][1] - ny];
    const hc = hs ? hs[i] : groundH(pts[i]);
    pos.push(l[0], (hs ? hc : Math.max(hc - 0.4, groundH(l))) + lift, -l[1], r[0], (hs ? hc : Math.max(hc - 0.4, groundH(r))) + lift, -r[1]);
    uv.push(0, run / width, 1, run / width);
    if (color) { const c = typeof color === "function" ? color(i) : color; col.push(c.r, c.g, c.b, c.r, c.g, c.b); }
    if (i < n - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  if (color) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** Kept for the system layer: ribbon at a path's own heights. */
export const drape = (pts: V2[], hs: number[], width: number, lift: number) => strip(pts, width, lift, hs);
/** Break long segments so a draped line follows the land between its mapped vertices. */
export function dense(pts: V2[], step = 32): V2[] {
  const out: V2[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Wheel-worn turning loops on the pit floor, off the first stretch of the haul road. Only the parts on coal are kept. */
const FLOOR_TRACKS: V2[][] = [
  [[160, -6], [118, -34], [74, -44], [40, -30], [22, -12]],
  [[190, 8], [140, 38], [92, 54], [52, 46], [30, 26]],
  [[230, -8], [196, -42], [150, -62], [108, -58], [84, -40]],
].map((l) => {
  const c = new THREE.CatmullRomCurve3(l.map(([d, off]) => { const p = PIT.at(d, off); return new THREE.Vector3(p.x, 0, p.y); }));
  return c.getSpacedPoints(26).map((v) => [v.x, v.z] as V2).filter((p) => coalAt(p[0], p[1]) > 0.6);
}).filter((l) => l.length > 6);
/** Mapped roads by class: width (m) and colour. NH930's two carriageways are mapped separately, so each is drawn once. */
const ROAD_CLASS: Record<string, [number, string]> = { trunk: [13, "#63615f"], tertiary: [10, "#8b8376"], street: [5.5, "#b2a487"], service: [5.5, "#ab9f88"], track: [4.5, "#b8a886"] };
const decal = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
function Roads() {
  const g = useMemo(() => {
    const col = new THREE.Color();
    const mapped = mergeGeometries(
      (Object.keys(ROAD_CLASS) as (keyof typeof DATA.roads)[]).flatMap((k) => DATA.roads[k].map((l) => strip(dense(unflat(l)), ROAD_CLASS[k][0], k === "trunk" ? 0.8 : 0.6, undefined, col.set(ROAD_CLASS[k][1]).clone()))),
      false,
    )!;
    const haul = mergeGeometries([
      // the haul road: pale spoil on the benches, dark and dusty where it crosses the coal floor
      strip(PIT.pts, 50, 1.4, PIT.hs!, (i) => new THREE.Color("#d2c6a6").lerp(new THREE.Color("#5d564d"), coalAt(PIT.pts[i][0], PIT.pts[i][1]))),
      // where loaded tippers turn and back up to the face
      ...FLOOR_TRACKS.map((t) => strip(t, 15, 1.15, undefined, new THREE.Color("#4f4942"))),
      strip(WASTE.pts.slice(Math.floor(WASTE.pts.length * 0.52)), 34, 1.3, WASTE.hs!.slice(Math.floor(WASTE.pts.length * 0.52)), new THREE.Color("#cdbf9c")),
      // the traced road to the siding, drawn to its mapped end at the ILMS point, and the short lead from the yard
      strip(dense(ROAD_DRAWN, 16), 30, 1.3, undefined, new THREE.Color("#9d968a")),
      strip(dense(THIEF_TRACK, 14), 26, 1.1, undefined, new THREE.Color("#c2b494")),
    ], false)!;
    return { mapped, haul };
  }, []);
  const m = useMemo(() => ({ mapped: terrain("road", { vertexColors: true, ...decal }), haul: terrain("road", { vertexColors: true, ...decal }) }), []);
  return (
    <group>
      <mesh geometry={g.mapped} material={m.mapped} receiveShadow renderOrder={1} />
      <mesh geometry={g.haul} material={m.haul} receiveShadow renderOrder={2} />
    </group>
  );
}

/** A raised ballast bed: a flat top with uv for the sleepers and rails, and two banks down to the ground. */
function bed(pts: V2[], top: number, foot: number, lift: number) {
  const tp = strip(pts, top, lift, pts.map((p) => groundH(p)));
  const pos: number[] = [], idx: number[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
    const h = groundH(pts[i]);
    for (const s of [1, -1]) {
      const ex = pts[i][0] - dy * s * top / 2, ey = pts[i][1] + dx * s * top / 2, fx = pts[i][0] - dy * s * foot / 2, fy = pts[i][1] + dx * s * foot / 2;
      pos.push(ex, h + lift, -ey, fx, Math.min(h, groundH([fx, fy])) - 0.5, -fy);
    }
    if (i < n - 1) { const k = i * 4; idx.push(k, k + 4, k + 1, k + 1, k + 4, k + 5, k + 2, k + 3, k + 6, k + 3, k + 7, k + 6); }
  }
  const sides = new THREE.BufferGeometry();
  sides.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  sides.setIndex(idx);
  sides.computeVertexNormals();
  return { top: tp, sides };
}
function Rails() {
  const g = useMemo(() => {
    const rake = dense(RAKE.pts, 20);
    const near = (p: V2) => rake.some((q) => Math.abs(q[0] - p[0]) < 5 && Math.abs(q[1] - p[1]) < 5);
    // the rake's own track (the KECM spur and the yard road it runs out on) is drawn at wagon scale; skip its mapped twin
    const others = DATA.rail.map(unflat).filter((l) => l.filter(near).length / l.length < 0.7);
    return {
      ...bed(rake, 17, 27, 2),
      others: mergeGeometries(others.map((l) => strip(dense(l, 28), 7, 0.7)), false)!,
      // the siding's working strip: a band of coal-stained ground along the stock side of the track
      apron: strip(dense(SIDING_BAND, 24), 150, 0.5),
    };
  }, []);
  const m = useMemo(() => ({
    top: terrain("track", { color: "#77726a" }),
    sides: terrain("pad", { color: "#6e6962" }),
    others: terrain("track", { color: "#7d776d", ...decal }, { SOFT_EDGE: "1" }),
    apron: terrain("stained", { ...decal }),
  }), []);
  return (
    <group>
      {/* coal-dust apron of the siding */}
      <mesh geometry={g.apron} material={m.apron} receiveShadow renderOrder={1} />
      <mesh geometry={g.others} material={m.others} receiveShadow renderOrder={2} />
      <mesh geometry={g.sides} material={m.sides} receiveShadow />
      <mesh geometry={g.top} material={m.top} receiveShadow />
    </group>
  );
}

// ---------- trees, scrub & villages (instanced, seeded) ----------
const fill = (im: THREE.InstancedMesh | null, items: { m: THREE.Matrix4; c?: THREE.Color }[]) => {
  if (!im) return;
  items.forEach((it, i) => { im.setMatrixAt(i, it.m); if (it.c) im.setColorAt(i, it.c); });
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
};
/** Coarse occupancy of everything that must stay clear of trees: roads, rail, routes, yards. */
const occupied = (() => {
  const cell = 16, nx = Math.ceil((EXT.x1 - EXT.x0) / cell), ny = Math.ceil((EXT.y1 - EXT.y0) / cell);
  let g: Uint8Array | null = null;
  const make = () => {
    const a = new Uint8Array(nx * ny);
    const mark = (pts: V2[], r: number) => {
      const k = Math.ceil(r / cell);
      dense(pts, 12).forEach((p) => {
        const ci = Math.floor((p[0] - EXT.x0) / cell), cj = Math.floor((p[1] - EXT.y0) / cell);
        for (let j = cj - k; j <= cj + k; j++) for (let i = ci - k; i <= ci + k; i++) if (i >= 0 && j >= 0 && i < nx && j < ny) a[j * nx + i] = 1;
      });
    };
    (["trunk", "tertiary", "street", "service"] as const).forEach((c) => DATA.roads[c].forEach((l) => mark(unflat(l), c === "trunk" ? 22 : 14)));
    DATA.rail.forEach((l) => mark(unflat(l), 16));
    [PIT.pts, WASTE.pts, THIEF.pts].forEach((l) => mark(l, 44));
    [ROAD.pts, MAPPED, SIDE_TRACK].forEach((l) => mark(l, 30));
    mark(RAKE.pts, 30);
    DATA.power.forEach((l) => mark(unflat(l), 12));
    return a;
  };
  return (p: V2) => {
    g ??= make();
    const i = Math.floor((p[0] - EXT.x0) / cell), j = Math.floor((p[1] - EXT.y0) / cell);
    return i < 0 || j < 0 || i >= nx || j >= ny || g[j * nx + i] === 1;
  };
})();
function Vegetation() {
  const { trunks, crowns, extra, scrub } = useMemo(() => {
    const r = rng(7);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const trunks: { m: THREE.Matrix4 }[] = [], crowns: { m: THREE.Matrix4; c: THREE.Color }[] = [], extra: { m: THREE.Matrix4; c: THREE.Color; t: number }[] = [], scrub: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    const sites: [V2, number][] = [[DUMP_C, 190], [MAST_AT, 80], [TETHER_AT, 80], [FIBRE.look, 130], [GATEWAY, 30], [DISPATCH.at, 120], ...DUMPS.map((d) => [d.p, d.r * d.sx * 1.1] as [V2, number])];
    const clear = (p: V2, margin = 0) =>
      !occupied(p) && landAt(p[0], p[1], 0) < 0.3 && APRON.sd(p[0], p[1], 60) > 34 + margin && PIT_RIM.sd(p[0], p[1], 60) > 26 + margin &&
      !LAKES.some((l) => l.o.sd(p[0], p[1], 120) < 92) && !sites.some(([c, rr]) => Math.hypot(p[0] - c[0], p[1] - c[1]) < rr) &&
      !(SPUR.pts.some((s) => Math.abs(s[0] - p[0]) < 420 && Math.abs(s[1] - p[1]) < 330)) && !(PALE.has(p[0], p[1]) && ((p[0] * 7.3 + p[1] * 3.1) % 10 + 10) % 10 < 8.6);
    const inter = ["#35523a", "#2f4a34", "#3d5a3c", "#44603f"], edge = ["#566b47", "#627347", "#4e6845", "#6f7a4c", "#5b7049"];
    const tree = (p: V2, dense01: number) => {
      const s = 0.6 + r() * 0.75, gh = groundH(p);
      m.compose(new THREE.Vector3(p[0], gh + 5 * s, -p[1]), q.identity(), new THREE.Vector3(s, s, s));
      trunks.push({ m: m.clone() });
      const pal = dense01 > 0.7 ? inter : edge;
      const base = new THREE.Color(pal[Math.floor(r() * pal.length)]).offsetHSL((r() - 0.5) * 0.03, (r() - 0.5) * 0.06, (r() - 0.5) * 0.06);
      const blobs = 1 + (r() < 0.62 ? 1 : 0) + (r() < 0.12 ? 1 : 0);
      for (let b = 0; b < blobs; b++) {
        q.setFromEuler(e.set(r() * 3, r() * 6, r() * 3));
        const bs = s * (b ? 0.55 + r() * 0.3 : 1);
        m.compose(new THREE.Vector3(p[0] + (b ? (r() - 0.5) * 13 * s : 0), gh + (b ? 12 + r() * 6 : 15) * s, -p[1] + (b ? (r() - 0.5) * 13 * s : 0)), q, new THREE.Vector3(bs, bs * (0.78 + r() * 0.3), bs));
        if (b) extra.push({ m: m.clone(), c: base.clone().offsetHSL(0, 0, 0.03), t: trunks.length - 1 });
        else crowns.push({ m: m.clone(), c: base.clone() });
      }
    };
    // the stream past the yard and round the hill is lined with trees
    for (let i = 0; i < STREAM.length - 1; i++) {
      const a = STREAM[i], b = STREAM[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (a[0] < 1300 || a[0] > 3500) continue;
      for (let s = 0; s < L; s += 13) for (const side of [-1, 1]) {
        if (r() > 0.62) continue;
        const o = side * (19 + r() * 34), p: V2 = [a[0] + ((b[0] - a[0]) * s) / L - ((b[1] - a[1]) / L) * o, a[1] + ((b[1] - a[1]) * s) / L + ((b[0] - a[0]) / L) * o];
        if (clear(p, -8)) tree(p, 0.8);
      }
    }
    const banked = trunks.length;
    // where the canopy mask says so: thick on the hill, thinner in scrub and along water. Near the mine first.
    const zones: { box: [number, number, number, number]; tries: number; cap: number }[] = [
      { box: [1500, -1700, 5400, 2300], tries: 26000, cap: banked + 1750 },
      { box: [-4500, -2600, 1500, 2600], tries: 16000, cap: banked + 2350 },
      { box: [EXT.x0, EXT.y0, EXT.x1, EXT.y1], tries: 16000, cap: banked + 2850 },
    ];
    zones.forEach((z) => {
      for (let t = 0; t < z.tries && trunks.length < z.cap; t++) {
        const p: V2 = [z.box[0] + r() * (z.box[2] - z.box[0]), z.box[1] + r() * (z.box[3] - z.box[1])];
        const can = landAt(p[0], p[1], 1);
        // field-edge and roadside trees are few and scattered; canopy fills in by its density
        if (r() > Math.max(0.035, can * can * 1.25) || !clear(p)) continue;
        tree(p, can);
        if (can < 0.3 && r() < 0.4) { const p2: V2 = [p[0] + (r() - 0.5) * 60, p[1] + (r() - 0.5) * 60]; if (clear(p2)) tree(p2, can); }
      }
    });
    const dry = ["#8f8f5e", "#9c9668", "#7f8a58", "#a59b70", "#74845a"];
    let tries = 0;
    while (scrub.length < 2000 && tries < 60000) {
      tries++;
      const p: V2 = [-6500 + r() * 14500, -4600 + r() * 9000];
      if (!clear(p, -12) || (landAt(p[0], p[1], 3) < 0.4 && r() < 0.85)) continue;
      const s = 0.5 + r() * 1.0;
      q.setFromEuler(e.set(0, r() * 6, 0));
      m.compose(new THREE.Vector3(p[0], groundH(p) + 1.6 * s, -p[1]), q, new THREE.Vector3(s * (1 + r()), s * 0.6, s * (1 + r())));
      scrub.push({ m: m.clone(), c: new THREE.Color(dry[Math.floor(r() * dry.length)]).offsetHSL(0, 0, (r() - 0.5) * 0.08) });
    }
    return { trunks, crowns, extra, scrub };
  }, []);
  // lower quality levels simply draw fewer of the same instances (near the mine first, then in a random order)
  const g = useRef<THREE.Group>(null);
  const { set } = useQuality();
  useEffect(() => {
    g.current?.children.forEach((c, i) => {
      const im = c as THREE.InstancedMesh;
      // trunk, main crown and side blobs of a tree go together: keep the first share of trees
      const keep = Math.max(1, Math.floor(trunks.length * Math.min(1, set.trees + 0.1)));
      const side = extra.findIndex((x) => x.t >= keep);
      im.count = i < 2 ? keep : i === 2 ? (side < 0 ? extra.length : Math.max(1, side)) : Math.max(1, Math.floor(scrub.length * set.trees * set.trees));
    });
  }, [set.trees, trunks, crowns, extra, scrub]);
  return (
    <group ref={g}>
      <instancedMesh args={[undefined, undefined, trunks.length]} frustumCulled={false} ref={(im) => fill(im, trunks)}>
        <cylinderGeometry args={[1.0, 1.6, 10, 3, 1, true]} />
        <meshLambertMaterial color="#6f5f4c" />
      </instancedMesh>
      <instancedMesh args={[undefined, undefined, crowns.length]} frustumCulled={false} castShadow receiveShadow ref={(im) => fill(im, crowns)}>
        <icosahedronGeometry args={[9, 0]} />
        <meshLambertMaterial flatShading />
      </instancedMesh>
      <instancedMesh args={[undefined, undefined, extra.length]} frustumCulled={false} receiveShadow ref={(im) => fill(im, extra)}>
        <icosahedronGeometry args={[9, 0]} />
        <meshLambertMaterial flatShading />
      </instancedMesh>
      <instancedMesh args={[undefined, undefined, scrub.length]} frustumCulled={false} ref={(im) => fill(im, scrub)}>
        <icosahedronGeometry args={[4.4, 0]} />
        <meshLambertMaterial flatShading />
      </instancedMesh>
    </group>
  );
}

/** One house: four walls and a flat roof (10 triangles). The roof takes the instance colour; walls are a pale wash of it. */
const HOUSE = (() => {
  const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0).toNonIndexed();
  // drop the floor
  const p = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute;
  const pos: number[] = [], nor: number[] = [];
  for (let i = 0; i < p.count; i += 3) { if (n.getY(i) < -0.5) continue; for (let k = i; k < i + 3; k++) { pos.push(p.getX(k), p.getY(k), p.getZ(k)); nor.push(n.getX(k), n.getY(k), n.getZ(k)); } }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  return out;
})();
const houseMat = (() => {
  const m = new THREE.MeshLambertMaterial();
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <color_vertex>", "#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\n if (normal.y < .5) vColor.rgb = mix(vColor.rgb, vec3(.80, .76, .68), .82);\n#endif");
  };
  m.customProgramCacheKey = () => "house";
  return m;
})();
const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.4, 1.5), toneMapped: false });
/** Mapped building footprints as boxes, plus seeded houses inside mapped residential areas that have few footprints. */
function Villages() {
  const { houses, lamps } = useMemo(() => {
    const r = rng(42);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const houses: { m: THREE.Matrix4; c: THREE.Color }[] = [], lamps: { m: THREE.Matrix4 }[] = [];
    const roofs = ["#b9a58a", "#c4b59a", "#a9aba8", "#8f9aa6", "#b08a72", "#c9c2b2", "#9aa3a0", "#bfae8c", "#a78f78", "#7f95ad"];
    const B = DATA.buildings;
    for (let i = 0; i < B.length; i += 7) {
      const x = B[i], y = B[i + 1], w = B[i + 2], d = B[i + 3], ang = (B[i + 4] * Math.PI) / 180, h = B[i + 5];
      const gh = groundH([x, y]);
      q.setFromEuler(e.set(0, ang, 0));
      m.compose(new THREE.Vector3(x, gh - 0.4, -y), q, new THREE.Vector3(w, h + 0.4, d));
      houses.push({ m: m.clone(), c: new THREE.Color(roofs[Math.floor(r() * roofs.length)]).offsetHSL(0, 0, (r() - 0.5) * 0.06) });
      if (r() < 0.22 && Math.hypot(x - 1500, y) < 6500) {
        m.compose(new THREE.Vector3(x + Math.cos(ang) * (w / 2 + 0.3), gh + h * 0.55, -y - Math.sin(ang) * (w / 2 + 0.3)), q, new THREE.Vector3(0.5, 1.6, 2.2));
        lamps.push({ m: m.clone() });
      }
    }
    return { houses, lamps };
  }, []);
  const lit = useRef<THREE.InstancedMesh>(null);
  useFrame(() => { if (lit.current) lit.current.visible = clock.night > 0.35; });
  return (
    <group>
      <instancedMesh args={[HOUSE, houseMat, houses.length]} frustumCulled={false} castShadow receiveShadow ref={(im) => fill(im, houses)} />
      <instancedMesh args={[undefined, lampMat, lamps.length]} frustumCulled={false} ref={(im) => { fill(im, lamps); lit.current = im; }} visible={false}>
        <boxGeometry args={[1, 1, 1]} />
      </instancedMesh>
    </group>
  );
}

/**
 * Coal stock at the siding: one stockpile in each numbered bay (lib/anchors BAYS), between the track and the truck
 * road. The bays' concrete walls belong to the build tour; the piles sit where the walls put them in both talks.
 * A gap is left where trucks come in and tip (the gate and the two scales are just south of it).
 */
const BAY_H = [13, 14, 12, 9, 14, 15, 13];
function Stockyard() {
  const geo = useMemo(() => pile(BAYS.map((b, i) => {
    const m = (b.d0 + b.d1) / 2, h = BAY_H[i % BAY_H.length];
    const pts = [-10, 0, 10].map((k, j) => { const p = SPUR.at(m + k, BAY_OFF + (j === 1 ? 2 : -1)); return [p.x, p.y] as V2; });
    return { pts, h: [h - 1.5, h, h - 1], slope: 0.72 };
  }), { step: 4.2, seed: 77, base: () => 0.5, lump: 0.14, erode: 0.1 }), []);
  const mat = useMemo(() => terrain("coal"), []);
  return <mesh geometry={geo} material={mat} castShadow receiveShadow />;
}

// ---------- WCL conveyors, pylons and wires (all mapped) ----------
/** A transmission tower, simply: a tapering lattice leg and two cross-arms. */
const PYLON = mergeGeometries([
  new THREE.CylinderGeometry(0.7, 3.4, 34, 4, 1, true).translate(0, 17, 0),
  new THREE.BoxGeometry(1, 0.9, 17).translate(0, 30, 0),
], false)!;
function Infrastructure() {
  const g = useMemo(() => {
    const boxes: THREE.BufferGeometry[] = [];
    DATA.conveyors.map(unflat).forEach((l) => {
      for (let i = 0; i < l.length - 1; i++) {
        const a = l[i], b = l[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const bx = new THREE.BoxGeometry(L, 3, 5);
        bx.rotateY(Math.atan2(b[1] - a[1], b[0] - a[0]));
        bx.translate((a[0] + b[0]) / 2, groundH([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) + 9, -(a[1] + b[1]) / 2);
        boxes.push(bx);
        for (let s = 0; s <= L; s += 30) { const x = a[0] + ((b[0] - a[0]) * s) / L, y = a[1] + ((b[1] - a[1]) * s) / L; boxes.push(new THREE.BoxGeometry(1.2, 9, 4).translate(x, groundH([x, y]) + 4, -y)); }
      }
    });
    const wires: number[] = [];
    const H = 30;
    DATA.power.map(unflat).forEach((l) => { for (let i = 0; i < l.length - 1; i++) wires.push(l[i][0], groundH(l[i]) + H, -l[i][1], l[i + 1][0], groundH(l[i + 1]) + H, -l[i + 1][1]); });
    const wg = new THREE.BufferGeometry();
    wg.setAttribute("position", new THREE.Float32BufferAttribute(wires, 3));
    return { conv: boxes.length ? mergeGeometries(boxes, false)! : null, wires: wg };
  }, []);
  const towers = useMemo(() => DATA.towers.map((p) => { const m = new THREE.Matrix4().makeRotationY((p[0] * 0.37) % 3.14); m.setPosition(p[0], groundH(p), -p[1]); return { m }; }), []);
  return (
    <group>
      {g.conv && <mesh geometry={g.conv} castShadow><meshLambertMaterial color="#7d8088" /></mesh>}
      <instancedMesh args={[PYLON, undefined, towers.length]} frustumCulled={false} ref={(im) => fill(im, towers)}>
        <meshLambertMaterial color="#8f949c" side={THREE.DoubleSide} />
      </instancedMesh>
      <lineSegments geometry={g.wires} frustumCulled={false}><lineBasicMaterial color="#5d6068" transparent opacity={0.55} /></lineSegments>
    </group>
  );
}

/** Sky dome: gradient, sun, a few clouds by day; stars and a moon glow at night. Follows the camera. */
function Sky() {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false,
    uniforms: { uTime: U.uTime, uNight: U.uNight, uSun: { value: SUN_DIR } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `
      uniform float uTime, uNight; uniform vec3 uSun; varying vec3 vDir;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.02+11.3; a*=.5; } return s; }
      void main(){
        vec3 d = normalize(vDir);
        float y = max(d.y, 0.);
        vec3 day = mix(vec3(.867, .894, .910), vec3(.47, .66, .86), pow(y, .55));
        float sd = max(dot(d, normalize(uSun)), 0.);
        day += vec3(1., .86, .62) * (pow(sd, 6.) * .22 + pow(sd, 180.) * 1.2);
        vec2 cp = d.xz / (y + .08) * 1.3 + uTime * .004;
        float cl = smoothstep(.52, .78, fbm(cp)) * smoothstep(.0, .12, y);
        day = mix(day, vec3(1.), cl * .82);
        vec3 night = mix(vec3(.043, .075, .133), vec3(.012, .02, .05), pow(y, .5));
        float st = step(.9975, h21(floor(d.xz / (y + .2) * 220.))) * smoothstep(.05, .3, y);
        night += st * .8 + vec3(.5, .6, .9) * pow(sd, 40.) * .35;
        gl_FragColor = vec4(mix(day, night, uNight), 1.);
      }`,
  }), []);
  useFrame(({ camera }) => { ref.current?.position.copy(camera.position); });
  return <mesh ref={ref} material={mat} renderOrder={-1000} frustumCulled={false}><sphereGeometry args={[50000, 32, 16]} /></mesh>;
}
export const SUN_DIR = new THREE.Vector3(0.62, 0.56, 0.5).normalize();

export default function Terrain() {
  const lease = useMemo(() => dense(W.lease, 90).map((p) => [p[0], groundH(p) + 3, -p[1]] as [number, number, number]), []);
  return (
    <group>
      <Ground />
      <Dumps />
      <Roads />
      <Rails />
      <Vegetation />
      <Villages />
      <Stockyard />
      <Infrastructure />
      <Line points={lease} color="#5f563f" lineWidth={1.4} dashed dashSize={90} gapSize={60} transparent opacity={0.7} />
    </group>
  );
}
export { Sky };
void C;
