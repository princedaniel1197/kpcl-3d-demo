/**
 * The off-route catch in 3D ("Night diversion, T-214"): the gateway's LoRa rings, the corridor breach, the radar
 * sweep and lock, the heat-camera beam, the tethered drone flying out on its cable, the fibre alarm pin and the
 * heap of coal left in the field. Each device shows only if its phase is installed (the software's phase selector).
 *
 * Shown in the theft chapter's off-route scenario and in the build tour's "Everything working together" stop. In
 * the build tour the mast and drone base are already drawn by BuildTour, so only the moving parts are added here.
 */
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as A from "../lib/anchors";
import { stopL } from "../lib/buildTour";
import { groundH, lerp, ramp, smooth, type V2 } from "../lib/geo";
import { DUMP_AT, OT, droneAt, offAt, offTruck } from "../lib/offroute";
import { BUILD, NIGHT, OFFROUTE, clock, store } from "../lib/story";
import { TIPPED } from "./Actors";
import { C, COAL, MAT, merge, placed } from "./kit";
import * as K from "./kitBuild";
import { sweep as sweepMat } from "./overlay";

const glow = (color: string, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
const RING = new THREE.RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2);
const ROD = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);
const UP = new THREE.Vector3(0, 1, 0);
const HH = A.HOTSPOT_H;
const v3 = (p: V2, h = 0) => new THREE.Vector3(p[0], groundH(p) + h, -p[1]);
const tA = new THREE.Vector3(), tB = new THREE.Vector3(), tD = new THREE.Vector3();

/** Seconds into the run, and which run: -1 when nothing off-route is on screen. */
export function offL(): { l: number; system: boolean; build: boolean } {
  const s = store.get();
  if (s.chapter === NIGHT && s.scenario === OFFROUTE) return { l: s.mode === "today" ? Math.min(clock.t * 2, 30) : clock.t, system: s.mode === "system", build: false };
  if (s.chapter === BUILD) { const l = stopL("everything"); if (l >= 0) return { l, system: true, build: true }; }
  return { l: -1, system: false, build: false };
}
const cap = () => store.get().cap;

function stretch(m: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, thick: number) {
  tD.subVectors(b, a); const L = tD.length();
  m.position.copy(a).addScaledVector(tD, 0.5); m.scale.set(thick, L, thick);
  m.quaternion.setFromUnitVectors(UP, tD.divideScalar(L || 1));
}

/** Expanding rings at a point, once per listed time. */
function Rings({ at, times, color, r = 30, life = 1.1, need = 1 }: { at: () => THREE.Vector3 | null; times: number[]; color: string; r?: number; life?: number; need?: number }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const mats = useMemo(() => [0, 1].map(() => glow(color, 0.8)), [color]);
  useFrame(() => {
    const o = offL(), p = o.l >= 0 && o.system && cap() >= need ? at() : null;
    [0, 1].forEach((k) => {
      const m = refs.current[k]; if (!m) return;
      const t0 = [...times].reverse().find((x) => o.l >= x + k * 0.3);
      const u = t0 == null ? 1 : (o.l - t0 - k * 0.3) / life;
      m.visible = !!p && u >= 0 && u < 1;
      if (!m.visible) return;
      m.position.copy(p!); m.scale.setScalar(4 + r * smooth(u)); mats[k].opacity = 0.85 * (1 - u);
    });
  });
  return <>{[0, 1].map((k) => <mesh key={k} ref={(m) => { refs.current[k] = m; }} geometry={RING} material={mats[k]} renderOrder={9} visible={false} />)}</>;
}

const N_CABLE = 22;
export default function OffRoute() {
  const root = useRef<THREE.Group>(null), statics = useRef<THREE.Group>(null), hot = useRef<THREE.Group>(null);
  const radar = useRef<THREE.Mesh>(null), ptz = useRef<THREE.Mesh>(null), sweep = useRef<THREE.Mesh>(null), beam = useRef<THREE.Mesh>(null);
  const drone = useRef<THREE.Mesh>(null), dbeam = useRef<THREE.Mesh>(null), cable = useRef<THREE.InstancedMesh>(null);
  const heap = useRef<THREE.Group>(null), pin = useRef<THREE.Group>(null), trail = useRef<THREE.Group>(null), fibre = useRef<THREE.Group>(null), gw = useRef<THREE.Group>(null);
  const geo = useMemo(() => ({
    hotspot: merge([placed(K.MAST, A.PILOT_MAST[0], 0, -A.PILOT_MAST[1], 0.4), placed(K.TETHER_BASE, A.TETHER[0], 0, -A.TETHER[1], -0.5)]),
    gw: merge([placed(K.GATEWAY_MAST, A.GW_PIT[0], groundH(A.GW_PIT), -A.GW_PIT[1], 0.8)]),
  }), []);
  const camAt = useMemo(() => { const c = Math.cos(0.4), s = Math.sin(0.4); return new THREE.Vector3(A.PILOT_MAST[0] + c * K.MAST_CAM[0], K.MAST_CAM[1], -A.PILOT_MAST[1] - s * K.MAST_CAM[0]); }, []);
  const reel = useMemo(() => { const c = Math.cos(-0.5), s = Math.sin(-0.5); return new THREE.Vector3(A.TETHER[0] + c * K.TETHER_REEL[0], K.TETHER_REEL[1], -A.TETHER[1] - s * K.TETHER_REEL[0]); }, []);
  const mats = useMemo(() => ({ sweep: sweepMat(C.sys, -0.32, 0.32, "view", 0.3), beam: glow("#ff5a4a", 0.55), dbeam: glow("#fff1b8", 0.08), cable: new THREE.MeshBasicMaterial({ color: "#1d1f26" }), pin: new THREE.MeshBasicMaterial({ color: C.bad, toneMapped: false }) }), []);
  const sweepGeo = useMemo(() => new THREE.CircleGeometry(1, 40, -0.32, 0.64).rotateX(-Math.PI / 2), []);
  const coneGeo = useMemo(() => new THREE.ConeGeometry(1, 1, 20, 1, true).translate(0, -0.5, 0), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const pts = useMemo(() => Array.from({ length: N_CABLE + 1 }, () => new THREE.Vector3()), []);
  // the dirt track, as a red trace once the truck has left the corridor
  const trailPts = useMemo(() => A.OFF_PATH.pts.map((p, i) => [p[0], A.OFF_PATH.hs![i] + 1.2, -p[1]] as [number, number, number]), []);
  const fibrePts = useMemo(() => A.FIBRE_PTS.map((p) => [p[0], groundH(p) + 0.8, -p[1]] as [number, number, number]), []);
  const hit = useMemo(() => v3(A.OFF_FIBRE.at, 0), []);
  const dump = useMemo(() => v3(DUMP_AT, 0), []);
  useFrame(() => {
    const o = offL(), l = o.l, on = l >= 0, c = cap(), e = clock.elapsed;
    if (root.current) root.current.visible = on;
    if (!on) return;
    const sys = o.system;
    if (statics.current) statics.current.visible = !o.build && sys && c >= 3;
    if (gw.current) gw.current.visible = !o.build && sys && c >= 2;
    const p3 = sys && c >= 3;
    if (hot.current) hot.current.visible = p3;
    if (fibre.current) fibre.current.visible = p3 && !o.build;
    if (trail.current) trail.current.visible = sys && c >= 2 && l >= OT.off;
    // the coal left in the field: it builds up as the body tips, and stays
    if (heap.current) { const u = ramp(l, OT.tip0 + 0.6, OT.tipDone + 0.4); heap.current.visible = u > 0.02; heap.current.scale.set(9, Math.max(0.02, u) * 3.2, 7); }
    if (pin.current) { pin.current.visible = p3 && l >= OT.das; pin.current.scale.y = ramp(l, OT.das, OT.das + 0.5); }
    if (!p3) return;
    const tp = offTruck(l), tx = tp.x, tz = -tp.y;
    // radar: scans, then holds on the truck once it has it
    const bearing = Math.atan2(-(tz + A.PILOT_MAST[1]), tx - A.PILOT_MAST[0]);
    const scan = l < OT.radar ? bearing + 1.4 - (l / OT.radar) * 1.4 + 0.3 * Math.sin(e * 3) : bearing + 0.04 * Math.sin(e * 2);
    if (radar.current) radar.current.rotation.y = scan;
    if (sweep.current) { sweep.current.rotation.y = scan; mats.sweep.opacity = l >= OT.radar ? 0.44 : 0.3; }
    // PTZ swings to the radar's bearing and holds a beam on the truck
    if (ptz.current) ptz.current.rotation.y = lerp(bearing + 2.2, bearing, ramp(l, OT.ptz - 0.6, OT.ptz + 0.4));
    if (beam.current) {
      beam.current.visible = l >= OT.ptz + 0.4 && l < OT.overdue;
      if (beam.current.visible) { tB.set(tx, tp.h - HH + 4, tz); tA.copy(camAt).y -= 3.6; stretch(beam.current, tA.clone(), tB, 0.55); }
    }
    // the drone: up from its pad and out towards the truck on its cable
    const d = droneAt(l), dp = tA.set(d.x, d.h - HH + Math.sin(e * 1.1) * 1.2, -d.y);
    if (drone.current) { drone.current.position.copy(dp); drone.current.rotation.set(0.04 * Math.sin(e * 1.3), 0.6 + 0.2 * Math.sin(e * 0.3), 0.03 * Math.cos(e * 1.1)); }
    if (cable.current) {
      for (let i = 0; i <= N_CABLE; i++) { const u = i / N_CABLE, b = 4 * u * (1 - u); pts[i].set(lerp(reel.x, dp.x, u), lerp(reel.y, dp.y - 4.4, u) - b * 9, lerp(reel.z, dp.z, u)); }
      for (let i = 0; i < N_CABLE; i++) { stretch(dummy, pts[i], pts[i + 1], 0.5); dummy.updateMatrix(); cable.current.setMatrixAt(i, dummy.matrix); }
      cable.current.instanceMatrix.needsUpdate = true;
    }
    if (dbeam.current) {
      dbeam.current.visible = l >= OT.droneLock;
      if (dbeam.current.visible) {
        tB.set(tx, tp.h - HH + 2, tz); const a = dp.clone(); a.y -= 3;
        tD.copy(tB).sub(a); const L = tD.length();
        dbeam.current.position.copy(a); dbeam.current.scale.set(18, L, 18); dbeam.current.quaternion.setFromUnitVectors(UP, tD.divideScalar(-L));
      }
    }
  });
  const loraTimes = [0.2, OT.onCorridor, 6.5, OT.off, 10.8, OT.still, OT.jam + 0.6];
  const truck = () => { const p = offTruck(offL().l); return tA.set(p.x, p.h + 1.5, -p.y); };
  return (
    <group ref={root} visible={false}>
      <group ref={gw} visible={false}><mesh geometry={geo.gw} material={MAT} castShadow /></group>
      <group ref={trail} visible={false}><Line points={trailPts} color={C.bad} lineWidth={2.6} dashed dashSize={10} gapSize={6} toneMapped={false} /></group>
      <group ref={fibre} visible={false}><Line points={fibrePts} color="#38bdf8" lineWidth={2.2} toneMapped={false} transparent opacity={0.8} /></group>
      <group ref={heap} position={[dump.x - 6, dump.y + 0.2, dump.z]} visible={false}><mesh geometry={TIPPED} material={COAL} /></group>
      <group ref={pin} position={hit} visible={false}>
        <mesh material={mats.pin} position={[0, 17, 0]}><boxGeometry args={[0.9, 34, 0.9]} /></mesh>
        <mesh material={mats.pin} position={[0, 35, 0]}><sphereGeometry args={[2.4, 12, 8]} /></mesh>
      </group>
      <group position={[0, HH, 0]}>
        <group ref={statics} visible={false}><mesh geometry={geo.hotspot} material={MAT} castShadow receiveShadow /></group>
        <group ref={hot} visible={false}>
          <mesh ref={radar} geometry={K.RADAR_HEAD} material={MAT} position={[A.PILOT_MAST[0], K.MAST_RADAR_Y, -A.PILOT_MAST[1]]} />
          <mesh ref={ptz} geometry={K.PTZ} material={MAT} position={camAt} rotation={[0, 0.4, 0]} />
          <mesh ref={drone} geometry={K.TDRONE} material={MAT} />
          <instancedMesh ref={cable} args={[ROD, mats.cable, N_CABLE]} frustumCulled={false} />
          <mesh ref={sweep} geometry={sweepGeo} material={mats.sweep} position={[A.PILOT_MAST[0], 9, -A.PILOT_MAST[1]]} scale={[460, 1, 460]} renderOrder={5} />
          <mesh ref={beam} geometry={ROD} material={mats.beam} renderOrder={9} visible={false} />
          <mesh ref={dbeam} geometry={coneGeo} material={mats.dbeam} renderOrder={8} visible={false} />
        </group>
      </group>
      {/* LoRa fixes at the pit gateway, the breach, the radar's hit, the fibre alarm, the body raised */}
      <Rings at={() => v3(A.GW_PIT, 37)} times={loraTimes} color={C.sys} r={16} life={0.7} need={2} />
      <Rings at={truck} times={loraTimes} color={C.sys} r={22} life={0.8} need={2} />
      <Rings at={() => { const p = offAt(OT.off); return v3(p, 1.5); }} times={[OT.off, OT.off + 1, OT.still]} color={C.bad} r={60} life={1.3} need={2} />
      <Rings at={truck} times={[OT.radar, OT.radar + 1]} color={C.bad} r={40} need={3} />
      <Rings at={() => hit.clone().setY(hit.y + 1)} times={[OT.das, OT.das + 0.5, OT.das + 1]} color={C.warn} r={46} life={1.2} need={3} />
      <Rings at={truck} times={[OT.bodyUp, OT.bodyUp + 0.6]} color={C.bad} r={34} need={2} />
    </group>
  );
}
