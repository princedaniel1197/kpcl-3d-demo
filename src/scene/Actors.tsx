"use client";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import { EX, IMWB_D, LANE_V, LOAD_D, PIT, RAKE, ROAD, SIDING_WB_D, SPUR, WAGONS, YARD, YARD_ANG, YARD_O, W, clamp, groundH, lerp, makePath, ramp, yardPt, type V2 } from "../lib/geo";
import { coalAt } from "../lib/terrainData";
import { BUCKETS, HERO, HERO_ROAD, N_PIT, N_ROAD, THIEF_ID, ambient, heroPit, heroRoad, locoD, rakeShift, rakeVisible, response, thief, wagonD, wagonFill, type Pose } from "../lib/sim";
import { Q } from "../lib/quality";
import { BUILD, clock, store } from "../lib/story";
import { BAYS, CONV, DISPATCH, HEAD, SCREEN, SHOVEL_AT, TOUR_BAY } from "../lib/anchors";
import { STRANGER_ID, TB, WASTE_ID, buildAmbient, buildRake, buildTruck, intakeU, stopL } from "../lib/buildTour";
import { RAIL_SCALE } from "./kitBuild";
import { BOOM, C, COAL, JEEP, LOCO, MAT, OHE_MAST, PAYLOADER, SE, SHOVEL, TRUCK, WAGON, WAGON_COAL, archParts, build, weighbridgeParts, type Part } from "./kit";
import { terrain } from "./mat";
import { chunk, puff } from "./Particles";
import { pile } from "./Terrain";

const LIFT = 1.6; // road surfaces sit a little above the ground
// lights are over-bright on purpose: only they cross the bloom threshold
const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 6, 3.6), toneMapped: false });
const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.3, 0.2), toneMapped: false });
const beamMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `#include <common>
    #include <logdepthbuf_pars_vertex>
    varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    #include <logdepthbuf_vertex>
    }`,
  fragmentShader: `#include <common>
    #include <logdepthbuf_pars_fragment>
    varying vec2 vUv; void main(){
    #include <logdepthbuf_fragment>
    float along = vUv.x; float across = abs(vUv.y - .5) * 2.;
    float cone = smoothstep(1., .25, across / (.22 + along * .8));
    float a = cone * (1. - along) * (1. - along) * smoothstep(0., .04, along);
    gl_FragColor = vec4(vec3(1., .9, .66) * a * .9, a); }`,
});
/** Soft contact shadow for vehicles when they are kept out of the shadow map. */
const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const blobMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  vertexShader: `#include <common>
    #include <logdepthbuf_pars_vertex>
    varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    #include <logdepthbuf_vertex>
    }`,
  fragmentShader: `#include <common>
    #include <logdepthbuf_pars_fragment>
    varying vec2 vUv; void main(){
    #include <logdepthbuf_fragment>
    vec2 d = (vUv - .5) * 2.; float a = smoothstep(1., .25, length(d * vec2(1., 1.15))) * .42; gl_FragColor = vec4(vec3(.05, .05, .07), a); }`,
});
const lampGeo = new THREE.BoxGeometry(0.5, 0.9, 1.5);
const beamGeo = (() => { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); g.translate(0.5, 0, 0); return g; })();
// click target only: never drawn (a hidden material still takes a ray), so it costs no draw call
const HIT = new THREE.MeshBasicMaterial({ visible: false });

/** Current pose of any truck id, shared by the scene and the UI. */
export function truckPose(id: number): Pose {
  const s = store.get();
  if (s.chapter === BUILD) {
    if (id < 10) return buildTruck(id, clock.t);
    if (!buildAmbient(id, clock.t)) return HIDDEN_POSE;
    return ambient(id, s.chapter, clock.elapsed);
  }
  if (id === WASTE_ID || id === STRANGER_ID) return HIDDEN_POSE;
  if (id === HERO) return heroPit(s.chapter, clock.t);
  if (id === HERO_ROAD) return heroRoad(s.chapter, clock.t);
  if (id === THIEF_ID) return thief(s.chapter, s.mode, clock.t, s.scenario);
  return ambient(id, s.chapter, clock.elapsed, s.scenario < 2 || s.scenario === 5);
}
const HIDDEN_POSE: Pose = { x: 0, y: 0, h: 0, ang: 0, pitch: 0, tip: 0, load: 0, vis: false, moving: false };
const liveryOf = (id: number) => (id === HERO || id === HERO_ROAD ? "hero" : id === WASTE_ID ? "waste" : id === STRANGER_ID ? "blue" : ["white", "blue", "orange", "white"][id % 4]);
/** World position (three.js axes) of a point given in a truck's own frame: x forward, y up, z to its right. */
export function truckPoint(p: Pose, lx: number, ly: number, lz: number, out: THREE.Vector3) {
  const c = Math.cos(p.ang), sn = Math.sin(p.ang);
  return out.set(p.x + c * lx + sn * lz, p.h + LIFT + ly, -p.y - sn * lx + c * lz);
}
const DUST: [number, number, number] = [0.85, 0.79, 0.66], COALDUST: [number, number, number] = [0.3, 0.29, 0.28];

function Truck({ id }: { id: number }) {
  const g = useRef<THREE.Group>(null), body = useRef<THREE.Group>(null), coal = useRef<THREE.Mesh>(null), rock = useRef<THREE.Mesh>(null), lights = useRef<THREE.Group>(null), ram = useRef<THREE.Mesh>(null);
  const blob = useRef<THREE.Mesh>(null), ch = useRef<THREE.Mesh>(null), bd = useRef<THREE.Mesh>(null);
  const axles = useRef<(THREE.Mesh | null)[]>([]);
  const st = useRef({ x: 0, y: 0, spin: 0, acc: 0, ok: false, k: 0 });
  const lv = liveryOf(id);
  const sheeted = id === HERO_ROAD || id >= 30; // road tippers carry a tarpaulin
  useFrame(({ camera }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const grp = g.current;
    if (!grp) return;
    const p = truckPose(id);
    const s = st.current;
    // trucks ease in and out (a chapter change, the end of a run) instead of popping
    const want = p.vis ? p.k ?? 1 : 0;
    s.k += (want - s.k) * (1 - Math.exp(-dt * (want > s.k ? 5 : 9)));
    if (s.k < 0.02 && want === 0) { grp.visible = false; grp.position.y = -1e6; s.ok = false; s.k = 0; return; } // also takes its click target out of reach
    grp.visible = true;
    grp.scale.setScalar(s.k * s.k * (3 - 2 * s.k));
    if (!p.vis) return; // fading out where it last stood
    const e = clock.elapsed;
    // distance moved this frame drives the wheels and the dust
    const dx = p.x - s.x, dy = p.y - s.y;
    const step = s.ok ? Math.hypot(dx, dy) : 0;
    const fwd = dx * Math.cos(p.ang) + dy * Math.sin(p.ang) >= 0 ? 1 : -1;
    s.x = p.x; s.y = p.y; s.ok = true;
    if (step < 60 && s.k > 0.9) {
      s.spin -= fwd * Math.min(step / TRUCK.WHEEL_R, 0.5);
      s.acc += step;
    }
    const rough = p.moving ? 1 : 0;
    // a slow, small sway: enough to feel like a rough road, not enough to read as jitter
    grp.position.set(p.x, p.h + LIFT + rough * 0.12 * (Math.sin(e * 3.1 + id * 3) + 0.5 * Math.sin(e * 5.3 + id)), -p.y);
    grp.rotation.set(rough * 0.007 * Math.sin(e * 2.3 + id), p.ang, p.pitch + rough * 0.004 * Math.sin(e * 2.9 + id * 2), "YXZ");
    // from far off a truck is a few pixels: its wheels, load and contact shadow are not drawn (two draw calls instead of seven)
    const far = camera.position.distanceToSquared(grp.position) > 2400 * 2400;
    axles.current.forEach((a) => { if (a) { a.visible = !far; a.rotation.z = s.spin; } });
    if (body.current) body.current.rotation.z = p.tip * 0.86;
    if (ram.current) {
      // hydraulic ram from the chassis to a point under the body's front
      const ax = 1.3 * EX, ay = 1.3 * EX;
      const lx = 4.3 * EX, ly = 0.05 * EX, c = Math.cos(p.tip * 0.86), sn = Math.sin(p.tip * 0.86);
      const bx = TRUCK.HINGE[0] + lx * c - ly * sn, by = TRUCK.HINGE[1] + lx * sn + ly * c;
      ram.current.visible = p.tip > 0.03;
      ram.current.position.set(ax, ay, 0);
      ram.current.rotation.z = Math.atan2(by - ay, bx - ax) - Math.PI / 2;
      ram.current.scale.set(1, Math.hypot(bx - ax, by - ay) / EX, 1);
    }
    const loadMesh = p.rock ? rock.current : coal.current, other = p.rock ? coal.current : rock.current;
    if (other) other.visible = false;
    if (loadMesh) {
      loadMesh.visible = p.load > 0.02 && !far;
      loadMesh.scale.set(1, sheeted && !p.rock ? 1 : Math.max(0.05, p.load), 1);
      loadMesh.position.x = -p.tip * (1 - p.load) * 4 * EX;
    }
    // with live shadows the truck casts its own; otherwise it sits on a soft blob and stays out of the shadow map
    const live = Q.set.shadows === "live";
    if (blob.current) blob.current.visible = !live && clock.night < 0.5 && !far;
    if (ch.current && ch.current.castShadow !== live) { ch.current.castShadow = live; if (bd.current) bd.current.castShadow = live; }
    if (lights.current) lights.current.visible = clock.night > 0.4;
    // dust: one puff every few metres from the rear wheels
    let n = 0;
    const gap = 16 / Q.set.fx; // fewer puffs at lower quality
    while (s.acc > gap && n < 3) {
      s.acc -= gap; n++;
      const back = -3.2 * EX, side = (Math.random() - 0.5) * 8;
      const wx = p.x + Math.cos(p.ang) * back - Math.sin(p.ang) * side, wy = p.y + Math.sin(p.ang) * back + Math.cos(p.ang) * side;
      const onCoal = coalAt(p.x, p.y) > 0.5;
      puff(wx, p.h + 4, -wy, { v: [(Math.random() - 0.5) * 6, 5 + Math.random() * 5, (Math.random() - 0.5) * 6], size: 9, grow: 15 + Math.random() * 8, life: 1.6 + Math.random() * 1.2, color: onCoal ? COALDUST : DUST, alpha: onCoal ? 0.3 : 0.34 });
    }
    if (s.acc > gap * 3) s.acc = 0;
  });
  return (
    <group
      ref={g}
      onClick={(e) => { e.stopPropagation(); if (truckPose(id).vis) store.set({ sel: id }); }}
      onPointerOver={() => (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      <mesh ref={ch} geometry={TRUCK.chassis[lv]} material={MAT} castShadow />
      <mesh ref={blob} geometry={blobGeo} material={blobMat} position={[0, 0.5 - LIFT * 0.4, 0]} scale={[42, 1, 22]} renderOrder={3} visible={false} />
      {TRUCK.AXLES.map((x, i) => (
        <mesh key={i} ref={(m) => { axles.current[i] = m; }} geometry={i ? TRUCK.axleR : TRUCK.axleF} material={MAT} position={[x, TRUCK.WHEEL_R, 0]} />
      ))}
      <mesh ref={ram} geometry={TRUCK.ram} material={MAT} visible={false} />
      {/* generous invisible click target: trucks are small at map scale */}
      <mesh material={HIT} position={[0, 8, 0]}><boxGeometry args={[46, 22, 30]} /></mesh>
      <group ref={body} position={TRUCK.HINGE}>
        <mesh ref={bd} geometry={TRUCK.body[lv]} material={MAT} castShadow />
        <mesh ref={coal} geometry={sheeted ? TRUCK.tarp : TRUCK.coal} material={MAT} />
        <mesh ref={rock} geometry={TRUCK.rock} material={MAT} visible={false} />
      </group>
      <group ref={lights} visible={false}>
        <mesh geometry={lampGeo} material={lampMat} position={[4.56 * EX, 1.45 * EX, 0.9 * EX]} />
        <mesh geometry={lampGeo} material={lampMat} position={[4.56 * EX, 1.45 * EX, -0.9 * EX]} />
        <mesh geometry={lampGeo} material={tailMat} position={[-4.56 * EX, 1.22 * EX, 0.9 * EX]} scale={0.8} />
        <mesh geometry={lampGeo} material={tailMat} position={[-4.56 * EX, 1.22 * EX, -0.9 * EX]} scale={0.8} />
        <mesh geometry={beamGeo} material={beamMat} position={[4.7 * EX, 0.6, 0]} scale={[190, 1, 120]} />
      </group>
    </group>
  );
}

function Jeep() {
  const g = useRef<THREE.Group>(null), bar = useRef<THREE.Mesh>(null), k = useRef(0);
  useFrame((_, rawDt) => {
    if (!g.current) return;
    const s = store.get();
    const p = response(s.chapter, s.mode, clock.t, s.scenario);
    k.current += ((p.vis ? 1 : 0) - k.current) * (1 - Math.exp(-Math.min(rawDt, 0.05) * 5));
    g.current.visible = k.current > 0.02;
    g.current.scale.setScalar(k.current);
    if (!p.vis) return;
    g.current.position.set(p.x, p.h + LIFT, -p.y);
    g.current.rotation.set(0, p.ang, p.pitch, "YXZ");
    if (bar.current) (bar.current.material as THREE.MeshBasicMaterial).color.setRGB(...(Math.sin(clock.elapsed * 14) > 0 ? [0.6, 1.6, 9] : [9, 0.5, 0.4]) as [number, number, number]);
  });
  return (
    <group ref={g} visible={false}>
      <mesh geometry={JEEP} material={MAT} castShadow />
      <mesh ref={bar} position={[-1.5, 10.6, 0]}><boxGeometry args={[2.4, 1.4, 5.6]} /><meshBasicMaterial toneMapped={false} /></mesh>
      <mesh geometry={lampGeo} material={lampMat} position={[8.5, 4.2, 2.4]} />
      <mesh geometry={lampGeo} material={lampMat} position={[8.5, 4.2, -2.4]} />
      <mesh geometry={beamGeo} material={beamMat} position={[8.6, 0.6, 0]} scale={[170, 1, 100]} />
    </group>
  );
}

// ---------- excavator at the loading face ----------
const wv = new THREE.Vector3();
function Shovel() {
  const house = useRef<THREE.Group>(null), boom = useRef<THREE.Group>(null), stick = useRef<THREE.Group>(null), bucket = useRef<THREE.Group>(null), blob = useRef<THREE.Mesh>(null);
  const { at: pos, dump, dig, h } = SHOVEL_AT; // left of the tipper, its dump reach over the body
  const last = useRef(0);
  useFrame(() => {
    const s = store.get();
    let u = 0, curl = 0, full = false, dumping = false;
    const lb = stopL("pit");
    if (s.chapter === 1 || lb >= 0) {
      const t = lb >= 0 ? lb : clock.t;
      curl = -0.55;
      (lb >= 0 ? [TB.pit.bucket] : BUCKETS).forEach((b) => {
        const k = ramp(t, b - 2.0, b - 0.3) - ramp(t, b + 0.7, b + 1.9);
        if (k > u) u = k;
        if (t > b - 2.6 && t < b + 0.7) { curl = -0.55 * (1 - ramp(t, b - 2.6, b - 2.0)) - 1.45 * ramp(t, b - 0.2, b + 0.25); full = t < b + 0.3; dumping = t > b - 0.05 && t < b + 0.5; }
      });
    } else {
      const ph = (clock.elapsed * 0.16) % 1; // slow idle cycle elsewhere
      u = ramp(ph, 0.15, 0.45) - ramp(ph, 0.6, 0.9);
      curl = -0.55 * (1 - ramp(ph, 0.05, 0.15)) - 1.45 * (ramp(ph, 0.46, 0.52) - ramp(ph, 0.6, 0.7)) - 0.55 * ramp(ph, 0.9, 1);
      full = ph > 0.12 && ph < 0.5;
    }
    const b = lerp(0.24, 0.8, u), st = lerp(-1.5, -1.25, u);
    if (house.current) house.current.rotation.y = lerp(dig, dump, u);
    if (boom.current) boom.current.rotation.z = b;
    if (stick.current) stick.current.rotation.z = st;
    if (bucket.current) bucket.current.rotation.z = -(b + st) + curl;
    if (blob.current) blob.current.visible = full;
    if (dumping && bucket.current && clock.elapsed - last.current > 0.035) {
      last.current = clock.elapsed;
      bucket.current.getWorldPosition(wv);
      const tr = PIT.at(LOAD_D);
      chunk(wv.x + (Math.random() - 0.5) * 5, wv.y - 3, wv.z + (Math.random() - 0.5) * 5, [(Math.random() - 0.5) * 5, -2, (Math.random() - 0.5) * 5], tr.h + 8, 1.1 + Math.random() * 0.9);
      if (Math.random() < 0.5) puff(wv.x, tr.h + 11, wv.z, { v: [(Math.random() - 0.5) * 8, 4, (Math.random() - 0.5) * 8], size: 7, grow: 12, life: 1.6, color: COALDUST, alpha: 0.3 });
    }
  });
  return (
    <group position={[pos[0], h + LIFT, -pos[1]]}>
      <mesh geometry={SHOVEL.base} material={MAT} rotation={[0, dump + 0.6, 0]} castShadow />
      <group ref={house} position={[0, 1.7 * SE, 0]}>
        <mesh geometry={SHOVEL.house} material={MAT} castShadow />
        <group ref={boom} position={SHOVEL.BOOM_PIVOT}>
          <mesh geometry={SHOVEL.boom} material={MAT} castShadow />
          <group ref={stick} position={[SHOVEL.BOOM_L, 0, 0]}>
            <mesh geometry={SHOVEL.stick} material={MAT} castShadow />
            <group ref={bucket} position={[SHOVEL.STICK_L, 0, 0]}>
              <mesh geometry={SHOVEL.bucket} material={MAT} castShadow />
              <mesh ref={blob} material={COAL} position={[0.3 * SE, -0.55 * SE, 0]} scale={[1.5, 1, 1.9]}><dodecahedronGeometry args={[0.62 * SE, 0]} /></mesh>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

// ---------- coal handling yard (REAL site; INDICATIVE layout) ----------
const z = (v: number) => -v; // yard v -> local z
const ribs = (cx: number, cz: number, w: number, d: number, h: number, c: string): Part[] => [
  // corrugated-sheet look: thin vertical ribs on all four walls
  ...Array.from({ length: Math.floor(w / 5) }, (_, i) => -w / 2 + 2.5 + i * 5).flatMap((x) => [d / 2 + 0.25, -d / 2 - 0.25].map((zz) => ({ s: [0.7, h, 0.5], p: [cx + x, h / 2, cz + zz], c } as Part))),
  ...Array.from({ length: Math.floor(d / 5) }, (_, i) => -d / 2 + 2.5 + i * 5).flatMap((zz) => [w / 2 + 0.25, -w / 2 - 0.25].map((x) => ({ s: [0.5, h, 0.7], p: [cx + x, h / 2, cz + zz], c } as Part))),
];
const trestle = (u: number, v: number, h: number): Part[] => [
  { s: [1, h, 1], p: [u - 3, h / 2, z(v)], c: C.steel }, { s: [1, h, 1], p: [u + 3, h / 2, z(v)], c: C.steel },
  { s: [7, 0.7, 0.7], p: [u, h * 0.55, z(v)], c: C.steel }, { s: [8.4, 0.5, 0.5], p: [u, h * 0.3, z(v)], c: C.steel, r: [0, 0, 0.5] },
];
const HX = YARD.house[0], HV = YARD.house[1];
const YARD_PARTS: Part[] = [
  { s: [450, 0.3, 30], p: [0, 1.1, z(LANE_V)], c: "#ddd6c6" },
  ...archParts(YARD.gate, z(LANE_V)),
  ...archParts(YARD.exit, z(LANE_V)),
  ...weighbridgeParts(YARD.wbIn, z(LANE_V)),
  ...weighbridgeParts(YARD.wbOut, z(LANE_V)),
  // dump hopper: grizzly bars over a pit, retaining walls on three sides, wheel stop
  { s: [38, 0.5, 20], p: [YARD.hopper + 8, 1.3, z(LANE_V)], c: "#17181c" },
  ...Array.from({ length: 10 }, (_, i) => ({ s: [0.9, 0.9, 20], p: [YARD.hopper - 8 + i * 3.6, 1.7, z(LANE_V)], c: "#6b6f79" } as Part)),
  { s: [40, 6, 1.8], p: [YARD.hopper + 8, 3.6, z(LANE_V + 11)], c: C.concrete },
  { s: [1.8, 6, 8], p: [YARD.hopper + 28, 3.6, z(LANE_V + 8)], c: C.concrete },
  { s: [1.8, 6, 8], p: [YARD.hopper - 12, 3.6, z(LANE_V + 8)], c: C.concrete },
  { s: [1.2, 1.4, 20], p: [YARD.hopper - 12.5, 1.6, z(LANE_V)], c: C.yellow },
  ...trestle(YARD.hopper + 8, LANE_V + 34, 11), ...trestle(YARD.hopper + 8, LANE_V + 56, 22),
  // primary crusher house (blue sheeted sheds, as on site)
  { s: [50, 46, 42], p: [HX, 23, z(HV)], c: C.shed }, ...ribs(HX, z(HV), 50, 42, 46, "#4f79a9"),
  { k: "ridge", s: [52, 12, 50], p: [HX, 49, z(HV)], c: C.shedRoof },
  { s: [40, 3, 0.6], p: [HX, 36, z(HV - 21.4)], c: "#1e2c3f" }, { s: [40, 3, 0.6], p: [HX, 16, z(HV - 21.4)], c: "#1e2c3f" },
  { s: [32, 24, 30], p: [HX - 41, 12, z(HV + 6)], c: "#6d93bf" }, ...ribs(HX - 41, z(HV + 6), 32, 30, 24, "#5d83af"),
  { s: [34, 1.2, 33], p: [HX - 41, 24.8, z(HV + 6)], c: C.shedRoof, r: [0.06, 0, 0] },
  // dust collector and stack
  { k: "cyl", s: [12, 20, 12], p: [HX + 36, 18, z(HV + 8)], c: "#b9bcc4", seg: 12 }, { k: "cone", s: [12, 8, 12], p: [HX + 36, 4, z(HV + 8)], c: "#9a9da6", seg: 12, r: [Math.PI, 0, 0] },
  { s: [2, 2, 14], p: [HX + 30, 26, z(HV + 2)], c: "#b9bcc4", r: [0, 0.5, 0] }, { k: "cyl", s: [3, 30, 3], p: [HX + 44, 23, z(HV + 14)], c: "#8d8f96", seg: 8 },
  // external stair
  ...Array.from({ length: 6 }, (_, i) => ({ s: [10, 0.5, 2.2], p: [HX + (i % 2 ? 4 : -4), 5 + i * 7, z(HV - 23.5)], c: C.steel, r: [0, 0, i % 2 ? 0.6 : -0.6] } as Part)),
  // screen house on legs
  { s: [26, 22, 24], p: [SCREEN[0], 29, z(SCREEN[1])], c: C.shed }, ...ribs(SCREEN[0], z(SCREEN[1]), 26, 24, 40, "#4f79a9").filter((p) => p.p[1] > 0).map((p) => ({ ...p, s: [p.s[0], 22, p.s[2]], p: [p.p[0], 29, p.p[2]] } as Part)),
  { k: "ridge", s: [28, 7, 28], p: [SCREEN[0], 42, z(SCREEN[1])], c: C.shedRoof },
  ...[[-11, -10], [11, -10], [-11, 10], [11, 10]].map(([a, b2]) => ({ s: [1.4, 18, 1.4], p: [SCREEN[0] + a, 9, z(SCREEN[1] + b2)], c: C.steel } as Part)),
  ...trestle(-22, 176, 30), ...trestle(-84, 197, 36), 
  // control room
  { s: [40, 12, 26], p: [YARD.control[0], 6.5, z(YARD.control[1])], c: C.white },
  { s: [42, 1.6, 28], p: [YARD.control[0], 13.2, z(YARD.control[1])], c: C.sys },
  { s: [30, 4, 0.6], p: [YARD.control[0], 7.5, z(YARD.control[1] - 13.2)], c: C.glass },
  { s: [1, 30, 1], p: [YARD.control[0] + 16, 28, z(YARD.control[1] + 8)], c: C.steel },
  { s: [5, 1, 1], p: [YARD.control[0] + 16, 41, z(YARD.control[1] + 8)], c: C.steel },
  // boundary wall on the public-road side, light masts
  { s: [460, 5, 1.2], p: [0, 2.5, z(8)], c: "#cfc8b8" },
  ...[[-226, 22], [230, 250], [-205, 235], [215, 30]].flatMap(([u, v]) => [{ s: [1, 36, 1], p: [u, 18, z(v)], c: C.steel } as Part, { s: [6, 2, 3], p: [u, 36, z(v)], c: C.white } as Part]),
];

/** Inclined belt conveyor between two points in yard coordinates [u, v, height]; the belt surface scrolls. */
function Conveyor({ a, b, w = 6 }: { a: [number, number, number]; b: [number, number, number]; w?: number }) {
  const { L, yaw, pitch, bed, belt } = useMemo(() => {
    const dx = b[0] - a[0], dz = -(b[1] - a[1]), dy = b[2] - a[2];
    const flat = Math.hypot(dx, dz), L = Math.hypot(flat, dy);
    const belt = new THREE.PlaneGeometry(L, w * 0.7).rotateX(-Math.PI / 2).translate(L / 2, 0.75, 0);
    const uv = belt.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i) * (L / 5));
    const bed = build([
      { s: [L, 1.2, w], p: [L / 2, 0, 0], c: "#4b4f5a" },
      { s: [L, 0.35, 0.35], p: [L / 2, 3.2, w / 2], c: C.steel }, { s: [L, 0.35, 0.35], p: [L / 2, 3.2, -w / 2], c: C.steel },
      ...Array.from({ length: Math.max(2, Math.round(L / 9)) }, (_, i) => (i / (Math.max(2, Math.round(L / 9)) - 1)) * L).flatMap((x) => [w / 2, -w / 2].map((zz) => ({ s: [0.35, 3.2, 0.35], p: [x, 1.6, zz], c: C.steel } as Part))),
      { k: "wheel", s: [3, 3, w], p: [L, 0, 0], c: "#33363d", seg: 10 },
    ]);
    return { L, yaw: Math.atan2(-dz, dx), pitch: Math.atan2(dy, flat), bed, belt };
  }, [a, b, w]);
  void L;
  return (
    <group position={[a[0], a[2], z(a[1])]} rotation={[0, yaw, 0]}>
      <group rotation={[0, 0, pitch]}>
        <mesh geometry={bed} material={MAT} castShadow />
        <mesh geometry={belt} material={BELT} />
      </group>
    </group>
  );
}
const ROCK = new THREE.MeshLambertMaterial({ color: "#8f9096", flatShading: true });
const BELT = terrain("belt", { color: "#3a3b40" });
const STOCK = terrain("coal");
/** A load just tipped: a low, lumpy heap (unit size; scaled where it is used). */
export const TIPPED = pile([{ pts: [[0, 0], [0.25, 0.1]], h: 1, slope: 1 }], { step: 0.14, seed: 5, lump: 0.3, erode: 0.22, ns: 9 });

function Yard() {
  const geo = useMemo(() => build(YARD_PARTS), []);
  // long stock heaps on the open half of the apron (yard coordinates: u along, v across)
  const stock = useMemo(() => pile([
    // under the stacker: a cone at its angle of repose, with the shoulder the payloader has pushed out behind it
    { pts: [[YARD.bunker[0] - 6, YARD.bunker[1]], [YARD.bunker[0] - 34, YARD.bunker[1] + 12], [YARD.bunker[0] - 58, YARD.bunker[1] + 10]], h: [34, 22, 14], slope: 0.75 },
    { pts: [[YARD.bunker[0] + 44, YARD.bunker[1] + 30], [YARD.bunker[0] + 62, YARD.bunker[1] + 36]], h: [17, 12], slope: 0.74 },
    // long stock heaps on the open half of the apron
    { pts: [[98, 148], [140, 154], [182, 149], [218, 152]], h: [11, 15, 16, 10], slope: 0.74 },
    { pts: [[96, 208], [136, 204], [176, 210], [216, 206]], h: [12, 17, 15, 11], slope: 0.74 },
  ], { step: 4.2, seed: 91, base: () => 0.3, lump: 0.13, erode: 0.1 }), []);
  const boomIn = useRef<THREE.Group>(null);
  const pay = useRef<THREE.Group>(null);
  const last = useRef(0);
  const head = useMemo(() => yardPt(HEAD[0] - 3, HEAD[1]), []);
  useFrame(() => {
    const s = store.get();
    const open = s.chapter === 3 ? ramp(clock.t, 2.5, 3.3) - ramp(clock.t, 6, 7) : 0; // in the build tour the truck starts just inside, with the boom already down behind it
    if (boomIn.current) boomIn.current.rotation.z = open * 1.35;
    if (pay.current) {
      const u = 0.5 + 0.5 * Math.sin(clock.elapsed * 0.7);
      pay.current.position.set(lerp(-196, -166, u), 1, z(lerp(150, 176, u)));
      pay.current.rotation.y = 0.72 + (Math.cos(clock.elapsed * 0.7) > 0 ? 0 : Math.PI);
    }
    // crushed coal dropping off the stacker onto the stockpile
    if (clock.elapsed - last.current > 0.07 && ((s.chapter >= 2 && s.chapter <= 5) || s.chapter === BUILD)) {
      last.current = clock.elapsed;
      chunk(head[0] + (Math.random() - 0.5) * 4, HEAD[2] - 1, -head[1] + (Math.random() - 0.5) * 4, [(Math.random() - 0.5) * 4, 0, (Math.random() - 0.5) * 4], 31, 0.9 + Math.random() * 0.7);
      if (Math.random() < 0.25) puff(head[0], 34, -head[1], { v: [(Math.random() - 0.5) * 5, 2, (Math.random() - 0.5) * 5], size: 6, grow: 9, life: 2, color: COALDUST, alpha: 0.22 });
    }
  });
  return (
    <group position={[YARD_O[0], 0, -YARD_O[1]]} rotation={[0, YARD_ANG, 0]}>
      <mesh geometry={geo} material={MAT} castShadow receiveShadow />
      <mesh geometry={stock} material={STOCK} castShadow receiveShadow />
      {CONV.map((c, i) => <Conveyor key={i} a={c.a} b={c.b} />)}
      <group position={[YARD.gate + 22, 7, z(LANE_V - 15)]} rotation={[0, Math.PI / 2, 0]}>
        <group ref={boomIn}><mesh geometry={BOOM} material={MAT} /></group>
      </group>
      <group ref={pay}><mesh geometry={PAYLOADER} material={MAT} castShadow /></group>
    </group>
  );
}

// ---------- siding ----------
function Siding() {
  const wb = useMemo(() => ROAD.at(SIDING_WB_D), []);
  const im = useMemo(() => RAKE.at(IMWB_D), []);
  const wbGeo = useMemo(() => build(weighbridgeParts(0, 0)), []);
  const imGeo = useMemo(() => build(RAIL_SCALE), []);
  const pay = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!pay.current) return;
    const u = 0.5 + 0.5 * Math.sin(clock.elapsed * 0.9);
    const bay = BAYS[TOUR_BAY - 1], base = SPUR.at((bay.d0 + bay.d1) / 2 + 6, lerp(62, 18, u)); // works the face of the bay being loaded
    pay.current.position.set(base.x, 1.2, -base.y);
    pay.current.rotation.y = base.ang + (Math.cos(clock.elapsed * 0.9) > 0 ? -Math.PI / 2 : Math.PI / 2);
  });
  return (
    <group>
      <mesh geometry={wbGeo} material={MAT} position={[wb.x, 0.4, -wb.y]} rotation={[0, wb.ang, 0]} castShadow receiveShadow />
      {/* the existing dispatch weighbridge, where the road leg starts */}
      <mesh geometry={wbGeo} material={MAT} position={[DISPATCH.at[0], 0.4, -DISPATCH.at[1]]} rotation={[0, DISPATCH.ang, 0]} castShadow receiveShadow />
      <mesh geometry={imGeo} material={MAT} position={[im.x, 0, -im.y]} rotation={[0, im.ang, 0]} castShadow />
      <group ref={pay}><mesh geometry={PAYLOADER} material={MAT} castShadow /></group>
    </group>
  );
}

function Rake() {
  const bodies = useRef<THREE.InstancedMesh>(null), loads = useRef<THREE.InstancedMesh>(null), loco = useRef<THREE.Mesh>(null), grp = useRef<THREE.Group>(null);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), v: new THREE.Vector3(), s: new THREE.Vector3(), c: new THREE.Color() }), []);
  const tinted = useRef(false), last = useRef(0), placed = useRef(-1);
  useFrame(() => {
    const s = store.get();
    if (!grp.current || !bodies.current || !loads.current) return;
    grp.current.visible = rakeVisible(s.chapter);
    if (!grp.current.visible) return;
    if (!tinted.current) {
      // no two wagons weather alike
      for (let i = 0; i < WAGONS; i++) { const k = 0.78 + 0.3 * (((i * 7919) % 13) / 13); bodies.current.setColorAt(i, tmp.c.setRGB(k, k * (0.96 + 0.06 * ((i * 31) % 3)), k * 0.98)); }
      if (bodies.current.instanceColor) bodies.current.instanceColor.needsUpdate = true;
      tinted.current = true;
    }
    // outside its own chapter the rake stands still: place it once, then leave the 116 matrices alone
    const tour = s.chapter === BUILD ? buildRake(clock.t) : null;
    const key = tour ? (tour.live ? -2 : 100) : s.chapter;
    if (s.chapter !== 6 && key !== -2 && placed.current === key) return;
    placed.current = key;
    const shift = tour ? tour.shift : rakeShift(s.chapter, clock.t);
    let filling = -1;
    for (let i = 0; i < WAGONS; i++) {
      const p = RAKE.at(wagonD(i, shift));
      tmp.q.setFromEuler(tmp.e.set(0, p.ang, 0));
      tmp.m.compose(tmp.v.set(p.x, 0.6, -p.y), tmp.q, tmp.s.set(1, 1, 1));
      bodies.current.setMatrixAt(i, tmp.m);
      const f = tour ? tour.fill(i) : wagonFill(i, s.chapter, clock.t);
      if (f > 0.02 && f < 0.98) filling = i;
      tmp.m.compose(tmp.v.set(p.x, 0.6 + lerp(3.4, 5.5, f), -p.y), tmp.q, tmp.s.set(1, f < 0.03 ? 0.0001 : lerp(0.5, 1, f), 1));
      loads.current.setMatrixAt(i, tmp.m);
    }
    bodies.current.instanceMatrix.needsUpdate = true;
    loads.current.instanceMatrix.needsUpdate = true;
    if (filling >= 0 && s.playing && clock.elapsed - last.current > 0.04) {
      last.current = clock.elapsed;
      const p = RAKE.at(wagonD(filling, shift) + (Math.random() - 0.5) * 12);
      chunk(p.x + (Math.random() - 0.5) * 3, 17 + Math.random() * 3, -p.y + (Math.random() - 0.5) * 3, [(Math.random() - 0.5) * 3, -4, (Math.random() - 0.5) * 3], 7, 1 + Math.random() * 0.8);
      if (Math.random() < 0.4) puff(p.x, 10, -p.y, { v: [(Math.random() - 0.5) * 6, 5, (Math.random() - 0.5) * 6], size: 6, grow: 11, life: 1.8, color: COALDUST, alpha: 0.26 });
    }
    const l = RAKE.at(clamp(locoD(shift), 0, RAKE.total));
    loco.current?.position.set(l.x, 0.6, -l.y);
    if (loco.current) loco.current.rotation.y = l.ang;
  });
  return (
    <group ref={grp}>
      <instancedMesh ref={bodies} args={[WAGON, MAT, WAGONS]} frustumCulled={false} castShadow receiveShadow />
      <instancedMesh ref={loads} args={[WAGON_COAL, MAT, WAGONS]} frustumCulled={false} />
      <mesh ref={loco} geometry={LOCO} material={MAT} castShadow />
    </group>
  );
}

/** Overhead electrification: masts every ~55 m along the spur, yard and main lines, with a contact wire over the rake's track. */
function Overhead() {
  const masts = useMemo(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), out: THREE.Matrix4[] = [];
    const along = (pts: V2[], gap: number, side: number) => {
      const path = makePath(pts);
      for (let d = 20; d < path.total; d += gap) {
        const p = path.at(d, side);
        q.setFromEuler(e.set(0, p.ang + (side > 0 ? Math.PI / 2 : -Math.PI / 2), 0));
        m.compose(new THREE.Vector3(p.x, groundH([p.x, p.y]), -p.y), q, new THREE.Vector3(1.25, 1.25, 1.25));
        out.push(m.clone());
      }
    };
    along(RAKE.pts, 56, -9);
    W.rails.filter((r) => r.svc === "main" && r.pts.length > 2).forEach((r) => along(r.pts, 70, 9));
    return out;
  }, []);
  const wire = useMemo(() => { const pts: [number, number, number][] = []; for (let d = 0; d <= RAKE.total; d += 28) { const p = RAKE.at(d); pts.push([p.x, 16.6, -p.y]); } return pts; }, []);
  return (
    <group>
      <instancedMesh args={[OHE_MAST, MAT, masts.length]} castShadow ref={(im) => { if (!im) return; masts.forEach((mm, i) => im.setMatrixAt(i, mm)); im.instanceMatrix.needsUpdate = true; }} />
      <Line points={wire} color="#3a3c44" lineWidth={1} />
    </group>
  );
}

/** Coal sliding out of the tipper onto the hopper grate, with its dust (chapter 4). */
function TipPour() {
  const m = useRef<THREE.Mesh>(null);
  const last = useRef(0);
  const at = useMemo(() => { const p = yardPt(YARD.hopper + 6, LANE_V); return p; }, []);
  useFrame(() => {
    const s = store.get();
    // the shale scenario replays the tip with grey rock, 4.6 s into the checkpoint sequence
    const shale = s.chapter === 4 && s.scenario === 2;
    const t = shale ? clock.t + 4.6 : clock.t;
    const lb = stopL("crusher-intake");
    const on = lb >= 0 ? ramp(lb, TB.intake.pour0 + 0.3, TB.intake.pour0 + 1.4) - ramp(lb, TB.intake.pour1, TB.intake.pour1 + 1.6) : s.chapter === 3 || shale ? ramp(t, 12.6, 13.8) - ramp(t, 14.6, 16.6) : 0;
    if (m.current) {
      m.current.visible = on > 0.02;
      m.current.material = shale ? ROCK : COAL;
      m.current.scale.set(1, Math.max(0.02, on) * 6.5, 1);
      m.current.position.y = 1.9;
    }
    const pouring = lb >= 0 ? lb > TB.intake.pour0 && lb < TB.intake.pour1 : s.chapter === 3 && t > 12.3 && t < 14.9;
    if (pouring && s.playing && clock.elapsed - last.current > 0.03) {
      last.current = clock.elapsed;
      const p = lb >= 0 ? truckPose(HERO) : heroPit(3, t);
      const back = -4.3 * EX, c = Math.cos(p.ang), sn = Math.sin(p.ang);
      for (let k = 0; k < 2; k++) {
        const side = (Math.random() - 0.5) * 6;
        chunk(p.x + c * back - sn * side, 7 + Math.random() * 3, -(p.y + sn * back + c * side), [-c * (6 + Math.random() * 8), 1, sn * (6 + Math.random() * 8)], 2, 1 + Math.random());
      }
      puff(at[0] + (Math.random() - 0.5) * 16, 5, -at[1] + (Math.random() - 0.5) * 12, { v: [(Math.random() - 0.5) * 10, 7 + Math.random() * 6, (Math.random() - 0.5) * 10], size: 9, grow: 16, life: 2.4, color: COALDUST, alpha: 0.36 });
    }
  });
  return (
    <group position={[YARD_O[0], 0, -YARD_O[1]]} rotation={[0, YARD_ANG, 0]}>
      <group position={[YARD.hopper + 8, 0, z(LANE_V)]} scale={[10, 1, 8]}>
        <mesh ref={m} geometry={TIPPED} material={COAL} visible={false} />
      </group>
    </group>
  );
}

export default function Actors() {
  return (
    <group>
      <Truck id={HERO} />
      <Truck id={HERO_ROAD} />
      <Truck id={THIEF_ID} />
      <Truck id={WASTE_ID} />
      <Truck id={STRANGER_ID} />
      {Array.from({ length: N_PIT }, (_, k) => <Truck key={`p${k}`} id={10 + k} />)}
      {Array.from({ length: N_ROAD }, (_, k) => <Truck key={`r${k}`} id={30 + k} />)}
      <Jeep />
      <Shovel />
      <Yard />
      <TipPour />
      <Siding />
      <Rake />
      <Overhead />
    </group>
  );
}
