/** Code-built low-poly kit. Every model is one merged, vertex-coloured geometry (one draw call). */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { EX } from "../lib/geo";

export const C = {
  ground: "#d9d3c4", field1: "#cfd0b0", field2: "#d8cdb0", field3: "#c5cba6", road: "#c2bcae", nh: "#b3aea3", haul: "#ece6d8",
  rail: "#5d5f68", ballast: "#b9b3a6", tree: "#8ea27a", tree2: "#7c9569", trunk: "#8d7a66",
  dump: "#dccfb4", dumpDark: "#c9b996", coal: "#25262b", coalHi: "#34363d",
  sys: "#2f6bff", warn: "#f59e0b", bad: "#ef4444", ok: "#16a34a",
  steel: "#aab0bb", dark: "#2c2f38", white: "#f4f2ec", glass: "#9fc0dd", yellow: "#f2b233", shed: "#5b86b8", shedRoof: "#3f6796",
  concrete: "#cfcabd", wagon: "#3f5f86", wagonDark: "#2e4767", loco: "#a8322d", cream: "#eadfc4",
};

export type Part = { s: [number, number, number]; p: [number, number, number]; c: string; r?: [number, number, number]; k?: "box" | "cyl" | "cone" | "wheel" | "ridge" | "torus"; seg?: number };

const col = new THREE.Color();
export function build(parts: Part[], scale = 1) {
  const gs = parts.map((pt) => {
    let g: THREE.BufferGeometry;
    if (pt.k === "cyl") g = new THREE.CylinderGeometry(0.5, 0.5, 1, pt.seg ?? 10);
    else if (pt.k === "wheel") g = new THREE.CylinderGeometry(0.5, 0.5, 1, pt.seg ?? 10).rotateX(Math.PI / 2);
    else if (pt.k === "cone") g = new THREE.ConeGeometry(0.5, 1, pt.seg ?? 8);
    else if (pt.k === "torus") g = new THREE.TorusGeometry(0.5, 0.035, 6, pt.seg ?? 24).rotateY(Math.PI / 2); // ring, axis along x
    else if (pt.k === "ridge") g = new THREE.CylinderGeometry(0.5, 0.5, 1, 3).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2); // triangular prism along x, apex up
    else g = new THREE.BoxGeometry(1, 1, 1);
    g = g.toNonIndexed();
    g.scale(...pt.s);
    if (pt.r) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...pt.r)));
    g.translate(...pt.p);
    if (scale !== 1) g.scale(scale, scale, scale);
    g.computeVertexNormals();
    col.set(pt.c);
    const n = g.attributes.position.count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    g.setAttribute("color", new THREE.BufferAttribute(a, 3));
    g.deleteAttribute("uv");
    return g;
  });
  const m = mergeGeometries(gs, false)!;
  gs.forEach((g) => g.dispose());
  return m;
}
/** Build a part list and set it down at (x, y, z), turned by yaw about the vertical. */
export function placed(parts: Part[], x: number, y: number, z: number, yaw = 0, scale = 1) {
  const g = build(parts, scale);
  if (yaw) g.rotateY(yaw);
  g.translate(x, y, z);
  return g;
}
export function merge(gs: THREE.BufferGeometry[]) {
  const m = mergeGeometries(gs, false)!;
  gs.forEach((g) => g.dispose());
  return m;
}

export const MAT = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
export const COAL = new THREE.MeshLambertMaterial({ color: C.coal, flatShading: true });

// ---------- tipper (life-size metres x EX, facing +x, origin on the ground under the middle) ----------
const TYRE = "#17181c", HUB = "#8d8f96";
/** One axle: tyres both sides, hubs and a lug so rotation is visible. dual = twin rear tyres. */
const axle = (dual: boolean) => {
  const zs = dual ? [0.98, -0.98] : [1.13, -1.13], w = dual ? 0.74 : 0.36;
  return build(zs.flatMap((z) => [
    { k: "wheel", s: [1.1, 1.1, w], p: [0, 0, z], c: TYRE, seg: 14 } as Part,
    { k: "wheel", s: [0.52, 0.52, w + 0.06], p: [0, 0, z], c: HUB, seg: 8 } as Part,
    { s: [0.16, 0.44, w + 0.1], p: [0.12, 0, z], c: "#5b5d64" } as Part,
    ...(dual ? [{ k: "wheel", s: [1.12, 1.12, 0.06], p: [0, 0, z], c: "#0c0c0e", seg: 14 } as Part] : []),
  ]), EX);
};
export type Livery = { cab: string; trim: string; body: string; rim: string };
export const LIVERY: Record<string, Livery> = {
  hero: { cab: "#f2b233", trim: "#b77d12", body: "#e0ac2e", rim: "#a8801f" },
  white: { cab: "#ece8de", trim: "#9e998d", body: "#d9a733", rim: "#a37c22" },
  blue: { cab: "#3b6fb5", trim: "#284f85", body: "#b0683a", rim: "#84492a" },
  orange: { cab: "#d9792b", trim: "#9c531b", body: "#8f8d86", rim: "#6b6964" },
  waste: { cab: "#c9772a", trim: "#8f4f19", body: "#b98d45", rim: "#8c672c" },
};
const chassis = (l: Livery) =>
  build([
    { s: [8.5, 0.34, 0.95], p: [-0.3, 1.16, 0], c: "#26282e" },
    { s: [2.0, 2.15, 2.45], p: [3.4, 2.62, 0], c: l.cab },
    { s: [2.06, 0.5, 2.5], p: [3.4, 1.55, 0], c: l.trim },
    { s: [0.1, 0.95, 2.1], p: [4.42, 3.0, 0], c: C.glass },
    { s: [1.0, 0.75, 0.08], p: [3.65, 3.02, 1.24], c: C.glass },
    { s: [1.0, 0.75, 0.08], p: [3.65, 3.02, -1.24], c: C.glass },
    { s: [0.5, 0.1, 2.5], p: [4.5, 3.66, 0], c: l.trim },
    { s: [0.08, 0.7, 1.5], p: [4.43, 2.0, 0], c: "#22242a" },
    { s: [0.36, 0.42, 2.56], p: [4.5, 1.02, 0], c: "#3a3d45" },
    { s: [0.1, 0.5, 0.26], p: [4.25, 3.0, 1.42], c: "#22242a" },
    { s: [0.1, 0.5, 0.26], p: [4.25, 3.0, -1.42], c: "#22242a" },
    { k: "cyl", s: [0.2, 2.3, 0.2], p: [2.18, 2.7, 1.02], c: "#55585f", seg: 6 },
    { s: [1.3, 0.62, 0.6], p: [1.05, 0.95, 1.12], c: "#8d8f96" },
    { s: [0.8, 0.7, 0.5], p: [1.0, 0.95, -1.1], c: "#33363d" },
    { s: [3.0, 0.1, 0.8], p: [-2.27, 1.86, 1.02], c: "#26282e" },
    { s: [3.0, 0.1, 0.8], p: [-2.27, 1.86, -1.02], c: "#26282e" },
    { s: [0.1, 0.9, 0.7], p: [-3.9, 1.3, 1.02], c: "#26282e" },
    { s: [0.1, 0.9, 0.7], p: [-3.9, 1.3, -1.02], c: "#26282e" },
    { s: [0.12, 0.26, 0.4], p: [-4.52, 1.22, 0.9], c: "#b3261e" },
    { s: [0.12, 0.26, 0.4], p: [-4.52, 1.22, -0.9], c: "#b3261e" },
    { s: [1.2, 0.5, 2.3], p: [2.0, 1.55, 0], c: "#2c2f37" },
  ], EX);
/** Tipping body: origin is the rear hinge, so it rotates about it. */
const tipBody = (l: Livery) =>
  build([
    { s: [5.9, 0.2, 2.5], p: [2.95, 0.1, 0], c: l.rim },
    { s: [5.9, 1.5, 0.14], p: [2.95, 0.95, 1.2], c: l.body },
    { s: [5.9, 1.5, 0.14], p: [2.95, 0.95, -1.2], c: l.body },
    { s: [0.14, 1.75, 2.5], p: [5.85, 1.07, 0], c: l.body },
    { s: [1.25, 0.12, 2.5], p: [6.4, 1.95, 0], c: l.rim },
    { s: [0.12, 1.25, 2.5], p: [0.06, 0.85, 0], c: l.rim },
    { s: [5.9, 0.16, 0.22], p: [2.95, 1.72, 1.2], c: l.rim },
    { s: [5.9, 0.16, 0.22], p: [2.95, 1.72, -1.2], c: l.rim },
    ...[0.5, 1.45, 2.4, 3.35, 4.3, 5.25].flatMap((x) => [1.3, -1.3].map((z) => ({ s: [0.14, 1.5, 0.1], p: [x, 0.95, z], c: l.rim } as Part))),
  ], EX);
export const TRUCK = {
  chassis: Object.fromEntries(Object.entries(LIVERY).map(([k, l]) => [k, chassis(l)])) as Record<string, THREE.BufferGeometry>,
  body: Object.fromEntries(Object.entries(LIVERY).map(([k, l]) => [k, tipBody(l)])) as Record<string, THREE.BufferGeometry>,
  axleF: axle(false),
  axleR: axle(true),
  AXLES: [3.2, -1.6, -2.95].map((x) => x * EX),
  WHEEL_R: 0.55 * EX,
  coal: build([
    { s: [5.5, 0.9, 2.2], p: [2.95, 0.75, 0], c: C.coal },
    { k: "ridge", s: [5.5, 1.2, 2.3], p: [2.95, 1.45, 0], c: C.coalHi },
    { k: "ridge", s: [3.0, 0.8, 1.8], p: [1.8, 1.7, 0.1], c: "#2b2d33", r: [0, 0.2, 0] },
  ], EX),
  /** Grey rock: shale, or ballast. */
  rock: build([
    { s: [5.5, 0.9, 2.2], p: [2.95, 0.75, 0], c: "#8f9096" },
    { k: "ridge", s: [5.5, 1.2, 2.3], p: [2.95, 1.45, 0], c: "#a3a4aa" },
    { k: "ridge", s: [3.0, 0.8, 1.8], p: [1.8, 1.7, 0.1], c: "#7d7e85", r: [0, 0.2, 0] },
  ], EX),
  /** Road tippers leave the crusher sheeted, as on site. */
  tarp: build([
    { s: [5.8, 0.5, 2.5], p: [2.95, 1.65, 0], c: "#a9b04a" },
    { k: "ridge", s: [5.8, 1.0, 2.6], p: [2.95, 2.1, 0], c: "#bcc257" },
    { s: [0.1, 0.5, 2.52], p: [0.06, 1.55, 0], c: "#98a03f" },
  ], EX),
  ram: build([{ k: "cyl", s: [0.22, 1, 0.22], p: [0, 0.5, 0], c: "#b9bcc4", seg: 6 }, { k: "cyl", s: [0.34, 0.45, 0.34], p: [0, 0.22, 0], c: "#3a3d45", seg: 6 }], EX),
  HINGE: [-4.1 * EX, 1.36 * EX, 0] as [number, number, number],
};

/** Response vehicle: a white patrol jeep. */
export const JEEP = build([
  { s: [4.4, 0.9, 1.9], p: [0, 1.0, 0], c: C.white },
  { s: [2.4, 0.9, 1.8], p: [-0.5, 1.9, 0], c: C.white },
  { s: [0.1, 0.7, 1.6], p: [0.72, 1.9, 0], c: C.glass },
  { s: [4.4, 0.25, 1.92], p: [0, 0.95, 0], c: C.sys },
  ...[1.4, -1.4].flatMap((x) => [0.9, -0.9].map((z) => ({ k: "wheel", s: [0.9, 0.9, 0.4], p: [x, 0.45, z], c: "#1d1f25" } as Part))),
], EX * 1.25);

// ---------- hydraulic mining excavator (articulated: base, house, boom, stick, bucket) ----------
export const SE = EX * 1.15;
const Y = C.yellow, YD = "#c98a14";
export const SHOVEL = {
  base: build([
    ...[2.0, -2.0].flatMap((z) => [
      { s: [5.6, 1.1, 1.15], p: [0, 0.6, z], c: "#24262c" } as Part,
      { k: "wheel", s: [1.15, 1.15, 1.15], p: [2.8, 0.6, z], c: "#24262c", seg: 12 } as Part,
      { k: "wheel", s: [1.15, 1.15, 1.15], p: [-2.8, 0.6, z], c: "#24262c", seg: 12 } as Part,
      { s: [5.2, 0.5, 1.25], p: [0, 0.6, z], c: "#3b3e46" } as Part,
      ...[-2, -1, 0, 1, 2].map((x) => ({ k: "wheel", s: [0.5, 0.5, 1.2], p: [x, 0.32, z], c: "#55585f", seg: 8 } as Part)),
    ]),
    { s: [3.0, 0.7, 3.0], p: [0, 1.0, 0], c: "#33363d" },
    { k: "cyl", s: [2.2, 0.4, 2.2], p: [0, 1.5, 0], c: "#44474f", seg: 14 },
  ], SE),
  // house: origin at the slew ring
  house: build([
    { s: [5.6, 0.35, 4.2], p: [-0.9, 0.2, 0], c: "#33363d" },
    { s: [3.5, 1.9, 4.0], p: [-1.95, 1.3, 0], c: Y },
    { s: [3.3, 0.12, 3.8], p: [-1.95, 2.3, 0], c: YD },
    { s: [1.0, 1.7, 4.2], p: [-4.0, 1.15, 0], c: YD },
    { s: [1.7, 2.1, 1.45], p: [1.0, 1.4, 1.35], c: Y },
    { s: [0.08, 1.25, 1.25], p: [1.87, 1.65, 1.35], c: C.glass },
    { s: [1.3, 1.1, 0.08], p: [1.0, 1.75, 2.09], c: C.glass },
    { s: [1.9, 0.12, 1.6], p: [1.0, 2.5, 1.35], c: YD },
    { k: "cyl", s: [0.22, 1.1, 0.22], p: [-2.8, 2.8, -1.2], c: "#55585f", seg: 6 },
    { s: [3.4, 0.08, 0.08], p: [-1.95, 2.95, 1.95], c: "#55585f" },
    { s: [3.4, 0.08, 0.08], p: [-1.95, 2.95, -1.95], c: "#55585f" },
    ...[-3.6, -1.95, -0.3].flatMap((x) => [1.95, -1.95].map((z) => ({ s: [0.08, 0.6, 0.08], p: [x, 2.65, z], c: "#55585f" } as Part))),
    { s: [1.4, 1.4, 1.5], p: [0.9, 0.9, -0.4], c: YD },
  ], SE),
  BOOM_PIVOT: [1.2 * SE, 1.1 * SE, -0.4 * SE] as [number, number, number],
  boom: build([
    { s: [3.6, 0.95, 0.85], p: [1.7, 0.1, 0], c: Y, r: [0, 0, 0.06] },
    { s: [3.4, 0.8, 0.8], p: [4.95, 0.06, 0], c: Y, r: [0, 0, -0.06] },
    { k: "wheel", s: [0.9, 0.9, 0.95], p: [0, 0, 0], c: YD, seg: 10 },
    { k: "wheel", s: [0.7, 0.7, 0.95], p: [6.6, 0, 0], c: YD, seg: 10 },
    { s: [3.2, 0.24, 0.24], p: [1.4, -0.7, 0.5], c: "#b9bcc4", r: [0, 0, 0.2] },
    { s: [3.2, 0.24, 0.24], p: [1.4, -0.7, -0.5], c: "#b9bcc4", r: [0, 0, 0.2] },
    { s: [2.6, 0.22, 0.22], p: [5.0, 0.66, 0], c: "#b9bcc4", r: [0, 0, -0.08] },
  ], SE),
  BOOM_L: 6.6 * SE,
  stick: build([
    { s: [3.9, 0.6, 0.66], p: [1.95, 0, 0], c: Y },
    { k: "wheel", s: [0.6, 0.6, 0.8], p: [3.9, 0, 0], c: YD, seg: 10 },
    { s: [2.2, 0.2, 0.2], p: [2.4, 0.48, 0], c: "#b9bcc4", r: [0, 0, -0.1] },
  ], SE),
  STICK_L: 3.9 * SE,
  bucket: build([
    { s: [1.7, 0.2, 2.1], p: [0.35, -1.35, 0], c: "#2c2f37" },
    { s: [0.2, 1.5, 2.1], p: [-0.5, -0.65, 0], c: "#2c2f37" },
    { s: [1.7, 1.35, 0.16], p: [0.35, -0.7, 1.05], c: "#3a3d45" },
    { s: [1.7, 1.35, 0.16], p: [0.35, -0.7, -1.05], c: "#3a3d45" },
    ...[-0.8, -0.27, 0.27, 0.8].map((z) => ({ s: [0.45, 0.14, 0.22], p: [1.35, -1.35, z], c: "#8d8f96" } as Part)),
    { s: [0.5, 0.5, 0.7], p: [0, -0.1, 0], c: YD },
  ], SE),
};

// ---------- railway (metres; wagons are drawn about 1.6x life so a 58-wagon rake still reads) ----------
const WB = "#3b5a80", WBD = "#2a4263", RUST = "#6d4a3a";
const bogie = (x: number, axles: number[], dia: number): Part[] => [
  { s: [axles.length > 2 ? 6.4 : 4.4, 0.7, 4.0], p: [x, 1.55, 0], c: "#24262c" },
  ...axles.flatMap((dx) => [1.95, -1.95].map((z) => ({ k: "wheel", s: [dia, dia, 0.4], p: [x + dx, dia / 2, z], c: "#3a3c44", seg: 12 } as Part))),
  ...axles.flatMap((dx) => [2.2, -2.2].map((z) => ({ s: [0.7, 0.7, 0.2], p: [x + dx, dia / 2, z], c: "#55585f" } as Part))),
];
/** BOXN open wagon: a real hollow box, so an empty one looks empty. */
export const WAGON = build([
  { s: [17.4, 0.5, 5.3], p: [0, 2.9, 0], c: "#24262c" },
  { s: [17.0, 0.3, 5.2], p: [0, 3.3, 0], c: "#1c1d22" },
  { s: [17.0, 4.6, 0.28], p: [0, 5.6, 2.6], c: WB },
  { s: [17.0, 4.6, 0.28], p: [0, 5.6, -2.6], c: WB },
  { s: [0.28, 4.6, 5.4], p: [8.5, 5.6, 0], c: WB },
  { s: [0.28, 4.6, 5.4], p: [-8.5, 5.6, 0], c: WB },
  ...[-7.1, -4.7, -2.35, 0, 2.35, 4.7, 7.1].flatMap((x) => [2.8, -2.8].map((z) => ({ s: [0.32, 4.6, 0.22], p: [x, 5.6, z], c: WBD } as Part))),
  { s: [17.3, 0.34, 0.5], p: [0, 7.95, 2.6], c: WBD }, { s: [17.3, 0.34, 0.5], p: [0, 7.95, -2.6], c: WBD },
  { s: [0.5, 0.34, 5.6], p: [8.5, 7.95, 0], c: WBD }, { s: [0.5, 0.34, 5.6], p: [-8.5, 7.95, 0], c: WBD },
  { s: [16.8, 0.9, 0.3], p: [0, 3.9, 2.62], c: RUST }, { s: [16.8, 0.9, 0.3], p: [0, 3.9, -2.62], c: RUST },
  { s: [2.2, 1.9, 0.1], p: [-1.2, 5.0, 2.76], c: WBD }, { s: [2.2, 1.9, 0.1], p: [1.2, 5.0, -2.76], c: WBD },
  { s: [1.5, 0.7, 0.06], p: [5.9, 6.6, 2.76], c: "#d8c25a" }, { s: [1.5, 0.7, 0.06], p: [-5.9, 6.6, -2.76], c: "#d8c25a" },
  { s: [1.3, 0.5, 0.7], p: [9.1, 2.7, 0], c: "#3a3c44" }, { s: [1.3, 0.5, 0.7], p: [-9.1, 2.7, 0], c: "#3a3c44" },
  ...bogie(5.6, [-1.2, 1.2], 1.7), ...bogie(-5.6, [-1.2, 1.2], 1.7),
]);
export const WAGON_COAL = build([
  { s: [16.6, 0.7, 4.9], p: [0, 0.35, 0], c: C.coal },
  { k: "ridge", s: [16.6, 1.9, 5.2], p: [0, 1.3, 0], c: C.coalHi },
  { k: "cone", s: [6, 1.6, 4.4], p: [-4.6, 1.9, 0.2], c: "#2c2e34", seg: 7 },
  { k: "cone", s: [6, 1.4, 4.4], p: [4.2, 1.8, -0.2], c: "#22232a", seg: 7 },
]);
/** Twin-cab electric freight loco in the WAG-9 pattern. */
const LG = "#2e6a4e", LGD = "#1f4c38", LY = "#e3c443";
export const LOCO = build([
  { s: [20.6, 0.7, 5.2], p: [0, 2.8, 0], c: "#24262c" },
  { s: [16.2, 4.9, 5.3], p: [0, 5.6, 0], c: LG },
  { s: [16.3, 0.9, 5.36], p: [0, 4.3, 0], c: LY },
  // sloped cab ends
  ...[1, -1].flatMap((d) => [
    { s: [2.4, 4.9, 5.3], p: [d * 9.1, 5.6, 0], c: LG, r: [0, 0, d * -0.12] } as Part,
    { s: [0.2, 1.7, 4.4], p: [d * 10.25, 6.5, 0], c: C.glass, r: [0, 0, d * -0.12] } as Part,
    { s: [0.2, 0.9, 5.36], p: [d * 10.45, 4.3, 0], c: LY, r: [0, 0, d * -0.12] } as Part,
    { s: [1.0, 1.0, 5.0], p: [d * 10.4, 2.3, 0], c: "#b3261e" } as Part,
    { s: [1.6, 1.3, 0.1], p: [d * 8.6, 6.6, 2.67], c: C.glass } as Part,
    { s: [1.6, 1.3, 0.1], p: [d * 8.6, 6.6, -2.67], c: C.glass } as Part,
    { s: [1.2, 0.5, 0.7], p: [d * 11.0, 2.7, 0], c: "#3a3c44" } as Part,
  ]),
  { s: [15.6, 0.5, 4.6], p: [0, 8.3, 0], c: LGD },
  ...[-5, -2.5, 0, 2.5, 5].flatMap((x) => [2.68, -2.68].map((z) => ({ s: [1.5, 1.5, 0.08], p: [x, 6.2, z], c: LGD } as Part))),
  { s: [3.2, 0.9, 2.4], p: [-3.5, 8.9, 0], c: "#8d8f96" }, { s: [2.2, 0.7, 2.0], p: [1.5, 8.8, 0], c: "#8d8f96" },
  // raised pantograph
  { s: [3.6, 0.16, 0.16], p: [5.6, 10.3, 0.7], c: "#3a3c44", r: [0, 0, 0.5] }, { s: [3.6, 0.16, 0.16], p: [5.6, 10.3, -0.7], c: "#3a3c44", r: [0, 0, 0.5] },
  { s: [3.6, 0.16, 0.16], p: [5.6, 12.0, 0], c: "#3a3c44", r: [0, 0, -0.5] },
  { s: [0.3, 0.16, 4.2], p: [4.1, 12.9, 0], c: "#3a3c44" },
  ...bogie(6.3, [-2.4, 0, 2.4], 1.9), ...bogie(-6.3, [-2.4, 0, 2.4], 1.9),
]);
/** Overhead-line mast with its cantilever. */
export const OHE_MAST = build([
  { s: [0.7, 16, 0.7], p: [0, 8, 0], c: "#8d8f96" },
  { s: [1.6, 0.8, 1.6], p: [0, 0.4, 0], c: C.concrete },
  { s: [7, 0.22, 0.22], p: [3.4, 13.6, 0], c: "#8d8f96" },
  { s: [7.4, 0.2, 0.2], p: [3.4, 14.8, 0], c: "#8d8f96", r: [0, 0, 0.16] },
  { s: [0.3, 1.2, 0.3], p: [6.6, 13, 0], c: "#6d4a3a" },
]);

export const PAYLOADER = build([
  { s: [2.8, 1.5, 2.5], p: [-1.7, 2.1, 0], c: C.yellow },
  { s: [2.2, 0.9, 2.2], p: [-2.0, 3.2, 0], c: "#c98a14" },
  { s: [0.5, 1.6, 2.6], p: [-3.3, 2.0, 0], c: "#33363d" },
  { s: [1.6, 1.8, 1.9], p: [-0.2, 3.6, 0], c: C.glass },
  { s: [1.8, 0.16, 2.1], p: [-0.2, 4.6, 0], c: C.yellow },
  { s: [0.14, 1.8, 0.14], p: [0.6, 3.6, 0.95], c: C.yellow }, { s: [0.14, 1.8, 0.14], p: [0.6, 3.6, -0.95], c: C.yellow },
  { s: [1.9, 1.1, 2.2], p: [1.4, 1.8, 0], c: C.yellow },
  { s: [3.2, 0.42, 0.42], p: [3.0, 2.2, 1.0], c: "#c98a14", r: [0, 0, -0.32] }, { s: [3.2, 0.42, 0.42], p: [3.0, 2.2, -1.0], c: "#c98a14", r: [0, 0, -0.32] },
  { s: [1.8, 0.2, 0.2], p: [2.6, 2.7, 0], c: "#b9bcc4", r: [0, 0, -0.5] },
  { s: [0.2, 1.5, 3.4], p: [4.2, 1.5, 0], c: "#2c2f37" }, { s: [1.5, 0.2, 3.4], p: [4.9, 0.8, 0], c: "#2c2f37" },
  { s: [1.4, 1.3, 0.16], p: [4.9, 1.4, 1.7], c: "#3a3d45" }, { s: [1.4, 1.3, 0.16], p: [4.9, 1.4, -1.7], c: "#3a3d45" },
  { k: "ridge", s: [1.3, 0.9, 3.0], p: [4.9, 1.3, 0], c: C.coal },
  ...[1.6, -1.6].flatMap((x) => [1.25, -1.25].flatMap((z) => [{ k: "wheel", s: [1.75, 1.75, 0.75], p: [x, 0.88, z], c: "#17181c", seg: 14 } as Part, { k: "wheel", s: [0.8, 0.8, 0.8], p: [x, 0.88, z], c: "#c98a14", seg: 8 } as Part])),
], EX);

/** Truck weighbridge: steel deck with kerbs, an unmanned kiosk and a camera pole. Long axis = x. Built in world metres. */
export const weighbridgeParts = (x: number, z: number): Part[] => [
  { s: [58, 1.0, 12], p: [x, 0.9, z], c: C.steel },
  { s: [58, 1.4, 0.9], p: [x, 1.3, z + 6.4], c: C.yellow },
  { s: [58, 1.4, 0.9], p: [x, 1.3, z - 6.4], c: C.yellow },
  { s: [8, 9, 8], p: [x + 6, 4.9, z - 20], c: C.white },
  { s: [9, 0.9, 9], p: [x + 6, 9.8, z - 20], c: C.sys },
  { s: [0.9, 17, 0.9], p: [x - 22, 8.5, z - 12], c: C.dark },
  { s: [3.4, 1.8, 1.8], p: [x - 21, 17, z - 11], c: C.white },
  { s: [10, 4.6, 0.8], p: [x + 24, 12, z - 12], c: C.dark },
  { s: [0.9, 12, 0.9], p: [x + 24, 6, z - 12.2], c: C.dark },
  // approach ramps, the gaps that let the deck float on its load cells, and the plate joints
  { s: [9, 1.0, 12], p: [x + 33.4, 0.46, z], c: "#b3ad9f", r: [0, 0, -0.105] },
  { s: [9, 1.0, 12], p: [x - 33.4, 0.46, z], c: "#b3ad9f", r: [0, 0, 0.105] },
  { s: [0.5, 1.06, 12.2], p: [x + 29.1, 0.9, z], c: "#3a3d45" },
  { s: [0.5, 1.06, 12.2], p: [x - 29.1, 0.9, z], c: "#3a3d45" },
  { s: [0.25, 1.04, 12], p: [x + 9.7, 0.9, z], c: "#8d939e" },
  { s: [0.25, 1.04, 12], p: [x - 9.7, 0.9, z], c: "#8d939e" },
  ...[-24, 24].flatMap((dx) => [5.2, -5.2].map((dz) => ({ s: [1.6, 0.5, 1.6], p: [x + dx, 0.3, z + dz], c: C.sys } as Part))),
];
/** Gate arch with tag reader. Road runs along x; arch spans z. */
export const archParts = (x: number, z: number): Part[] => [
  { s: [1.6, 22, 1.6], p: [x, 11, z + 17], c: C.sys },
  { s: [1.6, 22, 1.6], p: [x, 11, z - 17], c: C.sys },
  { s: [2.2, 2.2, 36], p: [x, 22.5, z], c: C.sys },
  { s: [3.2, 1.4, 5], p: [x, 20.6, z], c: C.white },
  { s: [3, 5, 3], p: [x, 2.5, z - 15], c: C.concrete },
];
export const BOOM = build([
  { s: [26, 1.1, 1.1], p: [13, 0, 0], c: C.white },
  { s: [3, 1.2, 1.2], p: [6, 0, 0], c: C.bad },
  { s: [3, 1.2, 1.2], p: [14, 0, 0], c: C.bad },
  { s: [3, 1.2, 1.2], p: [22, 0, 0], c: C.bad },
]);
/** Pole with a camera head, origin at its foot. */
export const CAMERA_POLE = build([
  { s: [1.2, 26, 1.2], p: [0, 13, 0], c: C.dark },
  { s: [6, 1, 1], p: [2.5, 25.5, 0], c: C.dark },
  { s: [5, 2.6, 2.6], p: [5.5, 24, 0], c: C.white },
  { s: [0.6, 1.6, 1.6], p: [8.2, 24, 0], c: C.dark },
  { s: [3, 4, 3], p: [0, 2, 0], c: C.concrete },
]);
export const RADAR_TOWER = build([
  { s: [2, 44, 2], p: [0, 22, 0], c: C.steel },
  { s: [9, 1.2, 9], p: [0, 44, 0], c: C.dark },
  { s: [6, 5, 3], p: [0, 47.5, 0], c: C.white },
  { k: "cyl", s: [4, 4, 4], p: [0, 52, 0], c: C.sys },
  { s: [7, 6, 7], p: [0, 3, 0], c: C.concrete },
]);
export const DRONE = build([
  { s: [5, 1.6, 5], p: [0, 0, 0], c: C.white },
  { s: [16, 0.6, 1], p: [0, 0.4, 0], c: C.dark, r: [0, Math.PI / 4, 0] },
  { s: [16, 0.6, 1], p: [0, 0.4, 0], c: C.dark, r: [0, -Math.PI / 4, 0] },
  ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => ({ k: "cyl", s: [6, 0.3, 6], p: [a * 5.6, 1, b * 5.6], c: "#8c919c" } as Part)),
  { s: [2, 2, 2], p: [0, -1.6, 0], c: C.dark },
]);
