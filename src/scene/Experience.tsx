"use client";
import { useEffect, useMemo, useRef } from "react";
import type * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import { frameStats, quality, useQuality } from "../lib/quality";
import { boot, capture, onMap, store } from "../lib/story";
import BuildTour, { BuildMap, YardKit } from "./BuildTour";
import OffRoute from "./OffRoute";
import Actors from "./Actors";
import India from "./India";
import Particles from "./Particles";
import Rig from "./Rig";
import System from "./System";
import Terrain, { Sky } from "./Terrain";

/** The mine and everything on it. Hidden while the regional map is showing (decided per frame, so a seek inside the build tour switches on the same frame as the camera). */
function Mine() {
  const g = useRef<THREE.Group>(null);
  useFrame(() => { if (g.current) g.current.visible = !onMap(); });
  return (
    <group ref={g}>
      <Terrain />
      <Actors />
      <System />
      <YardKit />
      <BuildTour />
      <OffRoute />
    </group>
  );
}

/**
 * Frame pacing and the quality watcher. The loop is driven here instead of by R3F so that on a
 * 120 Hz display the scene renders on every second refresh: an even 60 fps looks smoother than
 * a rate that wanders between 70 and 120. Displays at 75 Hz or below render every refresh.
 * ?fps=max renders every refresh regardless.
 *
 * The watcher looks at the last three seconds of rendered frames. If more than one in ten
 * arrived late it gives up one notch of quality, then waits before judging again.
 */
function Pacer({ max, watch }: { max: boolean; watch: boolean }) {
  const advance = useThree((s) => s.advance);
  useEffect(() => {
    if (capture.on) {
      // recording: no animation loop; the recorder steps exact 1/fps frames and screenshots each one
      let ts = 1000;
      (window as unknown as Record<string, unknown>).__cap = {
        step: (n = 1) => { for (let i = 0; i < n; i++) { ts += 1000 / capture.fps; advance(ts / 1000); } },
        ready: () => boot.ready,
      };
      return;
    }
    let raf = 0, n = 0, every = 1, last = 0, lastRender = 0, quietUntil = 0, refresh = 0, decided = false, readyAt = 0;
    const raw: number[] = [], win: number[] = [];
    let seen = quality.get().set;
    const loop = (ts: number) => {
      raf = requestAnimationFrame(loop);
      // The display's refresh is the typical gap between callbacks. It is read once the scene has
      // loaded (while loading, callbacks are late and would make a fast display look slow).
      if (last) { raw.push(ts - last); if (raw.length > 120) raw.shift(); }
      last = ts;
      if (boot.ready && !readyAt) readyAt = ts;
      if (!decided && readyAt && ts - readyAt > 1000 && raw.length >= 60) {
        const sorted = [...raw].sort((x, y) => x - y);
        refresh = sorted[Math.floor(sorted.length * 0.3)];
        every = !max && refresh < 11.5 ? 2 : 1;
        decided = true;
        quietUntil = ts + 3000; // let the first seconds of play settle before judging them
      }
      if (++n % every !== 0) return;
      advance(ts / 1000);
      if (!decided || document.hidden) { lastRender = ts; return; }
      const want = refresh * every;
      // any change of level (the watcher's or the presenter's) costs a hitch of its own: start judging afresh
      if (seen !== quality.get().set) { seen = quality.get().set; win.length = 0; quietUntil = ts + 5000; }
      if (lastRender) { win.push(ts - lastRender); if (win.length > Math.round(3000 / want)) win.shift(); }
      lastRender = ts;
      const late = win.filter((v) => v > want * 1.5).length / Math.max(1, win.length);
      frameStats.fps = win.length ? 1000 / (win.reduce((x, y) => x + y, 0) / win.length) : 0;
      frameStats.late = late; frameStats.every = every; frameStats.refresh = refresh;
      if (watch && quality.get().auto && ts > quietUntil && win.length >= Math.round(2500 / want) && late > 0.1) {
        quality.stepDown();
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [advance, max, watch]);
  return null;
}

export default function Experience() {
  // ?dpr=2 forces the render scale (and stops the watcher), ?fps=max renders every refresh, ?auto=0 stops the watcher
  const q = useMemo(() => new URLSearchParams(typeof window === "undefined" ? "" : window.location.search), []);
  const forced = Number(q.get("dpr")) || 0;
  const native = typeof window === "undefined" ? 1 : window.devicePixelRatio;
  const { set } = useQuality();
  const dpr = forced || Math.min(native, set.dprCap);
  return (
    <Canvas
      flat
      shadows
      frameloop="never"
      dpr={dpr}
      gl={{ antialias: true, logarithmicDepthBuffer: true, powerPreference: "high-performance" }}
      camera={{ fov: 30, near: 10, far: 120000, position: [0, 8000, 8000] }}
      onPointerMissed={() => store.set({ sel: null })}
      onCreated={({ gl }) => {
        // if the GPU drops the context (sleep, external display change), say so instead of freezing
        gl.domElement.addEventListener("webglcontextlost", (e) => { e.preventDefault(); window.dispatchEvent(new Event("demo:gl-lost")); });
        gl.domElement.addEventListener("webglcontextrestored", () => window.dispatchEvent(new Event("demo:gl-back")));
      }}
    >
      <Pacer max={q.get("fps") === "max"} watch={!forced && q.get("auto") !== "0"} />
      <Rig />
      <Sky />
      <Mine />
      <India />
      <BuildMap />
      <Particles />
      {set.post && (
        <EffectComposer multisampling={dpr > 1.3 ? 2 : 4}>
          <Bloom mipmapBlur intensity={0.45} luminanceThreshold={1.1} luminanceSmoothing={0.25} radius={0.55} />
          <Vignette eskil={false} offset={0.28} darkness={0.42} />
        </EffectComposer>
      )}
    </Canvas>
  );
}
