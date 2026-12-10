"use client";
/**
 * The build tour's hardware and its "how it works" motion, stop by stop.
 * Every device stands at its anchor from lib/anchors (INDICATIVE positions). Static hardware is
 * merged into one mesh per site; only the parts that move are separate. Motion is a pure
 * function of the stop's local time (lib/buildTour), so a paused or captured frame is exact.
 * The text labels live in ui/Labels.tsx and read moving points from PT below.
 */
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as A from "../lib/anchors";
import { STRANGER_ID, TB, WAGON_K, WASTE_ID, buildNow, buildOnMap, buildRake, inBuild, stopL, wagonKD, type Slug } from "../lib/buildTour";
import { EX, FACE, LANE_V, PIT, RAKE, ROAD, SPUR, YARD, YARD_ANG, YARD_O, ZONE_R, clamp, groundH, lerp, ramp, smooth, type V2 } from "../lib/geo";
import { HERO } from "../lib/sim";
import { BUILD, clock, store } from "../lib/story";
import { roadTourD } from "../lib/buildTour";
import { truckPoint, truckPose } from "./Actors";
import { C, COAL, MAT, WAGON, WAGON_COAL, build, merge, placed, weighbridgeParts, type Part } from "./kit";
import * as K from "./kitBuild";
import { terrain } from "./mat";
import { chunk, puff } from "./Particles";
import { TIPPED } from "./Actors";
import { cable, hatch, sweep as sweepMat } from "./overlay";
import { dense, pile, strip } from "./Terrain";
import { GRIDS, PIT_RIM, pitDi } from "../lib/terrainData";

// ---------- shared bits ----------
const glow = (color: string, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
const solid = (color: string) => new THREE.MeshBasicMaterial({ color, toneMapped: false });
/** Hardware that should still read after dark: the same vertex-coloured material, lifted a little at night as if by a site lamp. */
const LIFT_U = { value: 0 };
const MAT_LIT = (() => {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLift = LIFT_U;
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uLift;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uLift;");
  };
  m.customProgramCacheKey = () => "kit-lit";
  return m;
})();
const LAMP = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 6, 3.6), toneMapped: false });
const RING = new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2);
const DISC = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
const ROD = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);
const BALL = new THREE.SphereGeometry(1, 12, 8);
const BOX_X = new THREE.BoxGeometry(1, 0.2, 1).translate(0.5, 0, 0); // grows along +x from its end
const BOX_Y = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); // grows up from its base
const UP = new THREE.Vector3(0, 1, 0);
/** A point on the ground, h metres above it (three.js axes). The yard and the siding are level pads at 0. */
const w3 = (p: V2, h = 0): [number, number, number] => [p[0], groundH(p) + h, -p[1]];
const v3 = (p: V2, h = 0) => new THREE.Vector3(p[0], groundH(p) + h, -p[1]);
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpD = new THREE.Vector3();

/** Moving points the labels follow (three.js world axes). Updated every frame by the components below. */
export const PT: Record<string, THREE.Vector3> = {};
const pt = (k: string) => (PT[k] ??= new THREE.Vector3(0, -1e5, 0));
["tag", "gps", "body", "lora", "sdrone", "tdrone", "intruder", "wagon", "tipWagon", "heap"].forEach(pt);

/** Stretch a unit rod (1 high, along y) between two points. */
function stretch(m: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, thick: number) {
  tmpD.copy(b).sub(a);
  const L = tmpD.length() || 1e-3;
  m.position.copy(a).addScaledVector(tmpD, 0.5);
  m.scale.set(thick, L, thick);
  m.quaternion.setFromUnitVectors(UP, tmpD.divideScalar(L));
}
/** A site's frame: origin at the anchor, +x along its heading, +z to its right. */
function Site({ s, h = 0, children }: { s: A.Site; h?: number; children: React.ReactNode }) {
  return <group position={[s.at[0], h, -s.at[1]]} rotation={[0, s.ang, 0]}>{children}</group>;
}
const Yard = ({ children }: { children: React.ReactNode }) => <group position={[YARD_O[0], 0, -YARD_O[1]]} rotation={[0, YARD_ANG, 0]}>{children}</group>;

/**
 * Expanding rings: "something was read / sent / felt here". Lies flat. With `every`, it repeats
 * between t0 and t1; otherwise it plays `waves` rings once from t0.
 */
function Ping({ stop, at, t0, t1, r = 22, color = C.sys, waves = 2, gap = 0.4, life = 0.95, every, follow }: { stop: Slug; at?: [number, number, number]; t0: number; t1?: number; r?: number; color?: string; waves?: number; gap?: number; life?: number; every?: number; follow?: () => THREE.Vector3 | null }) {
  const ms = useRef<(THREE.Mesh | null)[]>([]);
  const mats = useMemo(() => Array.from({ length: waves }, () => glow(color, 0)), [color, waves]);
  useFrame(() => {
    const l = stopL(stop);
    const p = follow && l >= 0 ? follow() : null;
    ms.current.forEach((m, k) => {
      if (!m) return;
      let x = l - t0 - k * gap;
      if (every && x >= 0 && l < (t1 ?? 1e9)) x = x % every;
      const u = x / life;
      m.visible = l >= 0 && u > 0 && u < 1 && (!follow || !!p);
      if (!m.visible) return;
      if (p) m.position.copy(p);
      m.scale.setScalar(r * (0.12 + 0.88 * u));
      mats[k].opacity = 0.9 * (1 - u) * Math.min(1, u * 6);
    });
  });
  return <>{mats.map((mat, k) => <mesh key={k} ref={(m) => { ms.current[k] = m; }} geometry={RING} material={mat} position={at} renderOrder={9} visible={false} />)}</>;
}
/** A short bright flash (a camera recording, or reading a wagon number). */
function Flash({ stop, at, times, size = 3.4, color = "#ffffff", life = 0.45 }: { stop: Slug; at: [number, number, number]; times: number[]; size?: number; color?: string; life?: number }) {
  const m = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => glow(color, 0), [color]);
  useFrame(() => {
    if (!m.current) return;
    const l = stopL(stop);
    let k = 0;
    if (l >= 0) times.forEach((t) => { const u = (l - t) / life; if (u > 0 && u < 1) k = Math.max(k, 1 - u); });
    m.current.visible = k > 0.01;
    if (!m.current.visible) return;
    m.current.scale.setScalar(size * (0.6 + 0.8 * (1 - k)));
    mat.opacity = 0.9 * k;
  });
  return <mesh ref={m} geometry={BALL} material={mat} position={at} renderOrder={10} visible={false} />;
}
/** Barrier arm that lifts by `open(l)` (0 shut, 1 up) during its stop and is shut otherwise. */
function Arm({ stop, open, position, rotY }: { stop: Slug; open: (l: number) => number; position: [number, number, number]; rotY: number }) {
  const g = useRef<THREE.Group>(null);
  useFrame(() => { if (g.current) { const l = stopL(stop); g.current.rotation.z = l >= 0 ? clamp(open(l)) * 1.38 : 0; } });
  return <group position={position} rotation={[0, rotY, 0]}><group ref={g}><mesh geometry={K.BARRIER_ARM} material={MAT} castShadow /></group></group>;
}
/** A flat patch that lights briefly, for "weight settled" on a scale deck. */
function DeckGlow({ stop, at, color = C.ok, size, position, rotY = 0 }: { stop: Slug; at: number; color?: string; size: [number, number]; position: [number, number, number]; rotY?: number }) {
  const m = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => glow(color, 0), [color]);
  useFrame(() => {
    if (!m.current) return;
    const l = stopL(stop), u = l >= 0 ? (l - at) / 1.6 : -1;
    m.current.visible = u > 0 && u < 1;
    if (m.current.visible) mat.opacity = 0.5 * Math.sin(u * Math.PI);
  });
  return <mesh ref={m} material={mat} position={position} rotation={[-Math.PI / 2, 0, rotY]} renderOrder={6} visible={false}><planeGeometry args={size} /></mesh>;
}

// ---------- enlarged details of the devices that ride on a tipper ----------
/** from = where the device sits, in the truck's frame. to = where its enlarged picture floats: [right, up] of the truck on screen, in metres. */
type CalloutDef = { key: string; geo: THREE.BufferGeometry; truck: number; from: [number, number, number]; to: [number, number]; show: (l: number) => number; scale?: number };
const camR = new THREE.Vector3(), camU = new THREE.Vector3();
const TILT = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, -0.55, 0));
const PLATE = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
const PLATE_RIM = glow(C.sys, 0.95);
const LEADER = solid("#2f6bff");
const CIRCLE = new THREE.CircleGeometry(1, 40), CIRCLE_RIM = new THREE.RingGeometry(0.95, 1.03, 48);
/** Each device is too small to see at this scale, so it is shown enlarged on a round plate, tied by a line to where it sits on the truck. */
function Callouts({ stop, defs }: { stop: Slug; defs: CalloutDef[] }) {
  const g = useRef<(THREE.Group | null)[]>([]), lead = useRef<(THREE.Mesh | null)[]>([]), dot = useRef<(THREE.Mesh | null)[]>([]), model = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(({ camera }) => {
    const l = stopL(stop);
    defs.forEach((d, i) => {
      const grp = g.current[i], ld = lead.current[i], dt = dot.current[i], md = model.current[i];
      if (!grp || !ld || !dt || !md) return;
      const k = l >= 0 ? clamp(d.show(l)) : 0;
      grp.visible = ld.visible = dt.visible = k > 0.01;
      if (k <= 0.01) { pt(d.key).set(0, -1e5, 0); return; }
      const p = truckPose(d.truck);
      truckPoint(p, d.from[0], d.from[1], d.from[2], tmpA);
      camR.setFromMatrixColumn(camera.matrixWorld, 0); camU.setFromMatrixColumn(camera.matrixWorld, 1);
      truckPoint(p, 0, 2 * EX, 0, tmpB).addScaledVector(camR, d.to[0]).addScaledVector(camU, d.to[1]);
      const e = smooth(k);
      grp.position.copy(tmpA).lerp(tmpB, e);
      grp.quaternion.copy(camera.quaternion);
      grp.scale.setScalar(Math.max(0.001, e));
      md.quaternion.copy(TILT);
      dt.position.copy(tmpA);
      // the line stops at the rim of the plate
      tmpD.copy(tmpA).sub(grp.position).normalize();
      tmpB.copy(grp.position).addScaledVector(tmpD, 10.2 * e);
      stretch(ld, tmpA, tmpB, 0.45);
      pt(d.key).copy(grp.position).addScaledVector(camU, 13.4);
    });
  });
  return (
    <>
      {defs.map((d, i) => (
        <group key={d.key}>
          <group ref={(x) => { g.current[i] = x; }} visible={false}>
            <mesh geometry={CIRCLE} material={PLATE} scale={10} renderOrder={12} />
            <mesh geometry={CIRCLE_RIM} material={PLATE_RIM} scale={10} renderOrder={13} />
            <mesh ref={(x) => { model.current[i] = x; }} geometry={d.geo} material={MAT} scale={(d.scale ?? 1) * 1.3} position={[0, 0, 7]} renderOrder={14} />
          </group>
          <mesh ref={(x) => { lead.current[i] = x; }} geometry={ROD} material={LEADER} visible={false} renderOrder={11} />
          <mesh ref={(x) => { dot.current[i] = x; }} geometry={BALL} material={LEADER} scale={1.1} visible={false} renderOrder={11} />
        </group>
      ))}
    </>
  );
}
const inOut = (a: number, b: number) => (l: number) => ramp(l, a, a + 0.5) - ramp(l, b, b + 0.4);

// ---------- 1. loading face ----------
function PitStop() {
  const defs = useMemo<CalloutDef[]>(() => [
    { key: "tag", geo: K.TAG_BIG, truck: HERO, from: [4.44 * EX, 3.15 * EX, 0.5 * EX], to: [25, 29], show: inOut(TB.pit.tag, TB.pit.leave + 0.5) },
    { key: "gps", geo: K.GPS_BIG, truck: HERO, from: [3.3 * EX, 2.3 * EX, -0.6 * EX], to: [0, 39], show: inOut(TB.pit.gps, TB.pit.leave + 0.7), scale: 0.95 },
    { key: "body", geo: K.TILT_BIG, truck: HERO, from: [-3.6 * EX, 1.5 * EX, 0.9 * EX], to: [-25, 29], show: inOut(TB.pit.body, TB.pit.leave + 0.9), scale: 0.95 },
  ], []);
  const gate = useMemo((): [number, number, number] => { const p = PIT.at(ZONE_R); return [p.x, p.h + 5, -p.y]; }, []);
  return (
    <>
      <Callouts stop="pit" defs={defs} />
      <Ping stop="pit" at={gate} t0={TB.pit.open} r={60} waves={3} />
    </>
  );
}

// ---------- 2. drone survey ----------
/** Colour for metres dug since the last survey: one warm ramp, pale to deep (the legend in ui/Labels uses the same stops). */
export const DUG_MAX = 6;
export const DUG_RAMP = ["#fff3c4", "#fdc65a", "#f08a1c", "#c2410c"];
const dugColor = (() => {
  const cs = DUG_RAMP.map((c) => new THREE.Color(c));
  return (m: number, out: THREE.Color) => { const u = clamp(m / DUG_MAX) * (cs.length - 1), i = Math.min(cs.length - 2, Math.floor(u)); return out.copy(cs[i]).lerp(cs[i + 1], u - i); };
})();
/** What the survey produces, built once: the point cloud in the order the drone sees it, and the change map draped on the floor and face. */
const SV = (() => {
  const S = A.SURVEY, c = new THREE.Color(), cool = new THREE.Color();
  // points: a jittered 7 m lattice over the flown block, kept where it lies inside the pit
  const pts: { s: number; x: number; y: number }[] = [];
  let seed = 11;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  for (let x = PIT_RIM.x0 - 20; x <= PIT_RIM.x1 + 20; x += 7) for (let y = PIT_RIM.y0 - 20; y <= PIT_RIM.y1 + 20; y += 7) {
    const px = x + (rnd() - 0.5) * 6, py = y + (rnd() - 0.5) * 6, when = S.when(px, py);
    if (when < 0 || pitDi(px, py) < -24) continue;
    pts.push({ s: when + (rnd() - 0.5) * 30, x: px, y: py });
  }
  pts.sort((p, q) => p.s - q.s);
  const pos = new Float32Array(pts.length * 3), col = new Float32Array(pts.length * 3), order = new Float32Array(pts.length);
  pts.forEach((p, i) => {
    const h = groundH([p.x, p.y]), d = S.dug(p.x, p.y);
    pos[i * 3] = p.x; pos[i * 3 + 1] = h + 1.2; pos[i * 3 + 2] = -p.y; order[i] = p.s;
    // height-tinted, cool: pale at the rim, bluer in the floor; the dug patch already shows warm
    cool.setRGB(0.62, 0.8, 1).lerp(c.setRGB(0.93, 0.97, 1), clamp((h + 41) / 48));
    if (d > 0.4) dugColor(d, c); else c.copy(cool);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  });
  const cloud = new THREE.BufferGeometry();
  cloud.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  cloud.setAttribute("color", new THREE.BufferAttribute(col, 3));
  // change map: on the terrain's own lattice and triangle split, so it lies exactly on the benches
  const PG = GRIDS.L2[0], E = PG.step, R = 190;
  const i0 = Math.floor((S.dugAt[0] - R - PG.x0) / E), i1 = Math.ceil((S.dugAt[0] + R - PG.x0) / E), j0 = Math.floor((S.dugAt[1] - R - PG.y0) / E), j1 = Math.ceil((S.dugAt[1] + R - PG.y0) / E), nx = i1 - i0, ny = j1 - j0;
  const mp: number[] = [], mc: number[] = [], mi: number[] = [], dv = new Float32Array((nx + 1) * (ny + 1));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const x = PG.x0 + (i0 + i) * E, y = PG.y0 + (j0 + j) * E, d = S.dug(x, y);
    dv[j * (nx + 1) + i] = d;
    mp.push(x, groundH([x, y]) + 0.7, -y);
    mc.push(d / DUG_MAX, 0, 0, 1); // metres dug, for the map's shader to band and contour
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * (nx + 1) + i;
    if (dv[k] <= 0 && dv[k + 1] <= 0 && dv[k + nx + 1] <= 0 && dv[k + nx + 2] <= 0) continue;
    mi.push(k, k + 1, k + nx + 1, k + 1, k + nx + 2, k + nx + 1);
  }
  const map = new THREE.BufferGeometry();
  map.setAttribute("position", new THREE.Float32BufferAttribute(mp, 3));
  map.setAttribute("color", new THREE.Float32BufferAttribute(mc, 4));
  map.setIndex(mi);
  return { cloud, order, map, n: pts.length };
})();
const N_SCAN = 22;
function SurveyStop() {
  const S = A.SURVEY;
  const drone = useRef<THREE.Mesh>(null), root = useRef<THREE.Group>(null), cloud = useRef<THREE.Points>(null), map = useRef<THREE.Mesh>(null), scan = useRef<THREE.Mesh>(null), rays = useRef<THREE.LineSegments>(null);
  const mats = useMemo(() => ({
    cloud: new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false }),
    map: (() => {
      // a change map as a surveyor draws it: one colour class per metre dug, a fine contour between classes
      const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const stops = DUG_RAMP.map((c) => { const k = new THREE.Color(c); return `vec3(${k.r.toFixed(4)}, ${k.g.toFixed(4)}, ${k.b.toFixed(4)})`; });
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace("#include <color_fragment>", `
          { float d = vColor.r * ${DUG_MAX.toFixed(1)}; float q = clamp((floor(d) + .5) / ${DUG_MAX.toFixed(1)}, 0., 1.) * 3.;
            vec3 rc = q < 1. ? mix(${stops[0]}, ${stops[1]}, q) : q < 2. ? mix(${stops[1]}, ${stops[2]}, q - 1.) : mix(${stops[2]}, ${stops[3]}, q - 2.);
            float w = fwidth(d) * 1.2 + .001; float ln = 1. - smoothstep(0., w, abs(fract(d + .5) - .5));
            rc = mix(rc, rc * .45, ln * .8 * step(.5, d));
            diffuseColor.rgb = rc; diffuseColor.a *= smoothstep(.12, .3, d) * .9; }`);
      };
      m.customProgramCacheKey = () => "dug-map";
      return m;
    })(),
    scan: glow("#c9f2ff", 0.95),
    rays: new THREE.LineBasicMaterial({ color: "#bfe9ff", transparent: true, opacity: 0.55, toneMapped: false }),
  }), []);
  // the scan line: a thin ribbon across the swath under the drone, laid on the ground each frame
  const geo = useMemo(() => {
    const scanG = new THREE.BufferGeometry();
    scanG.setAttribute("position", new THREE.BufferAttribute(new Float32Array((N_SCAN + 1) * 6), 3));
    const idx: number[] = [];
    for (let i = 0; i < N_SCAN; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    scanG.setIndex(idx);
    const rayG = new THREE.BufferGeometry();
    rayG.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
    return { scan: scanG, rays: rayG };
  }, []);
  const shown = useRef(-1);
  useFrame(() => {
    const l = stopL("survey");
    if (root.current) root.current.visible = l >= 0;
    if (l < 0) { pt("sdrone").set(0, -1e5, 0); return; }
    const u = clamp((l - TB.survey.fly0) / (TB.survey.fly1 - TB.survey.fly0)), s = u * S.total;
    const p = S.at(s), alt = S.alt + 1.5 * Math.sin(l * 1.2);
    if (drone.current) { drone.current.position.set(p.x, alt, -p.y); drone.current.rotation.set(0.04 * Math.sin(l * 3), p.ang, -0.08); }
    pt("sdrone").set(p.x, alt + 15, -p.y);
    // the cloud fills in behind the scan line
    let n = shown.current < 0 || SV.order[Math.max(0, shown.current - 1)] > s ? 0 : shown.current;
    while (n < SV.n && SV.order[n] <= s) n++;
    if (n !== shown.current) { shown.current = n; SV.cloud.setDrawRange(0, n); }
    const f = ramp(l, TB.survey.fill0, TB.survey.fill1);
    mats.cloud.opacity = 0.95 - 0.5 * f;
    mats.map.opacity = f;
    if (map.current) map.current.visible = f > 0.01;
    const scanning = u > 0 && u < 1;
    if (scan.current) scan.current.visible = scanning;
    if (rays.current) rays.current.visible = scanning;
    if (scanning) {
      const a = geo.scan.attributes.position as THREE.BufferAttribute, r = geo.rays.attributes.position as THREE.BufferAttribute;
      const fx = Math.cos(p.ang), fy = Math.sin(p.ang), half = S.gap * 0.52;
      for (let i = 0; i <= N_SCAN; i++) {
        const o = (i / N_SCAN - 0.5) * 2 * half, x = p.x - fy * o, y = p.y + fx * o;
        a.setXYZ(i * 2, x - fx * 1.6, groundH([x - fx * 1.6, y - fy * 1.6]) + 1.6, -(y - fy * 1.6));
        a.setXYZ(i * 2 + 1, x + fx * 1.6, groundH([x + fx * 1.6, y + fy * 1.6]) + 1.6, -(y + fy * 1.6));
      }
      a.needsUpdate = true;
      for (const [k, i] of [[0, 0], [1, N_SCAN]]) { r.setXYZ(k * 2, p.x, alt - 2, -p.y); r.setXYZ(k * 2 + 1, a.getX(i * 2), a.getY(i * 2), a.getZ(i * 2)); }
      r.needsUpdate = true;
    }
  });
  return (
    <group ref={root} visible={false}>
      <mesh ref={drone} geometry={K.SDRONE} material={MAT} scale={1.6} />
      <points ref={cloud} geometry={SV.cloud} material={mats.cloud} frustumCulled={false} renderOrder={6} />
      <mesh ref={map} geometry={SV.map} material={mats.map} renderOrder={5} visible={false} />
      <mesh ref={scan} geometry={geo.scan} material={mats.scan} frustumCulled={false} renderOrder={8} visible={false} />
      <lineSegments ref={rays} geometry={geo.rays} material={mats.rays} frustumCulled={false} renderOrder={8} visible={false} />
    </group>
  );
}

// ---------- 3. haul road: corridor and dump zone ----------
function HaulStop() {
  const heaps = useMemo(() => {
    const s = A.DUMP.stop;
    // earlier loads, tipped in rows either side of where the dumper stops and run together as they are on a real tip;
    // behind them the older ground has been dozed into a low, flat-topped lift
    const sp: { pts: V2[]; h: number | number[]; slope?: number; cap?: number }[] = [];
    let k = 0;
    for (const row of [-36, 38]) for (let i = 0; i < 6; i++) { const p = A.local(s, -72 + i * 25 + (row > 0 ? 11 : 0) + ((k * 5) % 7) - 3, row + ((k * 3) % 5) - 2), q = A.local(s, -72 + i * 25 + (row > 0 ? 11 : 0) + 7, row + (k % 2 ? 6 : -5)); sp.push({ pts: [p, q], h: [8.5 + ((k * 7) % 5) * 0.8, 6.5], slope: 0.78 }); k++; }
    sp.push({ pts: [A.local(s, 52, -44), A.local(s, 66, -6), A.local(s, 60, 40)], h: [9, 11, 8], slope: 0.7, cap: 7.5 });
    sp.push({ pts: [A.local(s, -96, -78), A.local(s, -30, -84), A.local(s, 40, -80)], h: [10, 12, 9], slope: 0.62, cap: 8 });
    return pile(sp, { step: 3.2, seed: 29, base: () => A.DUMP.h, lump: 0.2, erode: 0.2 });
  }, []);
  const ring = useMemo(() => Array.from({ length: 65 }, (_, i) => { const a = (i / 64) * Math.PI * 2; const p: V2 = [A.DUMP.c[0] + Math.cos(a) * A.DUMP.r * 1.25, A.DUMP.c[1] + Math.sin(a) * A.DUMP.r]; return [p[0], groundH(p) + 4, -p[1]] as [number, number, number]; }), []);
  const fresh = useRef<THREE.Mesh>(null), zone = useRef<THREE.Group>(null), fill = useRef<THREE.Mesh>(null);
  const at = useMemo(() => A.local(A.DUMP.stop, -5.4 * EX, 0), []);
  const fillMat = useMemo(() => hatch(C.sys, { opacity: 0.1, fill: 0.12, line: 1, period: 24 }), []);
  const heapMat = useMemo(() => terrain("dump"), []);
  const last = useRef(0);
  useFrame(() => {
    const l = stopL("haul");
    if (zone.current) zone.current.visible = l >= 0;
    const k = l >= 0 ? ramp(l, TB.haul.tip + 0.8, TB.haul.tipped) : inBuild() && buildNow().i > 2 ? 1 : 0;
    if (fresh.current) { fresh.current.visible = k > 0.02; fresh.current.scale.set(13 * (0.5 + 0.5 * k), 9 * Math.max(0.02, k), 13 * (0.5 + 0.5 * k)); }
    pt("heap").set(at[0], A.DUMP.h + 22, -at[1]);
    if (l < 0) return;
    fillMat.opacity = 0.12 + 0.2 * (ramp(l, TB.haul.tip, TB.haul.tip + 0.5) - ramp(l, TB.haul.tipped + 0.4, 9));
    if (l > TB.haul.tip + 0.7 && l < TB.haul.tipped && store.get().playing && clock.elapsed - last.current > 0.09) {
      last.current = clock.elapsed;
      puff(at[0] + (Math.random() - 0.5) * 14, A.DUMP.h + 6, -at[1] + (Math.random() - 0.5) * 14, { v: [(Math.random() - 0.5) * 8, 6 + Math.random() * 5, (Math.random() - 0.5) * 8], size: 8, grow: 14, life: 2.2, alpha: 0.3 });
    }
  });
  return (
    <>
      <mesh geometry={heaps} material={heapMat} castShadow receiveShadow />
      <mesh ref={fresh} geometry={TIPPED} position={w3(at, 0.3)} visible={false} castShadow><meshLambertMaterial color="#a39a8a" flatShading /></mesh>
      <group ref={zone} visible={false}>
        <Line points={ring} color={C.sys} lineWidth={2.5} dashed dashSize={16} gapSize={10} toneMapped={false} />
        <mesh ref={fill} geometry={DISC} material={fillMat} position={w3(A.DUMP.c, 1.2)} scale={[A.DUMP.r * 1.25, 1, A.DUMP.r]} renderOrder={5} />
      </group>
    </>
  );
}

// ---------- 4. side track, kept exit, village crossing ----------
const TRACK_MAT = terrain("road", { color: "#d2c8b2", transparent: true, depthWrite: false });
function CrossingsStop() {
  const geo = useMemo(() => {
    const g = A.EXIT_GATE, x = A.CROSSING_POLE;
    const tr = A.TRENCH;
    return {
      track: strip(A.SIDE_TRACK, 26, 1.2),
      statics: merge([
        // trench across the side track: dark cut, spoil on the far side, marker posts
        placed([
          { s: [9, 0.5, 44], p: [0, 1.5, 0], c: "#4d3f2f" }, { s: [5, 0.6, 40], p: [0, 1.55, 0], c: "#33291f" },
          { k: "ridge", s: [44, 9, 15], p: [14, 2.2, 0], c: "#b9a27e", r: [0, Math.PI / 2, 0] }, { k: "ridge", s: [30, 6.5, 11], p: [-11, 1.6, 4], c: "#a8916d", r: [0, Math.PI / 2, 0] },
          ...[-19, 19].flatMap((z) => [{ s: [0.7, 5, 0.7], p: [-17, 2.5, z], c: C.white } as Part, { s: [0.8, 1.2, 0.8], p: [-17, 4.4, z], c: C.bad } as Part]),
          { s: [0.4, 0.9, 38], p: [-17, 3.6, 0], c: C.bad },
        ], ...w3(tr.at), tr.ang),
        // kept exit: solar pole with camera and reader, barrier pedestal, stop line
        placed(K.SOLAR_POLE, ...w3(A.GATE_POLE), g.ang + Math.PI - 0.35),
        placed(K.BARRIER_POST, ...w3(A.GATE_BARRIER), g.ang),
        placed([{ s: [1.4, 0.2, 26], p: [0, 1.3, 0], c: C.white }], ...w3(A.local(g, -6, 0)), g.ang),
        // village crossing: one solar pole with camera and reader; no barrier
        placed(K.SOLAR_POLE, ...w3(x.at), x.ang + Math.PI + 0.5),
      ]),
    };
  }, []);
  const g = A.EXIT_GATE;
  const head = (s: V2, yaw: number, y: number, r = 4.6): [number, number, number] => [s[0] + Math.cos(yaw) * r, groundH(s) + y, -(s[1] + Math.sin(yaw) * r)];
  const gatePole = A.GATE_POLE, gateYaw = g.ang + Math.PI - 0.35, xYaw = A.CROSSING_POLE.ang + Math.PI + 0.5;
  const armAt = A.GATE_BARRIER;
  const lamp = useRef<THREE.Group>(null);
  useFrame(() => { if (lamp.current) lamp.current.visible = clock.night > 0.4; });
  return (
    <>
      <mesh geometry={geo.track} material={TRACK_MAT} renderOrder={2} receiveShadow />
      <mesh geometry={geo.statics} material={MAT_LIT} castShadow receiveShadow />
      <Arm stop="crossings" open={(l) => ramp(l, TB.crossings.up, TB.crossings.up + 0.8) - ramp(l, 8.6, 9.4)} position={w3(armAt, K.BARRIER_PIVOT)} rotY={g.ang + Math.PI / 2} />
      <Ping stop="crossings" at={head(gatePole, gateYaw, 11)} t0={TB.crossings.tag} r={26} />
      <Flash stop="crossings" at={head(gatePole, gateYaw, 15.6, 6.4)} times={[TB.crossings.cam]} />
      <Ping stop="crossings" at={head(A.CROSSING_POLE.at, xYaw, 11)} t0={TB.crossings.noTag} r={30} color={C.warn} waves={3} />
      <Flash stop="crossings" at={head(A.CROSSING_POLE.at, xYaw, 15.6, 6.4)} times={[TB.crossings.read]} />
      <Ping stop="crossings" t0={TB.crossings.alert} t1={12} every={1} r={46} color={C.bad} follow={() => { const p = truckPose(STRANGER_ID); return p.vis ? tmpA.set(p.x, p.h + 4, -p.y) : null; }} />
      <group ref={lamp} visible={false}>
        <mesh material={LAMP} position={head(A.CROSSING_POLE.at, xYaw, 18.4, 1.5)}><boxGeometry args={[1.6, 0.6, 1.6]} /></mesh>
        <mesh material={LAMP} position={head(gatePole, gateYaw, 18.4, 1.5)}><boxGeometry args={[1.6, 0.6, 1.6]} /></mesh>
      </group>
    </>
  );
}

const FIBRE_GLOW = solid("#38bdf8");
// ---------- 5. buried fibre ----------
const FIBRE_W = 1.5;
/** The cable's whole run, from its far end round the pit to the sensing box, with distance along it for each landmark. */
const FB = (() => {
  const F = A.FIBRE;
  const run = dense([...A.FIBRE_PTS.slice(0, -1), F.openA, F.openB, F.cab], 12);
  const cum = [0];
  for (let i = 1; i < run.length; i++) cum.push(cum[i - 1] + Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]));
  const dOf = (p: V2) => { let b = 0, bd = 1e18; run.forEach((q, i) => { const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (d < bd) { bd = d; b = i; } }); return cum[b]; };
  const total = cum[cum.length - 1], dA = dOf(F.openA), dB = dOf(F.openB);
  // the backfilled trench: everything except the length left open to show the cable
  const covered = [run.filter((_, i) => cum[i] <= dA - 3), run.filter((_, i) => cum[i] >= dB + 3)];
  // cable-route marker posts, about every 70 m
  const posts: V2[] = [];
  for (let d = 30; d < total - 20; d += 70) { if (d > dA - 12 && d < dB + 12) continue; const i = cum.findIndex((c) => c >= d), a = run[Math.max(0, i - 1)], b = run[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; posts.push([b[0] + ((b[1] - a[1]) / L) * 5, b[1] - ((b[0] - a[0]) / L) * 5]); }
  return { run, total, dHit: dOf(F.hit), covered, posts };
})();
function FibreStop() {
  const F = A.FIBRE;
  const cabAt: V2 = useMemo(() => [F.cab[0] + Math.sin(F.ang) * 9, F.cab[1] - Math.cos(F.ang) * 9], [F]);
  const geo = useMemo(() => ({
    statics: merge([
      placed(K.fibreTrench(60), ...w3(F.open), F.ang),
      placed([...K.cabinet(5.4, 7, 3.6), { s: [0.6, 9, 0.6], p: [4.6, 4.5, 0], c: "#6f7480" }, { s: [1.2, 1.2, 1.2], p: [4.6, 9.4, 0], c: C.sys }], ...w3(cabAt), F.ang + Math.PI / 2),
      ...FB.posts.map((p) => placed([{ s: [0.7, 3.4, 0.7], p: [0, 1.7, 0], c: "#d9d4c8" }, { s: [0.9, 1, 0.9], p: [0, 3.6, 0], c: "#f08a1c" }], ...w3(p), 0)),
    ]),
    // soil put back over the cable: a narrow, fresher strip of earth along the route
    scar: merge(FB.covered.filter((l) => l.length > 1).map((l) => strip(l, 8, 0.45))),
    cable: strip(FB.run, FIBRE_W, 1.3),
  }), [F, cabAt]);
  const mats = useMemo(() => ({ scar: terrain("scar", { color: "#9a8362", transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), cable: cable("#38bdf8", FIBRE_W, FB.total) }), []);
  const pin = useRef<THREE.Group>(null), lamp = useRef<THREE.Mesh>(null), root = useRef<THREE.Group>(null);
  const hit = useMemo(() => v3(F.hit, 2.2), [F]), cab = useMemo(() => v3(F.cab, 2.2), [F]);
  useFrame(() => {
    const l = stopL("fibre");
    if (root.current) root.current.visible = l >= 0;
    if (lamp.current) lamp.current.visible = clock.night > 0.4;
    if (l < 0) return;
    // the vibration's echo runs from where the vehicle crossed back to the box
    const u = (l - TB.fibre.pulse0) / (TB.fibre.pulse1 - TB.fibre.pulse0);
    mats.cable.U.uHead.value = u > 0 && u < 1 ? lerp(FB.dHit, FB.total, smooth(u)) : -1e4;
    mats.cable.U.uT.value = l;
    if (pin.current) { pin.current.visible = l >= TB.fibre.found; pin.current.scale.y = ramp(l, TB.fibre.found, TB.fibre.found + 0.5); }
  });
  return (
    <>
      <mesh geometry={geo.statics} material={MAT_LIT} castShadow receiveShadow />
      <mesh geometry={geo.scar} material={mats.scar} renderOrder={2} receiveShadow />
      <mesh ref={lamp} material={LAMP} position={w3(cabAt, 9.6)} visible={false}><boxGeometry args={[1.3, 0.6, 1.3]} /></mesh>
      <group ref={root} visible={false}>
        <mesh geometry={geo.cable} material={mats.cable.mat} renderOrder={9} />
        <group ref={pin} position={hit} visible={false}>
          <mesh material={solid(C.bad)} position={[0, 17, 0]}><boxGeometry args={[0.9, 34, 0.9]} /></mesh>
          <mesh material={solid(C.bad)} position={[0, 35, 0]} geometry={BALL} scale={2.4} />
        </group>
        <mesh geometry={BALL} material={FIBRE_GLOW} position={cab} scale={1.6} />
      </group>
      <Ping stop="fibre" at={[hit.x, hit.y + 0.2, hit.z]} t0={TB.fibre.hit} r={44} color={C.warn} waves={3} gap={0.35} life={1.2} />
      <Ping stop="fibre" at={[cab.x, cab.y + 0.8, cab.z]} t0={TB.fibre.pulse1} r={20} color="#38bdf8" />
    </>
  );
}

// ---------- 6. pilot mast and tethered drone ----------
const N_CABLE = 18;
/** The mast and the drone station share one level patch of ground. */
const HH = A.HOTSPOT_H;
function MastStop() {
  const geo = useMemo(() => merge([
    placed(K.MAST, A.PILOT_MAST[0], 0, -A.PILOT_MAST[1], 0.4),
    placed(K.TETHER_BASE, A.TETHER[0], 0, -A.TETHER[1], -0.5),
  ]), []);
  const camAt = useMemo(() => { const c = Math.cos(0.4), s = Math.sin(0.4); return new THREE.Vector3(A.PILOT_MAST[0] + c * K.MAST_CAM[0], K.MAST_CAM[1], -A.PILOT_MAST[1] - s * K.MAST_CAM[0]); }, []);
  const reel = useMemo(() => { const c = Math.cos(-0.5), s = Math.sin(-0.5); return new THREE.Vector3(A.TETHER[0] + c * K.TETHER_REEL[0], K.TETHER_REEL[1], -A.TETHER[1] - s * K.TETHER_REEL[0]); }, []);
  const pad = useMemo(() => { const c = Math.cos(-0.5), s = Math.sin(-0.5); return new THREE.Vector3(A.TETHER[0] + c * 3, 0, -A.TETHER[1] - s * 3); }, []);
  const radar = useRef<THREE.Mesh>(null), ptz = useRef<THREE.Mesh>(null), sweep = useRef<THREE.Mesh>(null), beam = useRef<THREE.Mesh>(null), drone = useRef<THREE.Mesh>(null), cable = useRef<THREE.InstancedMesh>(null), dbeam = useRef<THREE.Mesh>(null), lamps = useRef<THREE.Group>(null), live = useRef<THREE.Group>(null);
  const mats = useMemo(() => ({ sweep: sweepMat(C.sys, -0.32, 0.32, "view", 0.3), beam: glow("#ff5a4a", 0.5), dbeam: glow("#fff1b8", 0.06), cable: new THREE.MeshBasicMaterial({ color: "#1d1f26" }) }), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const pts = useMemo(() => Array.from({ length: N_CABLE + 1 }, () => new THREE.Vector3()), []);
  const sweepGeo = useMemo(() => new THREE.CircleGeometry(1, 40, -0.32, 0.64).rotateX(-Math.PI / 2), []);
  const coneGeo = useMemo(() => new THREE.ConeGeometry(1, 1, 20, 1, true).translate(0, -0.5, 0), []);
  useFrame(() => {
    const on = inBuild(), l = stopL("mast"), e = clock.elapsed;
    // in "Everything working together" the off-route scene drives the radar, camera and drone (scene/OffRoute)
    const ev = stopL("everything") >= 0;
    for (const r of [radar, ptz, drone, cable]) if (r.current) r.current.visible = !ev;
    if (lamps.current) lamps.current.visible = on && clock.night > 0.4;
    if (live.current) live.current.visible = l >= 0;
    // the drone flies whenever the tour is at the mine; its cable is always attached
    const sway = Math.sin(e * 0.7) * 4, bob = Math.sin(e * 1.1) * 1.6;
    const dp = tmpA.set(pad.x + sway, A.TETHER_H + bob, pad.z + Math.cos(e * 0.5) * 3);
    if (drone.current) { drone.current.position.copy(dp); drone.current.rotation.set(0.03 * Math.sin(e * 1.3), 0.6 + 0.2 * Math.sin(e * 0.3), 0.03 * Math.cos(e * 1.1)); }
    pt("tdrone").copy(dp).y += 15 + HH;
    if (cable.current && on) {
      // a taut tether with a little belly, drifting with the drone
      for (let i = 0; i <= N_CABLE; i++) {
        const u = i / N_CABLE, b = 4 * u * (1 - u);
        pts[i].set(lerp(reel.x, dp.x, u) - b * (7 + sway * 0.6), lerp(reel.y, dp.y - 4.4, u) - b * 5, lerp(reel.z, dp.z, u) + b * 3 * Math.sin(e * 0.9));
      }
      for (let i = 0; i < N_CABLE; i++) { stretch(dummy, pts[i], pts[i + 1], 0.5); dummy.updateMatrix(); cable.current.setMatrixAt(i, dummy.matrix); }
      cable.current.instanceMatrix.needsUpdate = true;
    }
    if (l < 0) { pt("intruder").set(0, -1e5, 0); return; }
    const p = truckPose(STRANGER_ID);
    const tx = p.x, tz = -p.y;
    pt("intruder").set(tx, p.h + 34, tz);
    const bearing = Math.atan2(-(tz - -A.PILOT_MAST[1]), tx - A.PILOT_MAST[0]); // heading from mast to target, as a rotation about y
    const scan = l < TB.mast.detect ? bearing + 1.3 - (l / TB.mast.detect) * 1.3 : bearing + 0.05 * Math.sin(e * 2);
    if (radar.current) radar.current.rotation.y = scan;
    if (sweep.current) { sweep.current.rotation.y = scan; mats.sweep.opacity = 0.3 + (l >= TB.mast.detect ? 0.14 : 0); }
    const lock = ramp(l, TB.mast.slew, TB.mast.lock);
    if (ptz.current) ptz.current.rotation.y = lerp(bearing + 2.2, bearing, lock);
    if (beam.current) {
      beam.current.visible = l >= TB.mast.lock;
      if (beam.current.visible) { tmpB.set(tx, p.h - HH + 9, tz); tmpD.copy(camAt).y -= 3.6; stretch(beam.current, tmpD.clone(), tmpB, 0.5); }
    }
    if (dbeam.current) {
      dbeam.current.visible = l >= TB.mast.drone;
      if (dbeam.current.visible) {
        tmpB.set(tx, p.h - HH + 2, tz);
        const a = dp.clone(); a.y -= 3;
        tmpD.copy(tmpB).sub(a);
        const L = tmpD.length();
        dbeam.current.position.copy(a);
        dbeam.current.scale.set(22, L, 22);
        dbeam.current.quaternion.setFromUnitVectors(UP, tmpD.divideScalar(-L));
      }
    }
  });
  return (
    <group position={[0, HH, 0]}>
      <mesh geometry={geo} material={MAT_LIT} castShadow receiveShadow />
      <mesh ref={radar} geometry={K.RADAR_HEAD} material={MAT_LIT} position={[A.PILOT_MAST[0], K.MAST_RADAR_Y, -A.PILOT_MAST[1]]} castShadow />
      <mesh ref={ptz} geometry={K.PTZ} material={MAT_LIT} position={camAt} rotation={[0, 0.4, 0]} castShadow />
      <mesh ref={drone} geometry={K.TDRONE} material={MAT_LIT} position={[pad.x, A.TETHER_H, pad.z]} />
      <instancedMesh ref={cable} args={[ROD, mats.cable, N_CABLE]} frustumCulled={false} />
      <group ref={lamps} visible={false}>
        <mesh material={LAMP} position={[A.PILOT_MAST[0], 41.2, -A.PILOT_MAST[1] + 2.4]}><boxGeometry args={[1.6, 0.7, 1.6]} /></mesh>
        <mesh material={LAMP} position={[A.PILOT_MAST[0] + 6, 7.6, -A.PILOT_MAST[1] - 3]}><boxGeometry args={[1.4, 0.6, 1.4]} /></mesh>
        <mesh material={LAMP} position={[reel.x - 6, 7.4, reel.z + 2]}><boxGeometry args={[1.6, 0.7, 1.6]} /></mesh>
      </group>
      <group ref={live} visible={false}>
        <mesh ref={sweep} geometry={sweepGeo} material={mats.sweep} position={[A.PILOT_MAST[0], 9, -A.PILOT_MAST[1]]} scale={[430, 1, 430]} renderOrder={5} />
        <mesh ref={beam} geometry={ROD} material={mats.beam} renderOrder={9} visible={false} />
        <mesh ref={dbeam} geometry={coneGeo} material={mats.dbeam} renderOrder={8} visible={false} />
      </group>
      <Ping stop="mast" t0={TB.mast.detect} t1={12} every={1.1} r={40} color={C.bad} follow={() => { const p = truckPose(STRANGER_ID); return p.vis ? tmpA.set(p.x, p.h - HH + 4, -p.y) : null; }} />
    </group>
  );
}

// ---------- 7. backup tracker and gateway ----------
function BackupStop() {
  const geo = useMemo(() => placed(K.GATEWAY_MAST, ...w3(A.GATEWAY), 1.2), []);
  const defs = useMemo<CalloutDef[]>(() => [
    { key: "lora", geo: K.LORA_BIG, truck: HERO, from: [-0.8 * EX, 1.25 * EX, 0.3 * EX], to: [-6, 36], show: inOut(TB.backup.show, 8.4) },
  ], []);
  const link = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => glow(C.sys, 0.5), []);
  const top = useMemo(() => v3(A.GATEWAY, 37), []);
  useFrame(() => {
    const l = stopL("backup");
    if (!link.current) return;
    link.current.visible = l >= TB.backup.ping0 && l < TB.backup.dark;
    if (!link.current.visible) return;
    const p = truckPose(HERO);
    truckPoint(p, -0.8 * EX, 1.25 * EX, 0, tmpA);
    // a bead of signal runs from the tracker up to the antenna, again and again
    const u = ((l - TB.backup.ping0) % 0.9) / 0.9;
    link.current.position.copy(tmpA).lerp(top, smooth(u));
    link.current.scale.setScalar(2.2);
    mat.opacity = 0.9 * Math.sin(u * Math.PI);
  });
  const hero = () => { const p = truckPose(HERO); return p.vis ? tmpA.set(p.x, p.h + 4, -p.y) : null; };
  return (
    <>
      <mesh geometry={geo} material={MAT} castShadow />
      <Callouts stop="backup" defs={defs} />
      <mesh ref={link} geometry={BALL} material={mat} renderOrder={10} visible={false} />
      <Ping stop="backup" t0={TB.backup.ping0} t1={TB.backup.dark} every={0.9} r={30} waves={1} follow={hero} />
      <Ping stop="backup" at={[top.x, top.y - 1, top.z]} t0={TB.backup.ping0 + 0.7} t1={TB.backup.dark + 0.4} every={0.9} r={12} waves={1} life={0.6} />
      <Ping stop="backup" t0={TB.backup.dark} t1={9} every={1} r={48} color={C.warn} follow={hero} />
    </>
  );
}

// ---------- 8-10. crusher yard: intake lane, product belt, dispatch ----------
const z = (v: number) => -v;
const BELT_T = (() => {
  const a = A.BELT.a, b = A.BELT.b;
  const dx = b[0] - a[0], dz = -(b[1] - a[1]), dy = b[2] - a[2], flat = Math.hypot(dx, dz);
  return { yaw: Math.atan2(-dz, dx), pitch: Math.atan2(dy, flat) };
})();
/** Crusher-yard devices: hopper tag reader, belt weigher, sampler. Part of the yard in every chapter (the theft chapter's shale scenario points at the sampler). */
export function YardKit() {
  const geo = useMemo(() => ({ yard: placed(K.READER_POST, A.HOPPER_READER[0], 0, z(A.HOPPER_READER[1]), -Math.PI / 2) }), []);
  const wp = A.beltAt(A.WEIGHER_F), sp = A.beltAt(A.SAMPLER_F);
  const cutter = useRef<THREE.Group>(null), lidOk = useRef<THREE.Mesh>(null), cells = useRef<THREE.Mesh>(null), mouth = useRef<THREE.Group>(null), bag = useRef<THREE.Group>(null);
  const cellMat = useMemo(() => glow(C.sys, 0), []);
  const last = useRef(0);
  useFrame(() => {
    const l = stopL("belt");
    // one full swing per cut, through the coal on the belt and round again
    const swing = l >= 0 ? smooth((l - TB.belt.cut1) / 1.3) + smooth((l - TB.belt.cut2) / 1.3) : 0;
    if (cutter.current) cutter.current.rotation.x = Math.PI * 0.82 + swing * Math.PI * 2;
    if (lidOk.current) lidOk.current.visible = l >= TB.belt.sealed || (l < 0 && inBuild() && buildNow().i > 8);
    // the sample is bagged on the bench under the camera, then sealed
    if (bag.current) { const k = l >= 0 ? ramp(l, TB.belt.bag, TB.belt.bag + 0.3) : 0; bag.current.visible = k > 0.01; bag.current.scale.setScalar(Math.max(0.01, k)); }
    if (cells.current) { cells.current.visible = l >= 0 && l < TB.belt.toSampler + 1; cellMat.opacity = 0.35 + 0.3 * Math.sin(clock.elapsed * 5); }
    if (l < 0 || !mouth.current || !store.get().playing) return;
    const cutting = (l > TB.belt.cut1 + 0.5 && l < TB.belt.cut1 + 1.1) || (l > TB.belt.cut2 + 0.5 && l < TB.belt.cut2 + 1.1);
    if (cutting && clock.elapsed - last.current > 0.05) {
      last.current = clock.elapsed;
      mouth.current.getWorldPosition(tmpA);
      chunk(tmpA.x + (Math.random() - 0.5) * 2, tmpA.y, tmpA.z + (Math.random() - 0.5) * 2, [(Math.random() - 0.5) * 2, -3, (Math.random() - 0.5) * 2], tmpA.y - 9, 0.7 + Math.random() * 0.4);
    }
  });
  return (
    <Yard>
        <mesh geometry={geo.yard} material={MAT} castShadow />
        <Ping stop="crusher-intake" at={[YARD.gate, 20, z(LANE_V)]} t0={TB.intake.tag} r={26} />
        <Ping stop="crusher-intake" at={[A.HOPPER_READER[0], 13.6, z(A.HOPPER_READER[1] - 4)]} t0={TB.intake.reader} r={24} />
        <DeckGlow stop="crusher-intake" at={TB.intake.full - 0.3} size={[58, 12]} position={[YARD.wbIn, 1.5, z(LANE_V)]} />
        <DeckGlow stop="crusher-intake" at={TB.intake.empty - 0.3} size={[58, 12]} position={[YARD.wbOut, 1.5, z(LANE_V)]} />
        {/* belt weigher: hangs under the belt, pitched with it */}
        <group position={[wp[0], wp[2], z(wp[1])]} rotation={[0, BELT_T.yaw, 0]}>
          <group rotation={[0, 0, BELT_T.pitch]}>
            <mesh geometry={K.BELT_WEIGHER} material={MAT} scale={1.25} castShadow />
            <mesh ref={cells} material={cellMat} position={[0, -3.7, 0]} renderOrder={7} visible={false}><boxGeometry args={[11, 1.6, 11]} /></mesh>
          </group>
        </group>
        {/* cross-belt sampler: frame stands upright over the belt, cutter swings across it */}
        <group position={[sp[0], sp[2] + 0.75, z(sp[1])]} rotation={[0, BELT_T.yaw, 0]} scale={1.15}>
          <mesh geometry={K.SAMPLER_FRAME} material={MAT} castShadow />
          <group ref={cutter} position={[0, K.SAMPLER_AXIS_Y, 0]} rotation={[Math.PI * 0.82, 0, 0]}><mesh geometry={K.SAMPLER_CUTTER} material={MAT} /></group>
          <group ref={mouth} position={[0, -6.5, -8.6]} />
          <mesh geometry={K.SAMPLE_POT} material={MAT} position={K.SAMPLER_POT} />
          <mesh ref={lidOk} position={[K.SAMPLER_POT[0], K.SAMPLER_POT[1] + 1.75, K.SAMPLER_POT[2]]} visible={false}><cylinderGeometry args={[1.45, 1.45, 0.5, 10]} /><meshBasicMaterial color="#22c55e" toneMapped={false} /></mesh>
          <mesh geometry={K.SEAL_KIT} material={MAT} castShadow />
          <group ref={bag} position={[K.SEAL_BENCH[0] + 0.6, K.SEAL_BENCH[1] - 0.3, K.SEAL_BENCH[2]]} rotation={[0, Math.PI - 0.5, 0]} visible={false}><mesh geometry={K.SAMPLE_BAG} material={MAT} /></group>
          <Flash stop="belt" at={[K.SEAL_CAM[0], K.SEAL_CAM[1] - 1.2, K.SEAL_CAM[2]]} times={[TB.belt.sealed, TB.belt.sealed + 0.35]} size={1.8} />
        </group>
    </Yard>
  );
}

/** Dispatch scale on the road out of the yard, and the control room's pulse. Tour only. */
function DispatchStop() {
  const geo = useMemo(() => {
    const d = A.DISPATCH;
    return merge([
      placed(K.READER_POST, ...w3(A.local(d, 24, 12)), d.ang + Math.PI - 0.3),
      placed(K.CAM_POST, ...w3(A.local(d, 33, 12.5)), d.ang + Math.PI - 0.22),
      placed(K.BARRIER_POST, ...w3(A.local(d, 41, 15)), d.ang),
      placed(K.cabinet(3, 4.6, 2), ...w3(A.local(d, 14, 14)), d.ang),
      placed([{ s: [1.4, 0.2, 22], p: [0, 1.75, 0], c: C.white }], ...w3(A.local(d, 37, 0)), d.ang),
    ]);
  }, []);
  const d = A.DISPATCH, armAt = A.local(d, 41, 15), readerAt = A.local(d, 24 - 4.2, 12), camAt = A.local(d, 33 - 6, 12.5);
  const pulse = useRef<THREE.Mesh>(null);
  const pulseMat = useMemo(() => glow(C.sys, 0), []);
  useFrame(() => {
    if (!pulse.current) return;
    const l = stopL("dispatch"), u = l >= TB.dispatch.control ? ((l - TB.dispatch.control) % 1.5) / 1.5 : -1;
    pulse.current.visible = u >= 0;
    if (u >= 0) { pulse.current.scale.setScalar(30 + 60 * u); pulseMat.opacity = 0.8 * (1 - u); }
  });
  return (
    <>
      <mesh geometry={geo} material={MAT} castShadow receiveShadow />
      <Arm stop="dispatch" open={(l) => ramp(l, TB.dispatch.up, TB.dispatch.up + 0.8) - ramp(l, 9.6, 10.4)} position={[armAt[0], K.BARRIER_PIVOT, -armAt[1]]} rotY={d.ang + Math.PI / 2} />
      <Ping stop="dispatch" at={[readerAt[0], 13.6, -readerAt[1]]} t0={TB.dispatch.tag} r={26} />
      <Flash stop="dispatch" at={[camAt[0], 15.4, -camAt[1]]} times={[TB.dispatch.cam]} />
      <Site s={d} h={0}><DeckGlow stop="dispatch" at={TB.dispatch.weighed - 0.3} size={[58, 12]} position={[0, 1.95, 0]} /></Site>
      <mesh ref={pulse} geometry={RING} material={pulseMat} position={w3(A.CONTROL_AT, 3)} renderOrder={6} visible={false} />
    </>
  );
}

// ---------- 11. road: time-stamped positions ----------
function RoadStop() {
  const fixes = useMemo(() => TB.road.fix.map((t) => { const p = ROAD.at(roadTourD(t)); return [p.x, p.y] as V2; }), []);
  const g = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => {
    const l = stopL("road");
    g.current.forEach((m, i) => { if (m) { const k = l >= 0 ? ramp(l, TB.road.fix[i], TB.road.fix[i] + 0.35) : 0; m.visible = k > 0.01; m.scale.setScalar(Math.max(0.01, k)); } });
  });
  return (
    <>
      {fixes.map((p, i) => (
        <group key={i} ref={(m) => { g.current[i] = m; }} position={w3(p, 0)} visible={false}>
          <mesh geometry={DISC} material={FIX_FILL} scale={62} position={[0, 4, 0]} renderOrder={6} />
          <mesh geometry={FIX_MARK} material={FIX_RIM} renderOrder={7} />
        </group>
      ))}
    </>
  );
}
/** A position fix: its ring on the ground and the pin above it, as one mesh. */
const FIX_MARK = merge([RING.clone().scale(62, 1, 62).translate(0, 4.2, 0), new THREE.BoxGeometry(5, 120, 5).translate(0, 60, 0)]);
const FIX_FILL = hatch(C.sys, { opacity: 0.5, fill: 0.16, line: 0.8, period: 18 }), FIX_RIM = glow("#3d78ff", 0.95);

// ---------- 12. Majri stockyard: fence, numbered bays, wind nets ----------
/** Drawn heights: the fence (1.8 m), the net (6 m) and the precast blocks (0.8 m) are scaled up a little, like the other roadside kit, so they read from the air. */
const FENCE_H = 4.6, NET_H = 13, BLOCK = { l: 4, h: 2, w: 2 };
/** A repeating chain-link diamond, drawn once; from a distance it mips down to a faint grey veil. */
const chainLink = () => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.strokeStyle = "rgba(225,230,236,1)"; g.lineWidth = 5;
  g.beginPath(); g.moveTo(0, 32); g.lineTo(32, 0); g.lineTo(64, 32); g.lineTo(32, 64); g.closePath(); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
};
/** Bay numbers painted on the ground: one atlas, one row of digits. */
const bayDigits = (n: number) => {
  const c = document.createElement("canvas");
  c.width = 128 * n; c.height = 128;
  const g = c.getContext("2d")!;
  g.font = "800 112px Inter, Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  for (let i = 0; i < n; i++) {
    g.lineWidth = 12; g.strokeStyle = "rgba(20,20,24,0.85)"; g.strokeText(String(i + 1), 128 * i + 64, 70);
    g.fillStyle = "#ffd34d"; g.fillText(String(i + 1), 128 * i + 64, 70);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
};
/** A vertical ribbon along a path, from the ground up to h, with u running in metres along it. Segments for which skip() is true are left out. */
function ribbon(path: V2[], h: number, skip: (a: V2, b: V2) => boolean, uScale = 1, vScale = 1) {
  const pos: number[] = [], uv: number[] = [];
  let run = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!skip(a, b)) {
      const ga = groundH(a), gb = groundH(b), u0 = run * uScale, u1 = (run + L) * uScale;
      const q = [[a[0], ga, -a[1], u0, 0], [b[0], gb, -b[1], u1, 0], [b[0], gb + h, -b[1], u1, h * vScale], [a[0], ga + h, -a[1], u0, h * vScale]];
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(q[k][0], q[k][1], q[k][2]); uv.push(q[k][3], q[k][4]); }
    }
    run += L;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
const nearGate = (p: V2) => Math.hypot(p[0] - A.GATE_GAP.c[0], p[1] - A.GATE_GAP.c[1]) < A.GATE_GAP.r;
const railGap = (() => { const p = SPUR.at(A.FENCE_D[0], 0); return (q: V2) => Math.hypot(q[0] - p.x, q[1] - p.y) < 9; })();
const fenceSkip = (a: V2, b: V2) => nearGate(a) || nearGate(b) || railGap(a) || railGap(b);
const netSkip = (a: V2, b: V2) => nearGate(a) || nearGate(b) || nearGate([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
function StockyardKit() {
  const geo = useMemo(() => {
    const parts: Part[] = [];
    const at = (p: V2, y: number): [number, number, number] => [p[0], groundH(p) + y, -p[1]];
    const yawOf = (a: V2, b: V2) => Math.atan2(b[1] - a[1], b[0] - a[0]);
    // fence: posts every 12 m with a cranked arm for the barbed top, a top rail, two strands of wire
    const F = A.FENCE_PATH;
    F.forEach((p, i) => {
      const prev = F[Math.max(0, i - 1)], next = F[Math.min(F.length - 1, i + 1)];
      if (nearGate(p) || railGap(p)) return;
      parts.push({ s: [0.45, FENCE_H + 0.6, 0.45], p: at(p, (FENCE_H + 0.6) / 2), c: "#9aa1ab" });
      parts.push({ s: [0.25, 1.3, 0.25], p: at(p, FENCE_H + 0.9), c: "#7d838d", r: [0, -yawOf(prev, next), 0.5] });
    });
    for (let i = 0; i < F.length - 1; i++) {
      const a = F[i], b = F[i + 1];
      if (fenceSkip(a, b)) continue;
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), m: V2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], yaw = yawOf(a, b);
      parts.push({ s: [L, 0.22, 0.22], p: at(m, FENCE_H), c: "#9aa1ab", r: [0, yaw, 0] });
      parts.push({ s: [L, 0.1, 0.1], p: at(m, FENCE_H + 0.75), c: "#4a4d55", r: [0, yaw, 0] });
      parts.push({ s: [L, 0.1, 0.1], p: at(m, FENCE_H + 1.25), c: "#4a4d55", r: [0, yaw, 0] });
    }
    // wind-net poles
    A.NET_PATH.forEach((p) => { if (!nearGate(p)) parts.push({ s: [0.7, NET_H + 0.8, 0.7], p: at(p, (NET_H + 0.8) / 2), c: "#6f7480" }); });
    // bay walls: interlocking precast blocks, two courses, the upper one staggered by half a block
    const tones = ["#cdc8bc", "#c3beb1", "#d5d0c5", "#bfbaad"];
    A.BAY_WALLS_D.forEach((d, w) => {
      const s0 = SPUR.at(d, 0), yaw = s0.ang - Math.PI / 2, L = A.BAY_WALL[1] - A.BAY_WALL[0];
      for (let course = 0; course < 2; course++) {
        const n = Math.round(L / BLOCK.l) - course, o0 = A.BAY_WALL[0] + BLOCK.l / 2 + (course ? BLOCK.l / 2 : 0);
        for (let i = 0; i < n; i++) {
          const q = SPUR.at(d, o0 + i * BLOCK.l), p: V2 = [q.x, q.y];
          parts.push({ s: [BLOCK.l - 0.12, BLOCK.h - 0.06, BLOCK.w], p: at(p, 0.5 + BLOCK.h * (course + 0.5)), c: tones[(i * 3 + course + w) % 4], r: [0, yaw, 0] });
        }
      }
    });
    // bay numbers on the ground, in front of each pile
    const pos: number[] = [], uv: number[] = [], S = 9, nB = A.BAYS.length;
    A.BAYS.forEach((b, i) => {
      const c = SPUR.at((b.d0 + b.d1) / 2, 58), fx = Math.cos(c.ang), fy = Math.sin(c.ang), rx = Math.sin(c.ang), ry = -Math.cos(c.ang); // along the spur, and away from the track
      const y = groundH([c.x, c.y]) + 0.9;
      // digit "up" points toward the track: it reads from the truck-road side, where the tour's camera stands
      const corner = (u: number, v: number) => [c.x + fx * u * S + rx * v * S, y, -(c.y + fy * u * S + ry * v * S)];
      const q = [corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)], t = [[i / nB, 0], [(i + 1) / nB, 0], [(i + 1) / nB, 1], [i / nB, 1]];
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...q[k]); uv.push(...t[k]); }
    });
    const nums = new THREE.BufferGeometry();
    nums.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    nums.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    nums.computeVertexNormals();
    return { statics: build(parts), fence: ribbon(F, FENCE_H, fenceSkip, 1 / 2.2, 1 / 2.2), net: ribbon(A.NET_PATH, NET_H, netSkip), nums };
  }, []);
  const mats = useMemo(() => ({
    fence: new THREE.MeshLambertMaterial({ map: chainLink(), color: "#c9ced6", transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }),
    net: new THREE.MeshLambertMaterial({ color: "#1f4a30", transparent: true, opacity: 0.74, depthWrite: false, side: THREE.DoubleSide }),
    nums: new THREE.MeshLambertMaterial({ map: bayDigits(A.BAYS.length), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  }), []);
  return (
    <>
      <mesh geometry={geo.statics} material={MAT} castShadow receiveShadow />
      <mesh geometry={geo.net} material={mats.net} renderOrder={3} />
      <mesh geometry={geo.fence} material={mats.fence} renderOrder={4} />
      <mesh geometry={geo.nums} material={mats.nums} renderOrder={2} />
    </>
  );
}

// ---------- 12-13. Majri: gate, stockyard, rake ----------
function MajriStops() {
  const geo = useMemo(() => {
    const a = A.MAJRI_IN, b = A.MAJRI_OUT;
    const lane = (s: A.Site) => [
      placed(K.READER_POST, ...w3(A.local(s, 25, 11)), s.ang + Math.PI - 0.3),
      placed(K.CAM_POST, ...w3(A.local(s, 33, 11.5)), s.ang + Math.PI - 0.22),
      placed(K.BARRIER_POST, ...w3(A.local(s, 40, 14)), s.ang),
    ];
    return merge([
      placed(weighbridgeParts(0, 0), ...w3(b.at, 0.4), b.ang),
      placed([{ s: [70, 0.3, 30], p: [0, 0.75, 0], c: "#cfc8b8" }], ...w3(b.at, 0), b.ang),
      ...lane(a), ...lane(b),
      placed(K.CCTV_MAST, ...w3(A.CCTV[0].at), A.CCTV[0].ang),
      ...A.CCTV.slice(1).map((c) => placed(K.CCTV_POLE, ...w3(c.at), c.ang)),
    ]);
  }, []);
  const a = A.MAJRI_IN, b = A.MAJRI_OUT;
  const armA = A.local(a, 40, 14), armB = A.local(b, 40, 14), rdA = A.local(a, 25 - 4.2, 11), cmA = A.local(a, 33 - 6, 11.5), rdB = A.local(b, 25 - 4.2, 11);
  const head = useRef<THREE.Mesh>(null), cone = useRef<THREE.Mesh>(null), box = useRef<THREE.Mesh>(null), scale = useRef<THREE.Mesh>(null);
  const mats = useMemo(() => ({ cone: sweepMat("#fff1b8", -0.3, 0.3, "view", 0.5), box: glow(C.sys, 0.22), scale: glow(C.sys, 0) }), []);
  const coneGeo = useMemo(() => new THREE.CircleGeometry(1, 24, -0.3, 0.6).rotateX(-Math.PI / 2), []);
  const c0 = A.CCTV[0];
  useFrame(() => {
    const lm = stopL("majri");
    const yaw = c0.ang + 0.55 * Math.sin(clock.elapsed * 0.6);
    if (head.current) head.current.rotation.y = yaw;
    if (cone.current) { cone.current.visible = lm >= TB.majri.yard - 0.6; cone.current.rotation.y = yaw; }
    const lr = stopL("rake");
    if (box.current) {
      box.current.visible = lr >= 0;
      if (lr >= 0) {
        const p = RAKE.at(wagonKD(buildRake(clock.t).shift));
        box.current.position.set(p.x, 5.6, -p.y);
        box.current.rotation.y = p.ang;
        pt("wagon").set(p.x, 16, -p.y);
      } else pt("wagon").set(0, -1e5, 0);
    }
    if (scale.current) {
      const on = lr >= 0 ? Math.max(Math.sin(clamp((lr - TB.rake.empty + 0.5) / 1.4) * Math.PI), Math.sin(clamp((lr - TB.rake.full + 0.5) / 1.4) * Math.PI)) : 0;
      scale.current.visible = on > 0.02;
      mats.scale.opacity = 0.55 * on;
    }
  });
  const camAt = A.local(A.IMWB, 16, -11.2);
  return (
    <>
      <mesh geometry={geo} material={MAT} castShadow receiveShadow />
      <mesh ref={head} geometry={K.CCTV_HEAD} material={MAT} position={w3(c0.at, 19.6)} />
      <mesh ref={cone} geometry={coneGeo} material={mats.cone} position={w3(c0.at, 3)} scale={[150, 1, 150]} renderOrder={5} visible={false} />
      <Arm stop="majri" open={(l) => ramp(l, TB.majri.up, TB.majri.up + 0.8) - ramp(l, 8.4, 9.2)} position={[armA[0], K.BARRIER_PIVOT, -armA[1]]} rotY={a.ang + Math.PI / 2} />
      <Arm stop="majri" open={(l) => ramp(l, 4.3, 5) - ramp(l, 7.6, 8.4)} position={[armB[0], K.BARRIER_PIVOT, -armB[1]]} rotY={b.ang + Math.PI / 2} />
      <Ping stop="majri" at={[rdA[0], 13.6, -rdA[1]]} t0={TB.majri.tag} r={26} />
      <Ping stop="majri" at={[rdB[0], 13.6, -rdB[1]]} t0={2.9} r={22} />
      <Flash stop="majri" at={[cmA[0], 15.4, -cmA[1]]} times={[TB.majri.cam]} />
      <Site s={a}><DeckGlow stop="majri" at={TB.majri.weighed - 0.3} size={[58, 12]} position={[0, 1.95, 0]} /></Site>
      {/* rake: the wagon the tour follows, the scale lighting as it weighs, the number reader flashing */}
      <mesh ref={box} material={mats.box} renderOrder={7} visible={false}><boxGeometry args={[18.4, 6.4, 6.6]} /></mesh>
      <Site s={A.IMWB}><mesh ref={scale} material={mats.scale} position={[0, 2.9, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={6} visible={false}><planeGeometry args={[18, 7.5]} /></mesh></Site>
      <Flash stop="rake" at={[camAt[0], 10.6, -camAt[1]]} times={[TB.rake.read, TB.rake.full - 0.5]} size={3.8} />
    </>
  );
}

// ---------- 14. the plant's tippler, on the regional map ----------
const TIP_MAX = (162 * Math.PI) / 180; // a full tippler turn, as the rotation logger records it
export function BuildMap() {
  const T = A.TIPPLER, D = A.TIPPLER_DECK;
  const geo = useMemo(() => build([
    { s: [300, 0.6, 150], p: [0, 0.3, 6], c: "#d4cdbd" },
    ...K.tipplerBase(D),
  ]), [D]);
  const root = useRef<THREE.Group>(null), rotor = useRef<THREE.Group>(null), wagon = useRef<THREE.Group>(null), load = useRef<THREE.Mesh>(null), pour = useRef<THREE.Mesh>(null), heap = useRef<THREE.Mesh>(null), glowM = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => glow(C.sys, 0), []);
  const axisY = D + 0.35 + K.TIPPLER_AXIS;
  const last = useRef(0);
  useFrame(() => {
    const on = inBuild() && buildOnMap();
    if (root.current) root.current.visible = on;
    if (!on) { pt("tipWagon").set(0, -1e5, 0); return; }
    const l = stopL("plants"), P = TB.plants;
    const turn = ramp(l, P.turn0, P.turn1) - ramp(l, P.back0, P.back1);
    const x = lerp(-150, 0, smooth((l - P.in0 + 2.4) / (P.in1 - P.in0 + 2.4)));
    if (rotor.current) rotor.current.rotation.x = turn * TIP_MAX;
    if (wagon.current) wagon.current.position.x = x;
    const left = 1 - ramp(l, P.turn0 + 0.9, P.turn1 + 0.7);
    if (load.current) { load.current.visible = left > 0.03; load.current.scale.set(1, Math.max(0.05, left), 1); load.current.position.y = lerp(3.4, 5.5, left) - K.TIPPLER_AXIS; }
    const pouring = ramp(l, P.turn0 + 0.9, P.turn0 + 1.5) - ramp(l, P.turn1 + 0.5, P.turn1 + 1.1);
    if (pour.current) { pour.current.visible = pouring > 0.03; pour.current.scale.set(1, 1, Math.max(0.05, pouring)); }
    if (heap.current) { const k = ramp(l, P.turn0 + 1.1, P.turn1 + 0.9) * (1 - 0.55 * ramp(l, P.back0, 15)); heap.current.visible = k > 0.03; heap.current.scale.setScalar(Math.max(0.03, k)); }
    if (glowM.current) {
      const k = Math.max(Math.sin(clamp((l - P.full + 0.6) / 1.4) * Math.PI), Math.sin(clamp((l - P.empty + 0.6) / 1.4) * Math.PI));
      glowM.current.visible = k > 0.02; mat.opacity = 0.5 * k;
    }
    // world position of the wagon, for its label
    const c = Math.cos(T.ang), s = Math.sin(T.ang);
    pt("tipWagon").set(T.at[0] + c * x, A.MAP_H + axisY + 13, -T.at[1] - s * x);
    if (pouring > 0.3 && store.get().playing && clock.elapsed - last.current > 0.04) {
      last.current = clock.elapsed;
      const ox = (Math.random() - 0.5) * 14, oz = 4 + Math.random() * 3;
      chunk(T.at[0] + c * ox + s * oz, A.MAP_H + D + 3, -T.at[1] - s * ox + c * oz, [(Math.random() - 0.5) * 3, -2, (Math.random() - 0.5) * 3], A.MAP_H + 9, 0.9 + Math.random() * 0.7);
    }
  });
  return (
    <group ref={root} visible={false} position={[T.at[0], A.MAP_H, -T.at[1]]} rotation={[0, T.ang, 0]}>
      <mesh geometry={geo} material={MAT} castShadow receiveShadow />
      <group ref={rotor} position={[0, axisY, 0]}>
        <mesh geometry={K.TIPPLER_CRADLE} material={MAT} castShadow />
        <group ref={wagon} position={[-150, 0, 0]}>
          <mesh geometry={WAGON} material={MAT} position={[0, -K.TIPPLER_AXIS, 0]} castShadow />
          <mesh ref={load} geometry={WAGON_COAL} material={MAT} position={[0, 5.5 - K.TIPPLER_AXIS, 0]} />
        </group>
      </group>
      <mesh ref={pour} material={COAL} position={[0, D - 1.2, 6]} rotation={[0.45, 0, 0]} visible={false}><boxGeometry args={[13, 9, 1.1]} /></mesh>
      <group position={[0, 5.2, 1.5]} scale={[7, 5.2, 6]}><mesh ref={heap} geometry={TIPPED} material={COAL} visible={false} /></group>
      <mesh ref={glowM} material={mat} position={[0, D + 0.5, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={6} visible={false}><planeGeometry args={[21, 7]} /></mesh>
      <Flash stop="plants" at={[-17, D + 10.4, 5.6]} times={[TB.plants.read]} size={3.8} />
      {/* the wagon camera photographs the wagon once it is upright again; the logger blinks through the turn */}
      <Flash stop="plants" at={[0, K.TIP_CAM(D)[1] - 1.8, 0]} times={[TB.plants.back1 + 0.15]} size={4.2} />
      <Ping stop="plants" at={[K.TIP_LOG[0], D + 5.2, K.TIP_LOG[1]]} t0={TB.plants.turn0} t1={TB.plants.turn1 + 0.4} every={0.8} r={9} waves={1} life={0.7} />
    </group>
  );
}

/** Everything the build tour adds at the mine. Hidden outside the tour. */
export default function BuildTour() {
  const g = useRef<THREE.Group>(null);
  useFrame(() => { if (g.current) g.current.visible = store.get().chapter === BUILD; LIFT_U.value = 0.5 * clock.night; });
  return (
    <group ref={g} visible={false}>
      <PitStop />
      <SurveyStop />
      <HaulStop />
      <CrossingsStop />
      <FibreStop />
      <MastStop />
      <BackupStop />
      <DispatchStop />
      <RoadStop />
      <MajriStops />
      <StockyardKit />
    </group>
  );
}
void FACE; void WAGON_K; void WASTE_ID;
