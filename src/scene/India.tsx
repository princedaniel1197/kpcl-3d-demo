"use client";
/**
 * Chapter 8: a stylised regional map. It is deliberately a cropped view of the Deccan with
 * no national boundary drawn, coastlines simplified by hand, an approximate Karnataka
 * outline and an INDICATIVE rail route. It is a diagram, not a survey map.
 */
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import { clamp, makePath, ramp, type V2 } from "../lib/geo";
import { flatShape, ribbon, walls } from "../lib/geom";
import { BUILD, INDIA, clock, onMap, store } from "../lib/story";
import { MAP } from "../lib/anchors";
import { PLANTS_T0, TB } from "../lib/buildTour";
import { C, LOCO, MAT, WAGON, build } from "./kit";
import { terrain } from "./mat";

export { MAP };
/** Map time: the Plants chapter's own clock, or the build tour's plants stop (which shows the journey in its first seconds). */
const mapT = () => (store.get().chapter === BUILD ? Math.max(0, clock.t - PLANTS_T0) * 3.6 : clock.t);
/** In the build tour the rake markers shrink away as the camera drops to the tippler, which is drawn at wagon scale. */
const rakeK = () => (store.get().chapter === BUILD ? 1 - ramp(Math.max(0, clock.t - PLANTS_T0), TB.plants.zoom - 0.6, TB.plants.zoom + 0.4) : 1);
const TOP = 21.7, BOT = 11.6;
const LAND: V2[] = [
  [72.62, TOP], [87.25, TOP], [86.95, 21.2], [86.7, 20.3], [85.85, 19.8], [84.9, 19.26], [84.12, 18.34], [83.3, 17.7], [82.25, 16.95], [82.0, 16.45],
  [81.15, 16.1], [80.85, 15.75], [80.1, 15.45], [80.15, 14.45], [80.3, 13.1], [79.85, 11.93], [79.78, BOT], [75.62, BOT], [75.3, 12.0], [74.83, 12.87],
  [74.7, 13.35], [74.44, 14.28], [74.12, 14.8], [73.8, 15.45], [73.62, 15.85], [73.3, 17.0], [73.1, 17.8], [72.82, 18.95], [72.72, 19.97], [72.83, 20.4], [72.75, 21.1], [72.62, TOP],
].map(([a, b]) => MAP(a, b));
const SAURASHTRA: V2[] = [[69.9, TOP], [70.4, 20.9], [71.0, 20.72], [71.6, 20.9], [72.1, 21.2], [72.25, TOP], [69.9, TOP]].map(([a, b]) => MAP(a, b));
const KARNATAKA: V2[] = [
  [74.1, 14.85], [74.3, 15.6], [74.25, 16.3], [74.6, 16.65], [75.6, 16.95], [75.95, 17.5], [76.5, 17.65], [77.0, 18.3], [77.6, 18.3], [77.65, 17.5],
  [77.45, 16.9], [77.6, 16.3], [77.5, 15.9], [77.1, 15.2], [76.85, 14.9], [77.3, 14.2], [77.5, 13.7], [78.4, 13.5], [78.5, 13.0], [78.2, 12.7],
  [77.6, 12.2], [77.2, 11.8], [76.5, 11.65], [76.1, 11.9], [75.4, 12.2], [75.0, 12.7], [74.83, 12.87], [74.7, 13.35], [74.44, 14.28], [74.1, 14.85],
].map(([a, b]) => MAP(a, b));
// Indicative route: Majri - Ballarshah - Kazipet - Secunderabad - Wadi - Raichur - Guntakal - Ballari
const ROUTE: V2[] = [[79.05, 20.13], [79.35, 19.85], [79.48, 19.35], [79.47, 18.76], [79.5, 17.97], [78.5, 17.43], [77.9, 17.33], [76.98, 17.05], [77.13, 16.77], [77.34, 16.35], [77.36, 16.2], [77.37, 15.17], [76.92, 15.14], [76.76, 15.18]].map(([a, b]) => MAP(a, b));
const route = makePath(ROUTE);
const MINE = ROUTE[0], RTPS = ROUTE[9], BTPS = ROUTE[ROUTE.length - 1];
export const MINE_AT = MINE, RTPS_AT = RTPS, BTPS_AT = BTPS;
const D_RTPS = route.cum[9];
export const CITIES: [string, V2][] = [["Nagpur", MAP(79.09, 21.15)], ["Hyderabad", MAP(78.47, 17.38)], ["Mumbai", MAP(72.88, 19.07)]];

const PLANT = build([
  { k: "cyl", s: [70, 90, 70], p: [-50, 45, 0], c: "#e9e5db", seg: 14 },
  { k: "cyl", s: [70, 90, 70], p: [40, 45, 30], c: "#e3dfd4", seg: 14 },
  { s: [110, 44, 60], p: [0, 22, -80], c: C.shed },
  { k: "cyl", s: [14, 190, 14], p: [80, 95, -80], c: "#d8d3c6", seg: 8 },
  { k: "cyl", s: [15, 14, 15], p: [80, 180, -80], c: C.loco, seg: 8 },
]);

export const rakeA = (t: number) => D_RTPS * ramp(t, 1.2, 8.5);
export const rakeB = (t: number) => route.total * ramp(t, 3.2, 14.2);

function MiniRake({ d }: { d: (t: number) => number }) {
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!g.current || !onMap()) return;
    const t = mapT(), sc = rakeK();
    g.current.visible = sc > 0.02;
    g.current.children.forEach((k, i) => {
      k.scale.setScalar(4.6 * Math.max(0.02, sc));
      const p = route.at(clamp(d(t) - i * 96, 0, route.total));
      k.position.set(p.x, 34, -p.y);
      k.rotation.y = p.ang;
    });
  });
  return (
    <group ref={g}>
      <mesh geometry={LOCO} material={MAT} scale={4.6} castShadow />
      {[0, 1, 2, 3, 4, 5].map((i) => <mesh key={i} geometry={WAGON} material={MAT} scale={4.6} castShadow />)}
    </group>
  );
}

export default function India() {
  const root = useRef<THREE.Group>(null);
  const land = useMemo(() => [LAND, SAURASHTRA].map((p) => ({ top: flatShape(p), side: walls(p, 30, 0) })), []);
  const ka = useMemo(() => flatShape(KARNATAKA), []);
  const trail = useMemo(() => ribbon(ROUTE, 26, 36), []);
  const landMat = useMemo(() => terrain("field", { color: "#e2dccb" }), []);
  const tmat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.62, 2.2), toneMapped: false }), []);
  useFrame(() => {
    if (root.current) root.current.visible = onMap();
    if (!onMap()) return;
    const d = rakeB(mapT());
    // coarse reveal is fine here: the rake hides the join
    let n = route.cum.findIndex((q) => q > d);
    if (n < 0) n = route.cum.length;
    trail.setDrawRange(0, Math.max(0, n - 1) * 6);
  });
  const pin = (p: V2, h = 34): [number, number, number] => [p[0], h, -p[1]];
  return (
    <group ref={root} visible={false}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[1400, -2, 0]} receiveShadow>
        <planeGeometry args={[40000, 30000]} />
        <meshLambertMaterial color="#c9d8e2" />
      </mesh>
      {land.map((l, i) => (
        <group key={i}>
          <mesh geometry={l.top} material={landMat} position={[0, 30, 0]} receiveShadow />
          <mesh geometry={l.side}><meshLambertMaterial color="#cfc7b3" side={THREE.DoubleSide} /></mesh>
        </group>
      ))}
      <mesh geometry={ka} position={[0, 31.5, 0]} receiveShadow><meshLambertMaterial color="#d3dcf3" /></mesh>
      <Line points={KARNATAKA.map((p) => pin(p, 33))} color="#7f93c9" lineWidth={1.5} />
      <Line points={ROUTE.map((p) => pin(p, 35))} color="#6b7280" lineWidth={1.6} dashed dashSize={40} gapSize={30} />
      <mesh geometry={trail} material={tmat} />
      <MiniRake d={rakeA} />
      <MiniRake d={rakeB} />
      {[RTPS, BTPS].map((p, i) => <mesh key={i} geometry={PLANT} material={MAT} position={[p[0] - 150, 31, -p[1] + (i ? 150 : -40)]} scale={1.5} castShadow />)}
      <mesh position={[MINE[0], 33, -MINE[1]]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[60, 24]} /><meshLambertMaterial color={C.coal} /></mesh>
      {CITIES.map(([n, p]) => (
        <group key={n}>
          <mesh position={[p[0], 33, -p[1]]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[22, 16]} /><meshBasicMaterial color="#8b8f99" /></mesh>
        </group>
      ))}
    </group>
  );
}
