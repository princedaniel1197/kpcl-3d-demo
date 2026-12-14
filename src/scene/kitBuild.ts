/**
 * Device models for the build tour, in the same code-built low-poly style as scene/kit.
 * Units are scene metres. Like the rest of the kit, roadside devices are drawn larger than
 * life (roughly as the weighbridge kiosks and arches already are) so they read at map scale.
 * Part lists face +x with their origin on the ground unless a comment says otherwise.
 */
import { C, build, merge, placed, type Part } from "./kit";

const ST = "#a3a9b4", STD = "#6f7480", DK = "#2c2f38", WH = "#f1efe8", CON = "#cfcabd", LENS = "#15161a", IR = "#7a1f24", HEAT = "#7a4fa0";
const H2 = Math.PI / 2;
/** Cylinder lying along x. */
const rod = (len: number, d: number, p: [number, number, number], c: string, seg = 8): Part => ({ k: "cyl", s: [d, len, d], p, c, r: [0, 0, H2], seg });

// ---------- small heads, reused on several poles (origin at the mount, looking along +x) ----------
/** UHF tag reader: an off-white flat panel on a back box, tipped down toward the lane. */
export const readerHead = (x: number, y: number, z: number): Part[] => [
  { s: [0.7, 2.8, 3.2], p: [x, y, z], c: DK, r: [0, 0, -0.22] },
  { s: [0.35, 3.3, 3.7], p: [x + 0.5, y - 0.1, z], c: WH, r: [0, 0, -0.22] },
  { s: [0.37, 0.4, 3.7], p: [x + 0.2, y - 1.75, z], c: C.sys, r: [0, 0, -0.22] },
];
/** Evidence camera: a plain bullet camera under a sun hood, tipped down at the lane. It records video; it does not read number plates. */
export const camHead = (x: number, y: number, z: number): Part[] => [
  { k: "cyl", s: [1.7, 4.4, 1.7], p: [x + 0.5, y, z], c: WH, r: [0, 0, H2 - 0.2], seg: 10 },
  { k: "cyl", s: [1.35, 0.3, 1.35], p: [x + 2.7, y - 0.45, z], c: LENS, r: [0, 0, H2 - 0.2], seg: 10 },
  { s: [5.0, 0.22, 2.2], p: [x + 0.7, y + 1.0, z], c: "#d9dbe0", r: [0, 0, -0.2] },
  { s: [0.5, 1.0, 0.5], p: [x - 1.2, y + 0.9, z], c: STD },
  { s: [1.0, 0.8, 1.0], p: [x - 1.4, y + 1.4, z], c: STD },
];
const pole = (h: number, d = 0.9, c = STD): Part[] => [
  { s: [2.8, 1.2, 2.8], p: [0, 0.6, 0], c: CON },
  { k: "cyl", s: [d, h, d], p: [0, h / 2 + 0.6, 0], c, seg: 8 },
];
/** Outdoor cabinet on a plinth, with a system-blue cap. */
export const cabinet = (w: number, h: number, d: number, x = 0, z = 0): Part[] => [
  { s: [w + 1, 0.8, d + 1], p: [x, 0.4, z], c: CON },
  { s: [w, h, d], p: [x, 0.8 + h / 2, z], c: "#dcdee3" },
  { s: [w + 0.4, 0.5, d + 0.4], p: [x, 1.05 + h, z], c: C.sys },
  { s: [0.12, h - 1, 0.12], p: [x, 0.8 + h / 2, z + d / 2 + 0.05], c: "#8d939e" },
  ...[0.25, 0.4, 0.55].map((k) => ({ s: [w * 0.3, 0.14, 0.1], p: [x - w * 0.22, 0.8 + h * (0.6 + k * 0.5), z + d / 2 + 0.05], c: "#8d939e" } as Part)),
  { s: [0.3, 0.6, 0.2], p: [x + w * 0.38, 0.8 + h * 0.5, z + d / 2 + 0.1], c: DK },
];

// ---------- roadside poles ----------
/** Tag reader on its own post. */
export const READER_POST: Part[] = [...pole(15), { s: [3, 0.5, 0.5], p: [1.3, 14.6, 0], c: STD }, ...readerHead(3, 14, 0)];
/** Evidence camera on its own post. */
export const CAM_POST: Part[] = [...pole(17), { s: [3.2, 0.5, 0.5], p: [1.4, 16.8, 0], c: STD }, ...camHead(3.6, 16.0, 0)];
/** Lane gantry: neutral steel, a reader panel hung over the lane, a cabinet at one foot. Lane runs along x, gantry spans z. */
export const gantry = (half = 17, h = 21): Part[] => [
  ...[half, -half].flatMap((z) => [{ s: [1.4, h, 1.4], p: [0, h / 2, z], c: ST } as Part, { s: [3, 1.2, 3], p: [0, 0.6, z], c: CON } as Part]),
  { s: [0.9, 0.9, half * 2 + 1.4], p: [0, h - 0.4, 0], c: ST }, { s: [0.9, 0.9, half * 2 + 1.4], p: [0, h + 2.2, 0], c: ST },
  ...Array.from({ length: 8 }, (_, i) => ({ s: [0.5, 3.6, 0.5], p: [0, h + 0.9, -half + (i + 0.5) * (half / 4)], c: ST, r: [i % 2 ? 0.75 : -0.75, 0, 0] } as Part)),
  { s: [0.5, 2.2, 0.5], p: [0, h - 1.6, 0], c: STD },
  ...readerHead(0.2, h - 3.6, 0),
  ...readerHead(0.2, h - 3.6, 0).map((p) => ({ ...p, p: [-p.p[0], p.p[1], p.p[2]], r: [0, 0, 0.22] } as Part)),
  ...cabinet(2.6, 4.2, 1.8, 0, half + 3.4),
];
/** Barrier pedestal; the arm is a separate mesh so it can lift. Arm pivot: [0, BARRIER_PIVOT, 0]. */
export const BARRIER_PIVOT = 4.6;
export const BARRIER_POST: Part[] = [
  { s: [3.6, 0.8, 3.6], p: [0, 0.4, 0], c: CON },
  { s: [2.6, 5.2, 2.6], p: [0, 3.4, 0], c: C.yellow },
  { s: [2.9, 0.5, 2.9], p: [0, 6.2, 0], c: DK },
  { s: [1.0, 1.6, 0.2], p: [0, 3.2, 1.36], c: DK },
];
/** 6 m boom, drawn 27 units long: red and white, pivot at the origin, lying along +x. */
export const BARRIER_ARM = build([
  ...Array.from({ length: 8 }, (_, i) => ({ s: [3.4, 0.95, 0.95], p: [2.6 + i * 3.4, 0, 0], c: i % 2 ? WH : C.bad } as Part)),
  { s: [2.6, 1.5, 1.5], p: [-0.6, 0, 0], c: DK },
  { s: [0.5, 1.6, 1.3], p: [28.2, 0, 0], c: DK },
  { s: [0.3, 3.2, 0.3], p: [22, -1.9, 0], c: STD },
]);
/** Solar-powered pole: panel, battery box, 4G stub, with an evidence camera and a tag reader. Faces +x. */
export const SOLAR_POLE: Part[] = [
  ...pole(20, 1.0),
  // panel tilted toward the sun, with frame and cell lines
  { s: [7.4, 0.35, 5.0], p: [-0.4, 21.6, 0], c: "#1c2c52", r: [0, 0, 0.42] },
  { s: [7.7, 0.2, 5.3], p: [-0.45, 21.45, 0], c: "#c9ccd2", r: [0, 0, 0.42] },
  ...[-1.25, 0, 1.25].map((z) => ({ s: [7.3, 0.4, 0.08], p: [-0.4, 21.62, z], c: "#8fa3c9", r: [0, 0, 0.42] } as Part)),
  ...[-2.4, 0, 2.4].map((x) => ({ s: [0.08, 0.4, 4.9], p: [-0.4 + x * Math.cos(0.42), 21.62 + x * Math.sin(0.42), 0], c: "#8fa3c9", r: [0, 0, 0.42] } as Part)),
  { s: [0.5, 2.2, 0.5], p: [0, 20.4, 0], c: STD },
  // battery box and antenna
  { s: [1.8, 3.4, 2.6], p: [-1.3, 6, 0], c: "#c9ccd2" }, { s: [2.0, 0.3, 2.8], p: [-1.3, 7.8, 0], c: C.sys }, { s: [0.1, 2.6, 0.1], p: [-2.22, 6, 0.6], c: "#8d939e" },
  { k: "cyl", s: [0.25, 2.6, 0.25], p: [-0.9, 19.2, 1.2], c: DK },
  // camera above, reader below
  { s: [3.4, 0.5, 0.5], p: [1.6, 16.6, 0], c: STD }, ...camHead(3.8, 15.8, 0),
  { s: [2.6, 0.5, 0.5], p: [1.2, 11.4, 0], c: STD }, ...readerHead(2.8, 10.8, 0),
];
/** Weight display: a dark board with lit green digits, on a post. Board faces +x. */
export const DISPLAY: Part[] = [
  ...pole(9, 0.8),
  { s: [0.7, 4.2, 8.6], p: [0.2, 11, 0], c: DK },
  { s: [0.2, 3.2, 7.6], p: [0.62, 11, 0], c: "#0d1a13" },
  ...[-2.7, -0.9, 0.9, 2.7].map((z) => ({ s: [0.1, 2.0, 1.1], p: [0.74, 11, z], c: "#39d98a" } as Part)),
];
/** Outdoor camera on a pole (stockyard, loading line). The camera looks along +x. */
export const CCTV_POLE: Part[] = [
  ...pole(19, 0.8),
  { s: [2.6, 0.4, 0.4], p: [1.2, 18.8, 0], c: STD },
  rod(3.4, 1.5, [3.2, 18.0, 0], WH), rod(0.4, 1.3, [5.0, 18.0, 0], LENS),
  { s: [4.2, 0.2, 2.0], p: [3.4, 18.95, 0], c: "#d9dbe0" },
  { s: [1.2, 1.6, 1.0], p: [-0.8, 8, 0], c: "#c9ccd2" },
];
/** The one stockyard camera that turns in the tour: pole only, head separate. Head pivot at [0, 19.6, 0]. */
export const CCTV_MAST: Part[] = [...pole(19, 0.9), { s: [1.4, 0.5, 1.4], p: [0, 19.4, 0], c: STD }, { s: [1.2, 1.6, 1.0], p: [-0.8, 8, 0], c: "#c9ccd2" }];
export const CCTV_HEAD = build([
  { k: "cyl", s: [1.6, 1.0, 1.6], p: [0, 0.5, 0], c: DK },
  rod(4.6, 2.0, [1.6, 1.9, 0], WH, 10), rod(0.5, 1.7, [4.0, 1.9, 0], LENS, 10),
  { s: [5.6, 0.25, 2.6], p: [1.9, 3.05, 0], c: "#d9dbe0" },
]);

// ---------- hotspot pilot ----------
/** Pilot mast: concrete foot, galvanised pole with ladder and platform, cabinet. Radar head and camera are separate meshes. */
export const MAST: Part[] = [
  { s: [8, 2.4, 8], p: [0, 1.2, 0], c: CON },
  { k: "cyl", s: [2.4, 22, 2.4], p: [0, 13.4, 0], c: ST, seg: 8 },
  { k: "cyl", s: [1.7, 20, 1.7], p: [0, 34.4, 0], c: ST, seg: 8 },
  { k: "cyl", s: [3.0, 0.6, 3.0], p: [0, 24.4, 0], c: STD, seg: 8 },
  { k: "cyl", s: [8.5, 0.5, 8.5], p: [0, 40, 0], c: STD, seg: 8 },
  { k: "torus", s: [8.6, 8.6, 8.6], p: [0, 43, 0], c: ST, r: [0, 0, H2] },
  ...Array.from({ length: 8 }, (_, i) => ({ s: [0.3, 3, 0.3], p: [Math.cos((i * Math.PI) / 4) * 4.2, 41.5, Math.sin((i * Math.PI) / 4) * 4.2], c: ST } as Part)),
  { k: "cyl", s: [1.3, 6.4, 1.3], p: [0, 43.4, 0], c: ST, seg: 8 },
  // ladder
  { s: [0.25, 37, 0.25], p: [-1.6, 21, 0.8], c: STD }, { s: [0.25, 37, 0.25], p: [-1.6, 21, -0.8], c: STD },
  ...Array.from({ length: 14 }, (_, i) => ({ s: [0.2, 0.2, 1.6], p: [-1.6, 4.5 + i * 2.6, 0], c: STD } as Part)),
  // camera arm
  { s: [7, 0.6, 0.6], p: [3.5, 39.2, 0], c: ST }, { s: [0.5, 3.4, 0.5], p: [2.2, 37.8, 0], c: ST, r: [0, 0, -0.9] },
  { k: "cyl", s: [0.25, 6, 0.25], p: [0, 49.6, 0.9], c: DK },
  ...cabinet(3.2, 5, 2.2, 6.4, 3.2),
];
export const MAST_RADAR_Y = 48.2, MAST_CAM: [number, number, number] = [6.6, 38.9, 0];
/** Radar: a flat panel antenna on a pan mount. Origin at the pivot, panel faces +x. */
export const RADAR_HEAD = build([
  { k: "cyl", s: [1.5, 1.8, 1.5], p: [0, -0.9, 0], c: DK, seg: 8 },
  { s: [1.3, 3.0, 4.6], p: [0, 1.4, 0], c: "#5d6370" },
  { s: [0.7, 4.2, 7.0], p: [0.9, 1.6, 0], c: WH },
  { s: [0.72, 0.4, 7.0], p: [0.9, -0.3, 0], c: C.sys },
]);
/** Day and heat camera: twin lenses in one housing on a pan-and-tilt yoke. Origin at the pan pivot (it hangs below), looks along +x. */
export const PTZ = build([
  { k: "cyl", s: [1.6, 1.0, 1.6], p: [0, -0.5, 0], c: DK, seg: 8 },
  { s: [1.8, 0.6, 5.2], p: [0, -1.2, 0], c: STD }, { s: [1.6, 3.4, 0.5], p: [0, -3, 2.5], c: STD }, { s: [1.6, 3.4, 0.5], p: [0, -3, -2.5], c: STD },
  { s: [5.4, 2.8, 4.2], p: [0.5, -3.3, 0], c: WH, r: [0, 0, -0.16] },
  { s: [6.2, 0.3, 4.5], p: [0.9, -1.85, 0], c: "#d9dbe0", r: [0, 0, -0.16] },
  { k: "cyl", s: [1.9, 0.7, 1.9], p: [3.25, -3.75, -0.95], c: LENS, r: [0, 0, H2 - 0.16], seg: 10 },
  { k: "cyl", s: [1.4, 0.7, 1.4], p: [3.25, -3.75, 1.15], c: HEAT, r: [0, 0, H2 - 0.16], seg: 10 },
]);
/** Tethered drone: larger airframe, heat camera on a gimbal. Origin at the body centre. */
export const TDRONE = build([
  { s: [5.4, 1.9, 5.4], p: [0, 0, 0], c: WH },
  { s: [5.6, 0.5, 5.6], p: [0, 1.1, 0], c: C.sys },
  { s: [24, 0.7, 1.2], p: [0, 0.2, 0], c: DK, r: [0, Math.PI / 4, 0] }, { s: [24, 0.7, 1.2], p: [0, 0.2, 0], c: DK, r: [0, -Math.PI / 4, 0] },
  ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([a, b]) => [
    { k: "cyl", s: [1.8, 1.8, 1.8], p: [a * 8.2, 0.9, b * 8.2], c: STD, seg: 8 } as Part,
    { k: "cyl", s: [10, 0.14, 10], p: [a * 8.2, 2.0, b * 8.2], c: "#c3c8d2", seg: 14 } as Part,
    { s: [0.4, 3.2, 0.4], p: [a * 3.6, -2.4, b * 2.6], c: DK } as Part,
  ]),
  { s: [9, 0.4, 0.5], p: [0, -4, 2.6], c: DK }, { s: [9, 0.4, 0.5], p: [0, -4, -2.6], c: DK },
  { s: [2.2, 2.2, 2.2], p: [1.2, -2, 0], c: DK }, { k: "cyl", s: [1.3, 0.6, 1.3], p: [2.4, -2.2, 0], c: HEAT, r: [0, 0, H2 - 0.5] },
  { s: [0.6, 0.6, 0.6], p: [-2.9, 0, 2.9], c: C.bad }, { s: [0.6, 0.6, 0.6], p: [-2.9, 0, -2.9], c: C.ok },
]);
/** Ground station: landing pad, cabinet, cable reel, generator. The cable leaves the reel at TETHER_REEL. */
export const TETHER_REEL: [number, number, number] = [-7, 5.4, 0];
export const TETHER_BASE: Part[] = [
  { k: "cyl", s: [20, 0.5, 20], p: [3, 0.25, 0], c: "#5d6370", seg: 8 },
  { s: [11, 0.12, 1.2], p: [3, 0.56, 0], c: C.yellow }, { s: [1.2, 0.12, 11], p: [3, 0.56, 0], c: C.yellow },
  { s: [3.6, 0.6, 5.4], p: [-7, 0.3, 0], c: CON },
  { s: [0.5, 4.2, 0.5], p: [-7, 2.4, 2.3], c: STD }, { s: [0.5, 4.2, 0.5], p: [-7, 2.4, -2.3], c: STD },
  { k: "wheel", s: [4.4, 4.4, 3.4], p: [-7, 3.4, 0], c: "#e07b2a", seg: 12 },
  { k: "wheel", s: [5.4, 5.4, 0.35], p: [-7, 3.4, 1.9], c: DK, seg: 12 }, { k: "wheel", s: [5.4, 5.4, 0.35], p: [-7, 3.4, -1.9], c: DK, seg: 12 },
  ...cabinet(7, 5.4, 4.2, -15, 0),
  { s: [4.4, 3.2, 3], p: [-15, 1.6, 7], c: "#7c828e" }, { s: [1, 1.2, 1], p: [-14, 3.6, 7], c: DK },
];
/** Survey drone: a small free-flying quad with a camera looking straight down. */
export const SDRONE = build([
  { s: [4, 1.3, 3], p: [0, 0, 0], c: "#f0a23a" },
  { s: [15, 0.5, 0.9], p: [0, 0.3, 0], c: DK, r: [0, Math.PI / 4, 0] }, { s: [15, 0.5, 0.9], p: [0, 0.3, 0], c: DK, r: [0, -Math.PI / 4, 0] },
  ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([a, b]) => [
    { k: "cyl", s: [1.2, 1.2, 1.2], p: [a * 5.2, 0.7, b * 5.2], c: STD, seg: 8 } as Part,
    { k: "cyl", s: [6.4, 0.12, 6.4], p: [a * 5.2, 1.4, b * 5.2], c: "#c3c8d2", seg: 12 } as Part,
  ]),
  { s: [1.5, 1.4, 1.5], p: [0, -1.2, 0], c: DK }, { k: "cyl", s: [1.0, 0.5, 1.0], p: [0, -2.0, 0], c: LENS },
]);
/** Radio gateway: slim mast, outdoor enclosure, whip antenna, small solar panel. */
export const GATEWAY_MAST: Part[] = [
  ...pole(30, 1.0, ST),
  { s: [2.6, 3.4, 1.6], p: [1.3, 25, 0], c: WH }, { s: [2.8, 0.35, 1.8], p: [1.3, 26.9, 0], c: C.sys },
  { k: "cyl", s: [0.9, 1.2, 0.9], p: [0, 31.2, 0], c: DK }, { k: "cyl", s: [0.4, 9, 0.4], p: [0, 36.2, 0], c: WH },
  { s: [4.6, 0.3, 3.2], p: [-1.6, 19.4, 0], c: "#1c2c52", r: [0, 0, 0.42] }, { s: [0.4, 1.6, 0.4], p: [-0.8, 18.6, 0], c: STD },
  { s: [1.6, 2.4, 1.6], p: [-1.2, 5, 0], c: "#c9ccd2" },
];
/** An opened length of the fibre trench: spoil on both sides, sand bed, orange duct. Lies along x, centred on the origin. */
export const fibreTrench = (len: number): Part[] => [
  { k: "ridge", s: [len, 6.4, 11], p: [0, 1.6, 8.2], c: "#b79f7c" }, { k: "ridge", s: [len, 5.4, 10], p: [0, 1.35, -7.8], c: "#a8916d" },
  { k: "ridge", s: [len * 0.4, 4.4, 8], p: [-len * 0.2, 1.3, 9.6], c: "#c4ad8a" }, { k: "ridge", s: [len * 0.3, 4, 7], p: [len * 0.24, 1.1, -9], c: "#b9a27e" },
  { s: [len, 0.5, 7], p: [0, 0.3, 0], c: "#5d4d3a" },
  { s: [len, 0.3, 3.2], p: [0, 0.6, 0], c: "#d9c9a2" },
  rod(len, 1.3, [0, 1.35, 0], "#e07b2a"),
  ...[-0.5, 0.5].map((k) => ({ s: [0.6, 4.6, 0.6], p: [k * (len + 3), 2.3, 6], c: C.yellow } as Part)),
  ...[-0.5, 0.5].map((k) => ({ s: [0.7, 1, 0.7], p: [k * (len + 3), 5, 6], c: C.bad } as Part)),
];

// ---------- crusher: belt weigher and sampler (belt frame: x along the belt, y up, z across; belt top at y = 0.75) ----------
export const BELT_WEIGHER = build([
  ...[-2.8, 0, 2.8].map((x) => ({ k: "wheel", s: [1.2, 1.2, 8.2], p: [x, -1.3, 0], c: "#c9cdd5", seg: 10 } as Part)),
  ...[3.6, -3.6].map((z) => ({ s: [8.4, 0.6, 0.6], p: [0, -2.2, z], c: C.yellow } as Part)),
  ...[3.6, -3.6].map((x) => ({ s: [0.6, 0.6, 7.8], p: [x, -2.2, 0], c: C.yellow } as Part)),
  ...[3.6, -3.6].flatMap((x) => [3.6, -3.6].map((z) => ({ s: [1.1, 1.0, 1.1], p: [x, -3.0, z], c: C.sys } as Part))),
  ...[4.2, -4.2].map((z) => ({ s: [11, 0.5, 0.5], p: [0, -3.75, z], c: ST } as Part)),
  ...[5, -5].flatMap((x) => [4.2, -4.2].map((z) => ({ s: [0.4, 3.6, 0.4], p: [x, -2.2, z], c: ST } as Part))),
  { k: "wheel", s: [1.5, 1.5, 0.5], p: [6.4, -1.45, 2.4], c: DK, seg: 10 }, { s: [1.8, 0.3, 0.3], p: [5.6, -2.3, 2.4], c: STD, r: [0, 0, 0.6] },
  // integrator box on the walkway side
  { s: [0.4, 3.4, 0.4], p: [-6, -1.6, -4.6], c: ST }, { s: [2.2, 3.0, 1.2], p: [-6, 1.4, -4.9], c: WH }, { s: [2.4, 0.3, 1.4], p: [-6, 3.05, -4.9], c: C.sys },
  { s: [1.4, 0.9, 0.1], p: [-6, 1.8, -5.52], c: "#0d1a13" },
]);
/** Sampler frame, chute, divider and platform. Vertical (not pitched with the belt); origin on the belt centre line at belt-top height. Sample leaves on the -z side. */
export const SAMPLER_AXIS_Y = 5.4, SAMPLER_POT: [number, number, number] = [0, -12.2, -9];
export const SAMPLER_FRAME = build([
  ...[3.6, -3.6].flatMap((x) => [4.8, -4.8].map((z) => ({ s: [0.6, 12.5, 0.6], p: [x, 3.2, z], c: ST } as Part))),
  ...[4.8, -4.8].map((z) => ({ s: [7.8, 0.6, 0.6], p: [0, 9.4, z], c: ST } as Part)), ...[3.6, -3.6].map((x) => ({ s: [0.6, 0.6, 10.2], p: [x, 9.4, 0], c: ST } as Part)),
  { s: [8.4, 0.3, 10.8], p: [0, 9.9, 0], c: WH },
  // drive
  { s: [2.6, 2.6, 2.6], p: [0, SAMPLER_AXIS_Y, 6.4], c: WH }, { s: [2.8, 0.35, 2.8], p: [0, SAMPLER_AXIS_Y + 1.5, 6.4], c: C.sys },
  rod(7.6, 0.5, [0, SAMPLER_AXIS_Y, 0], DK),
  { s: [0.5, 0.8, 0.8], p: [3.6, SAMPLER_AXIS_Y, 0], c: STD }, { s: [0.5, 0.8, 0.8], p: [-3.6, SAMPLER_AXIS_Y, 0], c: STD },
  // chute, divider, platform
  { s: [3.4, 2.8, 2.2], p: [0, 1.2, -5.4], c: "#7d8390" },
  { s: [2.4, 9.6, 1.8], p: [0, -3.8, -7.3], c: "#8a909c", r: [0.36, 0, 0] },
  { k: "cyl", s: [3.2, 2.4, 3.2], p: [0, -9.4, -9], c: WH, seg: 10 }, { k: "cyl", s: [3.4, 0.35, 3.4], p: [0, -8.1, -9], c: C.sys, seg: 10 },
  { s: [8, 0.3, 6], p: [0, -14.2, -8.6], c: ST },
  ...[3.8, -3.8].flatMap((x) => [-5.8, -11.4].map((z) => ({ s: [0.3, 14.4, 0.3], p: [x, -7.1, z], c: ST } as Part))),
  { s: [8, 0.3, 0.3], p: [0, -11.2, -11.4], c: ST }, { s: [0.3, 0.3, 5.6], p: [3.8, -11.2, -8.6], c: ST }, { s: [0.3, 0.3, 5.6], p: [-3.8, -11.2, -8.6], c: ST },
]);
/** The cutter: an arm with a scoop, swinging about the belt's long axis. Origin at the axis, arm hanging down. */
export const SAMPLER_CUTTER = build([
  rod(1.8, 1.6, [0, 0, 0], DK, 10),
  { s: [0.8, 3.6, 0.8], p: [0, -2.0, 0], c: C.yellow },
  { s: [2.4, 1.3, 0.3], p: [0, -4.1, 0.9], c: C.yellow }, { s: [0.3, 1.3, 1.8], p: [1.2, -4.1, 0], c: C.yellow }, { s: [0.3, 1.3, 1.8], p: [-1.2, -4.1, 0], c: C.yellow },
  { s: [2.4, 0.3, 1.8], p: [0, -3.5, 0], c: "#c98a14" },
]);
/** Sample sealing bench on a platform hung beside the sampler's (sampler frame; origin as SAMPLER_FRAME), with a camera looking down on it. */
export const SEAL_BENCH: [number, number, number] = [-7, -12.5, -8.6], SEAL_CAM: [number, number, number] = [-7, -6.6, -8.6];
export const SEAL_KIT = build([
  { s: [6, 0.3, 6], p: [-7, -14.2, -8.6], c: ST },
  ...[-9.8, -4.2].flatMap((x) => [-5.8, -11.4].map((z) => ({ s: [0.3, 14.4, 0.3], p: [x, -7.1, z], c: ST } as Part))),
  { s: [6, 0.3, 0.3], p: [-7, -11.2, -11.4], c: ST },
  // bench and sealer
  { s: [3.6, 0.3, 2.6], p: [-7, -12.95, -8.6], c: "#d7d3c8" },
  ...[-8.6, -5.4].flatMap((x) => [-7.6, -9.6].map((z) => ({ s: [0.25, 1.0, 0.25], p: [x, -13.6, z], c: STD } as Part))),
  { s: [1.0, 0.7, 1.6], p: [-8.2, -12.45, -8.6], c: DK }, { s: [1.1, 0.12, 1.7], p: [-8.2, -12.05, -8.6], c: C.sys },
  // camera over the bench, looking straight down
  { s: [0.3, 7.6, 0.3], p: [-9.6, -10.3, -11.2], c: STD }, { s: [0.3, 0.3, 2.9], p: [-9.6, -6.6, -9.9], c: STD }, { s: [2.7, 0.3, 0.3], p: [-8.3, -6.6, -8.6], c: STD },
  { s: [1.3, 1.5, 1.3], p: SEAL_CAM, c: WH }, { k: "cyl", s: [0.9, 0.3, 0.9], p: [SEAL_CAM[0], SEAL_CAM[1] - 0.85, SEAL_CAM[2]], c: LENS, seg: 10 },
  { s: [1.7, 0.2, 1.7], p: [SEAL_CAM[0], SEAL_CAM[1] + 0.85, SEAL_CAM[2]], c: "#d9dbe0" },
]);
/** A sample bag on the bench: white, with a QR label and a blue seal strip. Origin on the bench top. */
export const SAMPLE_BAG = build([
  { s: [1.3, 1.5, 0.8], p: [0, 0.75, 0], c: WH },
  { s: [1.35, 0.25, 0.85], p: [0, 1.45, 0], c: C.sys },
  { s: [0.75, 0.75, 0.05], p: [0, 0.75, 0.42], c: "#15161a" },
  ...[[-0.2, 0.95], [0.2, 0.95], [-0.2, 0.55]].map(([x, y]) => ({ s: [0.22, 0.22, 0.06], p: [x, y, 0.43], c: WH } as Part)),
]);
export const SAMPLE_POT = build([
  { k: "cyl", s: [2.5, 3.0, 2.5], p: [0, 0, 0], c: "#3d414b", seg: 10 },
  { k: "cyl", s: [2.6, 0.3, 2.6], p: [0, 0.6, 0], c: "#8d939e", seg: 10 },
  { s: [0.2, 1.0, 1.0], p: [1.3, 0.2, 0], c: WH },
]);

// ---------- rail ----------
/** In-motion rail scale: ballast, sleepers, running rails, the instrumented weigh sleepers, wayside cabinet, wagon number reader. Track along x; equipment on the -z side. */
export const RAIL_SCALE: Part[] = [
  { s: [84, 0.3, 9.6], p: [0, 2.05, 0], c: "#a59f93" },
  ...Array.from({ length: 28 }, (_, i) => -40.5 + i * 3).map((x) => ({ s: [1.2, 0.3, 8.6], p: [x, 2.3, 0], c: Math.abs(x) < 9 ? C.yellow : "#8a8377" } as Part)),
  { s: [84, 0.55, 0.5], p: [0, 2.6, 1.95], c: "#4b4d55" }, { s: [84, 0.55, 0.5], p: [0, 2.6, -1.95], c: "#4b4d55" },
  ...[-7.5, -4.5, -1.5, 1.5, 4.5, 7.5].flatMap((x) => [2.9, -2.9].map((z) => ({ s: [1.0, 0.6, 1.0], p: [x, 2.6, z], c: C.sys } as Part))),
  { s: [0.4, 0.4, 12], p: [0, 2.2, -10], c: DK },
  ...cabinet(5, 6.4, 3.4, 0, -17.5),
  // boards at each end of the weigh zone
  ...[-22, 22].flatMap((x) => [{ s: [0.4, 6, 0.4], p: [x, 3, -8], c: STD } as Part, { s: [0.3, 2.4, 2.4], p: [x, 6.4, -8], c: WH } as Part, { s: [0.32, 0.6, 2.4], p: [x, 6.4, -8], c: C.sys } as Part]),
  // wagon number reader: camera at wagon-side height with a lamp panel, looking across the track
  { s: [2.6, 1.2, 2.6], p: [16, 0.6, -15], c: CON }, { k: "cyl", s: [0.9, 11, 0.9], p: [16, 6.1, -15], c: STD, seg: 8 },
  { s: [1.9, 1.8, 4.2], p: [16, 10.6, -13.6], c: WH }, { s: [2.3, 0.25, 4.8], p: [16, 11.6, -13.2], c: "#d9dbe0" },
  { s: [1.7, 1.6, 0.3], p: [16, 10.6, -11.4], c: LENS }, { k: "cyl", s: [0.9, 0.5, 0.9], p: [16, 10.6, -11.2], c: "#3d4f6b", r: [H2, 0, 0] },
  { s: [3.2, 2.2, 0.4], p: [16, 7.6, -14.4], c: DK }, { s: [2.8, 1.8, 0.1], p: [16, 7.6, -14.15], c: IR },
];
/** Wagon tippler at the plant. Track along x at deck height `deck`; the wagon is turned toward +z and empties into the hopper below. */
export const TIPPLER_AXIS = 5.9; // rotation axis above rail level
export const tipplerBase = (deck: number): Part[] => [
  // approach embankments either side of the bay
  ...[1, -1].flatMap((d) => [
    { s: [58, deck, 24], p: [d * 41, deck / 2, 0], c: "#c9c4b6" } as Part,
    { s: [70, deck, 16], p: [d * 104, deck / 2 - 0.3, 0], c: "#cdbf9e" } as Part,
    { s: [58, 0.6, 24], p: [d * 41, deck + 0.05, 0], c: "#b9b4a8" } as Part,
    { s: [127, 0.5, 0.5], p: [d * 75.5, deck + 0.6, 1.95], c: "#4b4d55" } as Part, { s: [127, 0.5, 0.5], p: [d * 75.5, deck + 0.6, -1.95], c: "#4b4d55" } as Part,
    ...Array.from({ length: 30 }, (_, i) => ({ s: [1.2, 0.3, 8], p: [d * (14 + i * 4.2), deck + 0.36, 0], c: "#8a8377" } as Part)),
    // roller supports under each ring
    { s: [2.4, 3, 4], p: [d * 10.6, deck - 1.3, 5.4], c: STD } as Part, { s: [2.4, 3, 4], p: [d * 10.6, deck - 1.3, -5.4], c: STD } as Part,
    { s: [3, deck - 3.7, 16], p: [d * 10.6, (deck - 3.7) / 2, 0], c: "#b9b4a8" } as Part,
  ]),
  // bay: back wall, floor, hopper, belt out
  { s: [24, deck, 2], p: [0, deck / 2, -11], c: "#bdb8ab" },
  { s: [24, 0.6, 24], p: [0, 0.3, 0], c: "#9d988c" },
  { k: "cone", s: [22, 8.5, 22], p: [0, 5.2, 1.5], c: "#565a66", seg: 4, r: [Math.PI, Math.PI / 4, 0] },
  { s: [16.5, 0.5, 0.8], p: [0, 9.5, 9.4], c: C.yellow }, { s: [16.5, 0.5, 0.8], p: [0, 9.5, -6.4], c: C.yellow }, { s: [0.8, 0.5, 16.6], p: [7.8, 9.5, 1.5], c: C.yellow }, { s: [0.8, 0.5, 16.6], p: [-7.8, 9.5, 1.5], c: C.yellow },
  { s: [5, 1.4, 34], p: [0, 0.9, 20], c: "#3a3d45" }, { s: [3.6, 0.5, 34], p: [0, 1.8, 20], c: C.coal },
  { k: "wheel", s: [2, 2, 5], p: [0, 1.2, 37], c: "#33363d", seg: 10, r: [0, H2, 0] },
  // control cabin and wagon number reader on the deck
  { s: [9, 7, 7], p: [-30, deck + 3.5, -7.5], c: WH }, { s: [9.6, 0.8, 7.6], p: [-30, deck + 7.4, -7.5], c: C.sys }, { s: [6, 2.6, 0.2], p: [-30, deck + 4.4, -3.95], c: C.glass },
  { k: "cyl", s: [0.9, 11, 0.9], p: [-17, deck + 5.5, 9.5], c: STD, seg: 8 },
  { s: [1.9, 1.8, 4.0], p: [-17, deck + 10.4, 8.4], c: WH }, { s: [1.7, 1.6, 0.3], p: [-17, deck + 10.4, 6.3], c: LENS }, { s: [2.3, 0.25, 4.6], p: [-17, deck + 11.4, 8.2], c: "#d9dbe0" },
  // load cells under the cradle bearings
  ...[1, -1].flatMap((d) => [5.4, -5.4].map((z) => ({ s: [3.2, 0.9, 2.2], p: [d * 10.6, deck - 3.25, z], c: C.sys } as Part))),
  // wagon camera: a post on the back wall and an arm over the cradle, looking down into the wagon
  { s: [0.9, 21, 0.9], p: [0, deck + 10.5, -11.2], c: STD }, { s: [0.8, 0.8, 11.6], p: [0, deck + 21, -5.6], c: STD },
  { s: [1.8, 2.4, 1.8], p: TIP_CAM(deck), c: WH }, { k: "cyl", s: [1.2, 0.4, 1.2], p: [0, TIP_CAM(deck)[1] - 1.35, 0], c: LENS, seg: 10 },
  { s: [2.4, 0.25, 2.4], p: [0, TIP_CAM(deck)[1] + 1.3, 0], c: "#d9dbe0" },
  // rotation logger: an angle sensor on the drive-end roller, wired to a box beside the track
  { k: "cyl", s: [1.4, 1.3, 1.4], p: [12.1, deck + 0.75, 5.4], c: C.sys, r: [0, 0, H2], seg: 10 },
  { s: [3.4, 0.3, 0.3], p: [14.3, deck + 0.3, 5.4], c: DK }, { s: [0.3, 0.3, 4.4], p: [16, deck + 0.3, 7.6], c: DK },
  ...cabinet(2.2, 3.0, 1.6, 16, 10).map((pt) => ({ ...pt, p: [pt.p[0], pt.p[1] + deck, pt.p[2]] } as Part)),
];
/** Where the tippler's wagon camera hangs (tippler frame), and the rotation logger's box. */
export const TIP_CAM = (deck: number): [number, number, number] => [0, deck + 19.4, 0];
export const TIP_LOG: [number, number] = [16, 10];
/** The turning cradle: two end rings, the platform with its rails, side beam and top clamps. Origin on the rotation axis. */
export const TIPPLER_CRADLE = build([
  { k: "torus", s: [16.4, 16.4, 16.4], p: [10.6, 0, 0], c: C.yellow }, { k: "torus", s: [16.4, 16.4, 16.4], p: [-10.6, 0, 0], c: C.yellow },
  { s: [22, 0.8, 6.6], p: [0, -TIPPLER_AXIS - 0.4, 0], c: "#5d6370" },
  { s: [22, 0.5, 0.5], p: [0, -TIPPLER_AXIS + 0.25, 1.95], c: "#4b4d55" }, { s: [22, 0.5, 0.5], p: [0, -TIPPLER_AXIS + 0.25, -1.95], c: "#4b4d55" },
  { s: [22, 0.7, 0.6], p: [0, -3.4, 3.5], c: C.yellow }, { s: [22, 0.7, 0.6], p: [0, 0.6, 3.5], c: C.yellow },
  ...[-7, 0, 7].map((x) => ({ s: [0.6, 4.6, 0.5], p: [x, -1.4, 3.5], c: C.yellow } as Part)),
  ...[6.4, -6.4].flatMap((x) => [{ s: [1.2, 0.8, 7], p: [x, 3.4, 0], c: "#b77d12" } as Part, { s: [1.2, 10, 0.6], p: [x, -1.4, -3.5], c: "#b77d12" } as Part]),
  { s: [21.2, 0.7, 0.7], p: [0, -7.6, 0], c: C.yellow }, { s: [21.2, 0.7, 0.7], p: [0, 5.6, -5.6], c: C.yellow },
  ...[10.6, -10.6].flatMap((x) => [{ s: [0.6, 15.8, 0.6], p: [x, 0, -3.5], c: C.yellow } as Part, { s: [0.6, 0.6, 7.6], p: [x, -TIPPLER_AXIS - 0.6, 0], c: C.yellow } as Part]),
]);

// ---------- devices that ride on a tipper, drawn much enlarged beside it ----------
/** Windscreen tag: a sticker with its printed antenna and chip. Faces +z. */
export const TAG_BIG = build([
  { s: [9.4, 5, 0.2], p: [0, 0, -0.1], c: "#9fb4d6" },
  { s: [9, 4.6, 0.25], p: [0, 0, 0], c: "#efe6c8" },
  ...[1.3, 0.5, -0.3].map((y) => ({ s: [7.2, 0.3, 0.3], p: [0, y, 0.05], c: "#b08d3c" } as Part)),
  { s: [0.3, 1.9, 0.3], p: [3.45, 0.5, 0.05], c: "#b08d3c" }, { s: [0.3, 1.9, 0.3], p: [-3.45, 0.5, 0.05], c: "#b08d3c" },
  { s: [1.1, 1.1, 0.4], p: [0, 0.5, 0.06], c: DK },
  { s: [5.2, 0.5, 0.3], p: [0, -1.5, 0.05], c: C.sys },
]);
/** GPS tracker: a sealed box with mounting ears, status light and cable. */
export const GPS_BIG = build([
  { s: [7, 2.8, 4.6], p: [0, 0, 0], c: "#30333c" },
  { s: [8.6, 0.5, 1.6], p: [0, -1.15, 0], c: "#3d414b" },
  ...[-2.2, -1.1, 0, 1.1, 2.2].map((x) => ({ s: [0.3, 0.3, 4.7], p: [x, 1.45, 0], c: "#454954" } as Part)),
  { s: [0.9, 0.5, 0.9], p: [2.5, 1.5, 1.4], c: "#39d98a" },
  { s: [3.2, 1.2, 0.1], p: [-1, 0, 2.34], c: WH },
  rod(2.4, 0.8, [-4.6, 0, 0], DK), rod(2.4, 0.35, [-6.6, -0.3, 0], DK),
]);
/** Body-up sensor: a tilt switch on a bracket, with an arrow for the direction it senses. */
export const TILT_BIG = build([
  { s: [0.6, 5, 4.4], p: [-1.8, 0, 0], c: ST },
  { s: [3.6, 2.8, 2.8], p: [0.3, 0, 0], c: C.yellow },
  { s: [3.8, 0.4, 3.0], p: [0.3, 1.5, 0], c: DK },
  { s: [0.5, 2.6, 0.5], p: [0.3, 3.4, 0], c: DK }, { k: "cone", s: [1.6, 1.8, 1.6], p: [0.3, 5.4, 0], c: DK, seg: 6 },
  rod(2.2, 0.4, [3.2, -0.6, 0], DK),
]);
/** Load sensor: a load cell clamped between the axle and the leaf spring, with its cable. */
export const LOAD_BIG = build([
  { s: [8.4, 0.7, 3.2], p: [0, 2.1, 0], c: "#3d414b" },
  { s: [7.6, 0.5, 2.8], p: [0, 2.8, 0], c: "#4a4f5a" },
  { k: "cyl", s: [3.4, 1.8, 3.4], p: [0, 0.9, 0], c: "#c9ced8", seg: 16 },
  { k: "cyl", s: [2.2, 0.3, 2.2], p: [0, 1.85, 0], c: C.sys, seg: 16 },
  { s: [9, 1.2, 2.2], p: [0, -0.6, 0], c: "#30333c" },
  rod(2.6, 0.35, [2.4, 1.1, 1.6], DK),
]);
/** Backup tracker: a palm-sized sealed unit with a light and a loop to fix it by. */
export const LORA_BIG = build([
  { s: [7, 1.6, 4.4], p: [0, 0, 0], c: "#eef0f3" },
  { s: [6.4, 1.8, 3.8], p: [0, 0, 0], c: "#dfe2e8" },
  { s: [1.6, 0.6, 1.6], p: [-4, 0, 0], c: "#c3c8d2" },
  { s: [0.8, 0.3, 0.8], p: [2.2, 0.95, 1.1], c: C.sys },
  { s: [3.4, 0.2, 0.25], p: [-0.6, 0.95, -0.9], c: "#8d939e" }, { s: [0.25, 0.2, 1.4], p: [1, 0.95, -0.3], c: "#8d939e" },
]);

/** A row of tipped waste-rock heaps. */
export const heap = (x: number, z: number, s: number, k: number): Part => ({ k: "cone", s: [30 * s, 12 * s, 30 * s], p: [x, 5.6 * s, z], c: ["#d0c1a2", "#c2b18f", "#b7a888", "#cbbb98"][k % 4], seg: 7, r: [0, k * 0.9, 0] });

export { build, merge, placed };
