"use client";
/**
 * The tracking system's 3D layer: corridor, zones, devices and alert markers.
 * Device positions are INDICATIVE stand-ins, chosen to tell the story, not surveyed.
 * Nothing here re-renders through React while a chapter plays: visibility and motion are set
 * per frame on refs. The text labels live in ui/Labels.tsx.
 */
import { offL } from "./OffRoute";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import { CROSSING_D, PIT, RESPONSE, ROAD, THIEF, THIEF_TURN_D, TURN, ZONE_C, ZONE_RAD, clamp, groundH, nearestD, ramp, type Path, type V2 } from "../lib/geo";
import { ribbon } from "../lib/geom";
import { T_SHALE } from "../lib/chapters";
import { T5, THIEF_ID, TS, nightT, thief, thiefD } from "../lib/sim";
import { CLOSE, NIGHT, clock, store } from "../lib/story";
import * as A from "../lib/anchors";
import { stopL } from "../lib/buildTour";
import { truckPose } from "./Actors";
import { dense, drape, strip as groundStrip } from "./Terrain";
import { BOOM, C, CAMERA_POLE, DRONE, MAT, RADAR_TOWER, archParts, build } from "./kit";
import { hatch, sweep } from "./overlay";

const glow = (color: string, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
const M = {
  // the corridor is two thin edge lines with a light hatch between: it lies on the road, it does not cover it
  band: hatch(C.sys, { opacity: 0.36, fill: 0.08, line: 0.4, period: 22, band: true }), edge: glow("#3d78ff", 0.95), breach: glow(C.bad, 0.9), warn: glow(C.warn, 0.07), warnRing: glow(C.warn, 0.8),
  sweep: sweep(C.sys, 0, 1.1, "radar", 0.5), cone: glow("#fff1b8", 0.2),
  fibre: glow("#38bdf8", 0.95), trench: new THREE.MeshLambertMaterial({ color: "#6b5a44" }), berm: new THREE.MeshLambertMaterial({ color: "#c7b592", flatShading: true }),
};

// ---------- shared layout (also used by the labels) ----------
export const camPole = A.CROSSING_POLE;
/** Where the jammer scenario's truck was last seen: still on the haul route. */
export const lastFix: V2 = (() => { const p = thief(NIGHT, "system", nightT(1).dark, 1); return [p.x, p.y] as V2; })();
// every device position comes from lib/anchors; re-exported here for the labels
export const { WB_OUT_AT, WB_IN_AT, EXIT_AT, TRENCHES, GATES, RADARS, DRONE_AT, SAMPLER_AT, CONTROL_AT, SIDING_WB_AT, IMWB_AT, FIBRE_TAG } = A;

export function phaseOn(k: 1 | 2 | 3) {
  const s = store.get();
  if (s.chapter !== CLOSE) return false;
  // picked by hand, phases build on each other: choosing Phase 2 keeps Phase 1 on the map
  return s.phase === 0 ? clock.t > [0, 1.5, 6, 10.5][k] : k <= s.phase;
}
const sysNight = () => { const s = store.get(); return s.chapter === NIGHT && s.mode === "system"; };
const nightRoad = () => sysNight() && store.get().scenario <= 1;

/** Ribbon following a path at a lateral offset; inside the pit each edge sits on the terrain so it never cuts into a bench. */
function strip(path: Path, width: number, off: number, lift: number) {
  const pts = path.cum.map((d) => { const p = path.at(d, off); return [p.x, p.y] as V2; });
  if (!path.hs) return ribbon(pts, width, lift);
  const g = drape(pts, path.hs, width, lift);
  const a = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < a.count; i++) a.setY(i, Math.max(a.getY(i), groundH([a.getX(i), -a.getZ(i)]) + lift));
  return g;
}
const upto = (path: Path, d: number) => { let n = path.cum.findIndex((c) => c > d); if (n < 0) n = path.cum.length; return Math.max(0, n - 1) * 6; };

function Corridor({ path, show, reveal }: { path: Path; show: () => boolean; reveal?: () => number }) {
  const geos = useMemo(() => [strip(path, 60, 0, 2.6), strip(path, 2.4, 30, 3), strip(path, 2.4, -30, 3)], [path]);
  const g = useRef<THREE.Group>(null);
  const last = useRef(-1);
  useFrame(() => {
    if (!g.current) return;
    g.current.visible = show();
    if (!g.current.visible) return;
    const n = upto(path, reveal ? reveal() : path.total);
    if (n !== last.current) { last.current = n; geos.forEach((x) => x.setDrawRange(0, n)); }
  });
  return (
    <group ref={g} visible={false}>
      <mesh geometry={geos[0]} material={M.band} renderOrder={3} />
      <mesh geometry={geos[1]} material={M.edge} renderOrder={4} />
      <mesh geometry={geos[2]} material={M.edge} renderOrder={4} />
    </group>
  );
}

/** A group whose visibility is decided each frame, without a React render. */
function Show({ when, children }: { when: () => boolean; children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useFrame(() => { if (g.current) g.current.visible = when(); });
  return <group ref={g} visible={false}>{children}</group>;
}

function ZoneRing() {
  const pts = useMemo(() => Array.from({ length: 73 }, (_, i) => {
    const a = (i / 72) * Math.PI * 2;
    const p: V2 = [ZONE_C[0] + Math.cos(a) * ZONE_RAD, ZONE_C[1] + Math.sin(a) * ZONE_RAD];
    return [p[0], groundH(p) + 5, -p[1]] as [number, number, number];
  }), []);
  return <Show when={() => store.get().chapter === 1 || phaseOn(2) || stopL("pit") >= 0}><Line points={pts} color={C.sys} lineWidth={2.5} dashed dashSize={16} gapSize={10} toneMapped={false} /></Show>;
}

function Pulse({ at, h = 3, color = C.sys, r = 40, show }: { at: V2; h?: number; color?: string; r?: number; show: () => boolean }) {
  const m = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => glow(color, 0.8), [color]);
  useFrame(() => {
    if (!m.current) return;
    m.current.visible = show();
    if (!m.current.visible) return;
    const u = (clock.elapsed * 0.7) % 1;
    m.current.scale.setScalar(r * (0.35 + u * 0.9));
    mat.opacity = 0.85 * (1 - u);
  });
  return <mesh ref={m} material={mat} position={[at[0], groundH(at) + h, -at[1]]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={6} visible={false}><ringGeometry args={[0.86, 1, 40]} /></mesh>;
}

// ---------- chapter 5: theft scenarios ----------
const scen = () => store.get().scenario;
/** Markers for the two night scenarios (0 diverted truck, 1 jammer) and the three yard ones. */
function Night() {
  const breach = useMemo(() => strip(THIEF, 9, 0, 3.4), []);
  const respLine = useMemo(() => {
    const stop = THIEF.at(CROSSING_D + 250);
    const d1 = nearestD(RESPONSE, [stop.x, stop.y]);
    const pts: [number, number, number][] = [];
    for (let d = d1 - 1150; d <= d1; d += 25) { const p = RESPONSE.at(d); pts.push([p.x, p.h + 4, -p.y]); }
    return pts;
  }, []);
  const jam = useRef<THREE.Mesh>(null), disc = useRef<THREE.Mesh>(null), cone = useRef<THREE.Mesh>(null), br = useRef<THREE.Mesh>(null);
  const i0 = THIEF.cum.findIndex((d) => d > THIEF_TURN_D);
  const lastN = useRef(-1);
  const road = () => sysNight() && scen() <= 1;
  useFrame(() => {
    const on = road(), tt = clock.t, nt = nightT(scen());
    if (br.current) {
      br.current.visible = on && tt > nt.off;
      if (br.current.visible) {
        const n = upto(THIEF, thiefD("system", tt));
        if (n !== lastN.current) { lastN.current = n; breach.setDrawRange(i0 * 6, Math.max(0, n - i0 * 6)); }
      }
    }
    const dark = on && tt > nt.dark;
    if (disc.current && jam.current) {
      disc.current.visible = jam.current.visible = dark;
      if (dark) {
        const q = truckPose(THIEF_ID);
        const u = (clock.elapsed * 0.9) % 1;
        disc.current.position.set(q.x, q.h + 3.2, -q.y);
        jam.current.position.set(q.x, q.h + 3.4, -q.y);
        jam.current.scale.setScalar(20 + u * 46);
        M.warnRing.opacity = 0.8 * (1 - u);
      }
    }
    if (cone.current) (cone.current.material as THREE.MeshBasicMaterial).opacity = tt > T5.cam - 1.2 && tt < T5.cam + 0.5 ? 0.3 : 0.05;
  });
  const yard = (k: number, at: number) => () => sysNight() && scen() === k && clock.t > at;
  return (
    <group>
      <mesh ref={br} geometry={breach} material={M.breach} renderOrder={7} visible={false} />
      <mesh ref={disc} material={M.warn} rotation={[-Math.PI / 2, 0, 0]} scale={42} renderOrder={6} visible={false}><circleGeometry args={[1, 40]} /></mesh>
      <mesh ref={jam} material={M.warnRing} rotation={[-Math.PI / 2, 0, 0]} renderOrder={7} visible={false}><ringGeometry args={[0.9, 1, 40]} /></mesh>
      <Show when={() => road() && clock.t > nightT(scen()).dark}>
        <mesh material={M.breach} position={[lastFix[0], groundH(lastFix) + 26, -lastFix[1]]}><boxGeometry args={[1.6, 52, 1.6]} /></mesh>
      </Show>
      <Pulse at={lastFix} color={C.bad} r={46} show={() => road() && clock.t > nightT(scen()).dark} />
      {/* crossing camera (Phase 2) */}
      <Show when={() => road() || phaseOn(2)}>
        <group position={[camPole.at[0], groundH(camPole.at), -camPole.at[1]]} rotation={[0, camPole.ang - Math.PI / 2, 0]}>
          <mesh geometry={CAMERA_POLE} material={MAT} />
          <Show when={road}>
            <mesh ref={cone} material={M.cone} position={[24, 3.3, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[1.6, 1, 1]}><circleGeometry args={[22, 28]} /></mesh>
            <mesh position={[8.6, 24, 0]}><boxGeometry args={[0.8, 1.4, 1.4]} /><meshBasicMaterial color={[6, 1.2, 0.8]} toneMapped={false} /></mesh>
          </Show>
        </group>
      </Show>
      <Show when={() => road() && clock.t > T5.team}><Line points={respLine} color={C.sys} lineWidth={2.2} dashed dashSize={26} gapSize={18} toneMapped={false} /></Show>
      <Pulse at={TURN} color={C.bad} r={70} show={() => road() && scen() === 0 && clock.t > T5.off && clock.t < T5.off + 5} />
      {/* yard scenarios: the device that catches each one pulses red when it does */}
      <Pulse at={SAMPLER_AT} h={50} r={30} color={C.bad} show={yard(2, TS.shaleFlag)} />
      <Pulse at={WB_OUT_AT} h={4} r={46} color={C.bad} show={yard(3, TS.ballastFlag)} />
      <Pulse at={EXIT_AT} h={4} r={46} color={C.bad} show={yard(4, TS.dupRefused)} />
    </group>
  );
}

// ---------- phase hardware on the map (close chapter) ----------
const FIBRE_LINE = dense(A.FIBRE_PTS, 30).map((p) => [p[0], groundH(p) + 5, -p[1]] as [number, number, number]);
const GATE_GEO = build([...archParts(0, 0), { s: [1.2, 20, 1.2], p: [12, 10, 22], c: C.dark }, { s: [4, 2.2, 2.2], p: [10, 20, 22], c: C.white }]);
function Phases() {
  const trench = useMemo(() => TRENCHES.map((t) => ({ a: groundStrip(dense(t, 20), 16, 1.2), b: groundStrip(dense(t, 20), 34, 0.8) })), []);
  const fibre = FIBRE_LINE;
  const sweeps = useRef<(THREE.Mesh | null)[]>([]), drone = useRef<THREE.Group>(null);
  useFrame(() => {
    if (store.get().chapter !== CLOSE) return;
    sweeps.current.forEach((m, i) => { if (m) m.rotation.z = clock.elapsed * 0.9 + i * 2; });
    if (drone.current) drone.current.position.y = A.HOTSPOT_H + A.TETHER_H + 4 * Math.sin(clock.elapsed * 1.3);
  });
  return (
    <group>
      <Show when={() => phaseOn(2)}>
        {trench.map((t, i) => (
          <group key={i}>
            <mesh geometry={t.b} material={M.berm} />
            <mesh geometry={t.a} material={M.trench} />
          </group>
        ))}
        {GATES.map((g, i) => (
          <group key={i} position={[g.at[0], groundH(g.at), -g.at[1]]} rotation={[0, g.ang, 0]}>
            <mesh geometry={GATE_GEO} material={MAT} />
            <mesh geometry={BOOM} material={MAT} position={[4, 7, 15]} rotation={[0, Math.PI / 2, 0]} />
          </group>
        ))}
      </Show>
      {GATES.map((g, i) => <Pulse key={i} at={g.at} r={90} show={() => phaseOn(2)} />)}
      <Show when={() => phaseOn(3)}>
        {RADARS.map((r, i) => (
          <group key={i} position={[r[0], groundH(r), -r[1]]}>
            <mesh geometry={RADAR_TOWER} material={MAT} scale={1.6} />
            <mesh ref={(m) => { sweeps.current[i] = m; }} material={M.sweep} position={[0, 6, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={5}>
              <circleGeometry args={[620, 40, 0, 1.1]} />
            </mesh>
          </group>
        ))}
        <Line points={fibre} color="#38bdf8" lineWidth={3} toneMapped={false} />
        <group ref={drone} position={[DRONE_AT[0], A.HOTSPOT_H + A.TETHER_H, -DRONE_AT[1]]}>
          <mesh geometry={DRONE} material={MAT} scale={3.2} />
        </group>
        <Line points={[[DRONE_AT[0], A.HOTSPOT_H, -DRONE_AT[1]], [DRONE_AT[0], A.HOTSPOT_H + A.TETHER_H - 2, -DRONE_AT[1]]]} color="#3b3f4a" lineWidth={1.2} />
      </Show>
      <Pulse at={CONTROL_AT} r={110} show={() => phaseOn(1)} />
      <Pulse at={EXIT_AT} r={70} show={() => phaseOn(1)} />
      <Pulse at={SIDING_WB_AT} r={90} show={() => phaseOn(1)} />
      <Pulse at={IMWB_AT} r={90} show={() => phaseOn(2)} />
    </group>
  );
}

function Selection() {
  const g = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (!g.current) return;
    const sel = store.get().sel;
    g.current.visible = sel != null;
    if (sel == null) return;
    const p = truckPose(sel);
    g.current.visible = p.vis;
    g.current.position.set(p.x, p.h + 3.2, -p.y);
    g.current.rotation.z = clock.elapsed;
  });
  return <mesh ref={g} rotation={[-Math.PI / 2, 0, 0]} material={M.edge} renderOrder={8} visible={false}><ringGeometry args={[24, 27, 6]} /></mesh>;
}

/** The haul route picked out in the overview, so "about 5 km" is visibly the winding route and not the gap between pit and crusher. */
function RouteTrace() {
  const pts = useMemo(() => PIT.cum.filter((_, i) => i % 2 === 0).map((d) => { const p = PIT.at(d); return [p.x, p.h + 6, -p.y] as [number, number, number]; }), []);
  return <Show when={() => store.get().chapter === 0}><Line points={pts} color="#ffffff" lineWidth={2.4} dashed dashSize={34} gapSize={22} toneMapped={false} /></Show>;
}

export default function System() {
  return (
    <group>
      <ZoneRing />
      <RouteTrace />
      <Corridor path={PIT} show={() => { const c = store.get().chapter; return c === 2 || c === 3 || nightRoad() || phaseOn(2) || stopL("haul") >= 0 || stopL("backup") >= 0 || offL().l >= 0; }} reveal={() => (store.get().chapter === 2 ? clamp(ramp(clock.t, 0.4, 13)) * PIT.total : PIT.total)} />
      <Corridor path={ROAD} show={() => store.get().chapter === 5 || phaseOn(1) || stopL("road") >= 0} reveal={() => ROAD.total - 178} />
      <Pulse at={SAMPLER_AT} h={50} r={24} show={() => store.get().chapter === 3 && clock.t > T_SHALE} />
      <Night />
      <Phases />
      <Selection />
    </group>
  );
}
