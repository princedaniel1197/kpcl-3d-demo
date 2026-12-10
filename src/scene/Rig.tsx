"use client";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { camera as shot, type Cam } from "../lib/chapters";
import { clamp, groundH, lerp } from "../lib/geo";
import { projectLabels } from "../lib/labels";
import { SCENARIOS } from "../lib/scenarios";
import { BUILD, NIGHT, RAKE_CH, boot, clock, onMap, smoothDt, store, tick, useStore } from "../lib/story";
import { buildNight } from "../lib/buildTour";
import { Q } from "../lib/quality";
import { U } from "./mat";
import { SUN_DIR } from "./Terrain";

const RAD = Math.PI / 180;
/**
 * ?ref=x,y,span (with ?capture=1): a north-up view straight down on (x, y), `span` metres across, overlays off.
 * Used to compare the model with the satellite reference mosaics; never part of the talk.
 */
const REF = (() => {
  if (typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("ref");
  if (!v) return null;
  const [x, y, span] = v.split(",").map(Number);
  return Number.isFinite(span) ? { x, y, span } : null;
})();
/** ?view=x,y,h,az,el,dist: a fixed inspection camera (h above the ground at x, y), overlays off. For wheel-height checks. */
const VIEW = (() => {
  if (typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("view");
  if (!v) return null;
  const [x, y, h, az, el, dist] = v.split(",").map(Number);
  return Number.isFinite(dist) ? { x, y, h, az, el, dist } : null;
})();
const SUN = SUN_DIR;
// light-space axes, for snapping the shadow frustum to whole texels (stops shadows crawling as the camera moves)
const L_RIGHT = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN).normalize();
const L_UP = new THREE.Vector3().crossVectors(SUN, L_RIGHT).normalize();
const SHADOW_PX = 4096;
const tmp = new THREE.Color(), tgt = new THREE.Vector3();
const col = (a: string, b: string, u: number, out: THREE.Color) => out.set(a).lerp(tmp.set(b), u);

/** Critically damped follow (frame-rate independent), carrying velocity so motion never starts or stops abruptly. */
function follow(cur: number, target: number, vel: { v: number }, smoothTime: number, dt: number) {
  const omega = 2 / smoothTime, x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cur - target;
  const t = (vel.v + omega * change) * dt;
  vel.v = (vel.v - omega * t) * exp;
  return target + (change + t) * exp;
}
// camera state as six scalars: target x/y/height, azimuth, elevation, log distance
type P6 = [number, number, number, number, number, number];
const toP = (c: Cam): P6 => [c.c[0], c.c[1], c.h, c.az, c.el, Math.log(c.dist)];

export default function Rig() {
  const { camera, scene, size, gl } = useThree();
  const chapter = useStore((s) => s.chapter);
  const mode = useStore((s) => s.mode);
  const scenario = useStore((s) => s.scenario);
  const playing = useStore((s) => s.playing);
  const seek = useStore((s) => s.seek);
  const st = useRef({ p: toP(shot(0, 0, "today")), v: [0, 0, 0, 0, 0, 0].map(() => ({ v: 0 })), tau: 0.25, lastCh: 0, half: 0, free: false, frame: 0, booted: 0, mode: "", cx: 1e9, cz: 1e9, map: false });
  const sun = useRef<THREE.DirectionalLight>(null), hemi = useRef<THREE.HemisphereLight>(null), orbit = useRef<any>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const fog = useMemo(() => new THREE.Fog("#e9eef2", 1000, 60000), []);

  useEffect(() => { scene.fog = fog; return () => { scene.fog = null; }; }, [scene, fog]);
  useEffect(() => { if (REF || VIEW) document.documentElement.classList.add("ref-view"); }, []);
  useEffect(() => { (window as unknown as Record<string, unknown>).__r3f = { gl, scene, camera }; }, [gl, scene, camera]);

  // A new chapter is a new target for the same damped follow: the camera eases over with its
  // velocity intact. Only the cut to and from the map snaps (it is hidden by the fade).
  // A jump made while paused (or a paused link) lands directly on the authored pose.
  useEffect(() => {
    const s = st.current;
    const map = onMap();
    const cut = map || s.map || !store.get().playing;
    s.map = map;
    s.lastCh = chapter;
    s.free = false;
    if (cut) { s.p = toP(shot(chapter, clock.t, mode, scenario)); s.v.forEach((x) => { x.v = 0; }); s.tau = 0.25; }
    else s.tau = 0.95;
  }, [chapter, mode, scenario, seek]);

  // resuming from a paused free look: carry on from the user's view
  useEffect(() => {
    const s = st.current;
    if (!playing || !orbit.current || !s.free) return;
    s.free = false;
    const o = orbit.current.target as THREE.Vector3;
    const d = camera.position.clone().sub(o);
    const dist = d.length();
    if (dist < 1) return;
    s.p = [o.x, -o.z, o.y, Math.atan2(d.x, d.z) / RAD, Math.asin(clamp(d.y / dist, -1, 1)) / RAD, Math.log(dist)];
    s.v.forEach((x) => { x.v = 0; });
    s.tau = 0.7;
  }, [playing, camera]);

  useFrame((_, rawDt) => {
    const s = st.current, g = store.get();
    s.frame++;

    // Boot: put every shader and buffer on the GPU before the story starts, under the loading veil.
    if (!boot.ready) {
      if (s.frame === 3) {
        const was: [THREE.Object3D, boolean, boolean][] = [];
        scene.traverse((o) => { was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
        gl.compile(scene, camera);
        gl.render(scene, camera); // uploads geometry and textures for layers that start hidden
        was.forEach(([o, v, f]) => { o.visible = v; o.frustumCulled = f; });
        s.booted = s.frame;
      }
      if (s.booted && s.frame > s.booted + 6) { boot.ready = true; window.dispatchEvent(new Event("demo:ready")); }
    }

    const dt = smoothDt(rawDt);
    tick(dt);
    // the build tour runs onto the map without a chapter change: cut the camera there, as for the Plants chapter
    const map = onMap();
    if (map !== s.map) { s.map = map; s.p = toP(shot(store.get().chapter, clock.t, g.mode, g.scenario)); s.v.forEach((x) => { x.v = 0; }); s.tau = 0.25; }
    const nightTarget = (g.chapter === NIGHT && SCENARIOS[g.scenario].night) || (g.chapter === BUILD && buildNight()) ? 1 : 0;
    clock.night += (nightTarget - clock.night) * (1 - Math.exp(-dt * 1.6));
    const n = clock.night;
    U.uTime.value = clock.elapsed;
    U.uNight.value = n;

    // the right-hand card and the caption cover part of the frame: shift the optical centre into the free area
    // in split view the story card is not over the scene (the software panel sits beside it), so the shift is small
    const ox = Math.round(size.width * (g.view === "split" ? 0.02 : map && g.chapter !== BUILD ? 0.06 : 0.115)), oy = Math.round(size.height * 0.045);
    const pc = camera as THREE.PerspectiveCamera;
    if (REF || VIEW) { if (pc.view) pc.clearViewOffset(); }
    else if (!pc.view || pc.view.offsetX !== ox || pc.view.offsetY !== oy || pc.view.fullWidth !== size.width || pc.view.fullHeight !== size.height) pc.setViewOffset(size.width, size.height, ox, oy, size.width, size.height);

    if (REF) {
      const up = REF.span / (2 * Math.tan((pc.fov * RAD) / 2));
      camera.up.set(0, 0, -1);
      camera.position.set(REF.x, up, -REF.y);
      camera.lookAt(REF.x, 0, -REF.y);
      orbit.current?.target.set(REF.x, 0, -REF.y);
    } else if (VIEW) {
      const gh = groundH([VIEW.x, VIEW.y]) + VIEW.h, ce = Math.cos(VIEW.el * RAD);
      camera.position.set(VIEW.x + Math.sin(VIEW.az * RAD) * ce * VIEW.dist, gh + Math.sin(VIEW.el * RAD) * VIEW.dist, -VIEW.y + Math.cos(VIEW.az * RAD) * ce * VIEW.dist);
      camera.lookAt(VIEW.x, gh, -VIEW.y);
      orbit.current?.target.set(VIEW.x, gh, -VIEW.y);
    } else if (!s.free) {
      const t = toP(shot(store.get().chapter, clock.t, g.mode, g.scenario));
      t[3] = s.p[3] + ((((t[3] - s.p[3]) % 360) + 540) % 360) - 180; // shortest way round
      s.tau += (0.3 - s.tau) * (1 - Math.exp(-dt * 0.9)); // loose just after a chapter change, tighter while it plays
      for (let i = 0; i < 6; i++) s.p[i] = follow(s.p[i], t[i], s.v[i], s.tau, dt);
      const [cx, cy, h, az, el, ld] = s.p;
      const dist = Math.exp(ld), ce = Math.cos(el * RAD);
      camera.position.set(cx + Math.sin(az * RAD) * ce * dist, h + Math.sin(el * RAD) * dist, -cy + Math.cos(az * RAD) * ce * dist);
      camera.lookAt(cx, h, -cy);
      orbit.current?.target.set(cx, h, -cy);
    }
    camera.updateMatrixWorld();
    projectLabels(camera, size.width, size.height);

    if (orbit.current) tgt.copy(orbit.current.target); else tgt.set(0, 0, 0);
    const dist = camera.position.distanceTo(tgt);
    fog.near = dist * 1.1 + 500;
    fog.far = dist * (map ? 9 : 4) + 8000;
    col("#dde4e8", "#101b2a", n, fog.color);

    if (sun.current) {
      const mode = Q.set.shadows;
      sun.current.castShadow = mode !== "off";
      // "demand" keeps a wider frustum, so the camera can roam inside it before the map must be redrawn
      const margin = mode === "demand" ? 1.45 : 1;
      let half = s.half || 260;
      const want = clamp(dist * 0.62 * margin, 260, 6400);
      // the size moves in 25% steps with hysteresis, so texel size is constant while a shot plays
      if (want > half * 1.02 || want < half * 0.62) half = clamp(260 * Math.pow(1.25, Math.ceil(Math.log(want / 260) / Math.log(1.25))), 260, 6400);
      const resized = half !== s.half || mode !== s.mode;
      if (resized) {
        s.half = half; s.mode = mode;
        const c = sun.current.shadow.camera;
        c.left = -half; c.right = half; c.top = half; c.bottom = -half;
        c.updateProjectionMatrix();
        sun.current.shadow.normalBias = half / 700;
      }
      // live: redraw every other frame. demand: only static things cast (vehicles get soft blobs),
      // so the map is redrawn just when the camera nears its edge, or slowly while something
      // that still casts is moving in a close shot (the excavator, the rake).
      const moving = g.chapter === 1 || g.chapter === RAKE_CH || (g.chapter === 2 && clock.t < 4) || g.chapter === BUILD;
      const drift = Math.hypot((tgt.x - s.cx), (tgt.z - s.cz));
      const due = mode === "live" ? s.frame % 2 === 0 : mode === "demand" ? drift > half * 0.28 || (moving && s.frame % 3 === 0) : false;
      if (mode !== "off" && (resized || due)) {
        s.cx = tgt.x; s.cz = tgt.z;
        const texel = (2 * half) / SHADOW_PX;
        const r = tgt.dot(L_RIGHT), u = tgt.dot(L_UP);
        tgt.addScaledVector(L_RIGHT, Math.round(r / texel) * texel - r).addScaledVector(L_UP, Math.round(u / texel) * texel - u);
        sun.current.position.copy(tgt).addScaledVector(SUN, 6000);
        sun.current.target.position.copy(tgt);
        sun.current.target.updateMatrixWorld();
        sun.current.shadow.needsUpdate = true;
      }
      sun.current.intensity = lerp(2.2, 0.55, n);
      col("#ffe5bf", "#a9c1e5", n, sun.current.color);
    }
    if (hemi.current) {
      hemi.current.intensity = lerp(1.2, 0.7, n);
      col("#cadaea", "#5f7fc4", n, hemi.current.color);
      col("#aa9676", "#1b2338", n, hemi.current.groundColor);
    }
  });

  return (
    <>
      <hemisphereLight ref={hemi} args={["#ffffff", "#e8dcc8", 1.45]} />
      <directionalLight ref={sun} intensity={2.5} castShadow shadow-mapSize={[SHADOW_PX, SHADOW_PX]} shadow-camera-near={500} shadow-camera-far={12000} shadow-bias={-0.00035} shadow-radius={2.5} shadow-autoUpdate={false} />
      <OrbitControls ref={orbit} enabled={!playing} enableDamping={false} maxPolarAngle={1.45} minDistance={120} maxDistance={16000} onStart={() => { st.current.free = true; }} />
    </>
  );
}
