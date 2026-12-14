/**
 * The off-route catch in 3D ("Night diversion, T-214"): the tracker's 4G position pings, the pit-geofence breach,
 * the body raised in a field and the heap of coal left there. Every signal comes from the truck itself: GPS
 * tracker, load sensor and body-up sensor.
 *
 * Shown in the theft chapter's off-route scenario and in the build tour's "Everything working together" stop.
 */
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as A from "../lib/anchors";
import { stopL } from "../lib/buildTour";
import { groundH, ramp, smooth, type V2 } from "../lib/geo";
import { DUMP_AT, OT, offAt, offTruck } from "../lib/offroute";
import { BUILD, NIGHT, OFFROUTE, clock, store } from "../lib/story";
import { TIPPED } from "./Actors";
import { C, COAL } from "./kit";

const glow = (color: string, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
const RING = new THREE.RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2);
const v3 = (p: V2, h = 0) => new THREE.Vector3(p[0], groundH(p) + h, -p[1]);
const tA = new THREE.Vector3();

/** Seconds into the run, and which run: -1 when nothing off-route is on screen. */
export function offL(): { l: number; system: boolean; build: boolean } {
  const s = store.get();
  if (s.chapter === NIGHT && s.scenario === OFFROUTE) return { l: s.mode === "today" ? Math.min(clock.t * 2, 30) : clock.t, system: s.mode === "system", build: false };
  if (s.chapter === BUILD) { const l = stopL("everything"); if (l >= 0) return { l, system: true, build: true }; }
  return { l: -1, system: false, build: false };
}

/** Expanding rings at a point, once per listed time. */
function Rings({ at, times, color, r = 30, life = 1.1 }: { at: () => THREE.Vector3 | null; times: number[]; color: string; r?: number; life?: number }) {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const mats = useMemo(() => [0, 1].map(() => glow(color, 0.8)), [color]);
  useFrame(() => {
    const o = offL(), p = o.l >= 0 && o.system ? at() : null;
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

export default function OffRoute() {
  const root = useRef<THREE.Group>(null), heap = useRef<THREE.Group>(null), trail = useRef<THREE.Group>(null);
  // the dirt track, as a red trace once the truck has left the pit geofence
  const trailPts = useMemo(() => A.OFF_PATH.pts.map((p, i) => [p[0], A.OFF_PATH.hs![i] + 1.2, -p[1]] as [number, number, number]), []);
  const dump = useMemo(() => v3(DUMP_AT, 0), []);
  useFrame(() => {
    const o = offL(), l = o.l, on = l >= 0;
    if (root.current) root.current.visible = on;
    if (!on) return;
    if (trail.current) trail.current.visible = o.system && l >= OT.off;
    // the coal left in the field: it builds up as the body tips, and stays
    if (heap.current) { const u = ramp(l, OT.tip0 + 0.6, OT.tipDone + 0.4); heap.current.visible = u > 0.02; heap.current.scale.set(9, Math.max(0.02, u) * 3.2, 7); }
  });
  // the tracker's 4G reports (the same times as its events in lib/offroute)
  const fixTimes = [0.2, OT.onCorridor, 6.5, OT.off, 11.5, OT.still, 16.5, OT.jam, 21.5, 24, OT.stop];
  const truck = () => { const p = offTruck(offL().l); return tA.set(p.x, p.h + 1.5, -p.y); };
  return (
    <group ref={root} visible={false}>
      <group ref={trail} visible={false}><Line points={trailPts} color={C.bad} lineWidth={2.6} dashed dashSize={10} gapSize={6} toneMapped={false} /></group>
      <group ref={heap} position={[dump.x - 6, dump.y + 0.2, dump.z]} visible={false}><mesh geometry={TIPPED} material={COAL} /></group>
      {/* tracker fixes, the geofence breach, the body raised, the load gone */}
      <Rings at={truck} times={fixTimes} color={C.sys} r={22} life={0.8} />
      <Rings at={() => { const p = offAt(OT.off); return v3(p, 1.5); }} times={[OT.off, OT.off + 1, OT.still]} color={C.bad} r={60} life={1.3} />
      <Rings at={truck} times={[OT.bodyUp, OT.bodyUp + 0.6, OT.tipDone]} color={C.bad} r={34} />
    </group>
  );
}
