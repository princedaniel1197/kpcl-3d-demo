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

/** The close chapter lights the solution in two steps: crusher to Majri (1), then the pit (2). There is no third layer. */
export function phaseOn(k: 1 | 2 | 3) {
  const s = store.get();
  if (s.chapter !== CLOSE || k === 3) return false;
  return clock.t > [0, 1.5, 6][k];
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
      <Show when={() => road() && clock.t > T5.team}><Line points={respLine} color={C.sys} lineWidth={2.2} dashed dashSize={26} gapSize={18} toneMapped={false} /></Show>
      <Pulse at={TURN} color={C.bad} r={70} show={() => road() && scen() === 0 && clock.t > T5.off && clock.t < T5.off + 5} />
      {/* yard scenarios: the device that catches each one pulses red when it does */}
      <Pulse at={WB_OUT_AT} h={4} r={46} color={C.bad} show={yard(3, TS.ballastFlag)} />
      <Pulse at={EXIT_AT} h={4} r={46} color={C.bad} show={yard(4, TS.dupRefused)} />
    </group>
  );
}

// ---------- phase hardware on the map (close chapter) ----------
const FIBRE_LINE = dense(A.FIBRE_PTS, 30).map((p) => [p[0], groundH(p) + 5, -p[1]] as [number, number, number]);
const GATE_GEO = build([...archParts(0, 0), { s: [1.2, 20, 1.2], p: [12, 10, 22], c: C.dark }, { s: [4, 2.2, 2.2], p: [10, 20, 22], c: C.white }]);
function Phases() {
  return (
    <group>
      <Pulse at={CONTROL_AT} r={110} show={() => phaseOn(1)} />
      <Pulse at={EXIT_AT} r={70} show={() => phaseOn(1)} />
      <Pulse at={SIDING_WB_AT} r={90} show={() => phaseOn(1)} />
    </group>
  );
}
void FIBRE_LINE; void GATE_GEO; void RADARS; void DRONE_AT; void TRENCHES; void GATES; void IMWB_AT;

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
      <Night />
      <Phases />
      <Selection />
    </group>
  );
}
