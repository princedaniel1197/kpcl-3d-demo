"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

export type Mode = "today" | "system";
/** Two talks: "coal" follows one load (Mine ... Close); "build" walks the hardware (Mine, 14 build stops, Close). */
export type Tour = "coal" | "build";
/** Split: 3D model left, control-room software right. V cycles split, full 3D, full software. */
export type View = "split" | "3d" | "software";
export type Tab = "live" | "alert" | "caught" | "map" | "evidence";
type S = {
  chapter: number; // 0..8 the coal story, 9 = the build tour
  tour: Tour; // which talk is playing
  seek: number; // bumped on every jump, so the camera can land on a paused seek
  mode: Mode; // theft chapter only
  scenario: number; // theft chapter: which attempt is playing (see lib/scenarios)
  hold: boolean; // the presenter picked a scenario by hand: stay on this chapter when it ends
  playing: boolean;
  sel: number | null; // clicked truck id
  phase: 0 | 1 | 2 | 3; // close chapter: 0 = cycle automatically
  started: boolean;
  // ---- control-room software ----
  view: View;
  tab: Tab;
  /** scenario seconds at which the presenter acknowledged the alert on the phone (null: not yet; the team auto-acknowledges) */
  ackT: number | null;
  /** phone put away with N or Esc */
  phoneOff: boolean;
  /** slow motion for explaining a scenario */
  slow: boolean;
  /** installed up to this phase: devices of later phases are hidden in the model and their events never reach the rules */
  cap: 1 | 2 | 3;
  /** a device the camera is flying to (from the catch chain or the system map) */
  focus: string | null;
  /** the second person who approved closing the alert, if any */
  closed: "none" | "proposed" | "approved";
};

let s: S = { chapter: 0, tour: "coal", seek: 0, mode: "today", scenario: 0, hold: false, playing: true, sel: null, phase: 0, started: false, view: "3d", tab: "live", ackT: null, phoneOff: false, slow: false, cap: 3, focus: null, closed: "none" };
/** Everything a scenario run keeps from the presenter, cleared whenever the run starts again. */
const FRESH = { ackT: null, phoneOff: false, focus: null, closed: "none" as const };
const subs = new Set<() => void>();
export const store = {
  get: () => s,
  set: (p: Partial<S>) => { s = { ...s, ...p }; subs.forEach((f) => f()); },
  sub: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
};
export function useStore<T>(sel: (s: S) => T): T {
  return useSyncExternalStore(store.sub, () => sel(s), () => sel(s));
}

/** Per-frame values. The scene reads these every frame; the UI samples them with useTick. */
export const clock = { t: 0, elapsed: 0, night: 0 };

export const DUR = [16, 17, 20, 24, 24, 20, 20, 16, 30, 161];
/** Chapters of the coal story. The build tour is one more chapter after them, outside the story's order. */
export const N = 9;
export const NIGHT = 4, ROAD_CH = 5, RAKE_CH = 6, INDIA = 7, CLOSE = 8, BUILD = 9;
/** Start time of each build stop, plus the total at the end. Filled in by lib/buildTour. In BUILD, clock.t runs through the whole tour. */
export const BUILD_STARTS: number[] = [0, 161];
export const stopCount = () => BUILD_STARTS.length - 1;
/** True while the regional map is the scene: the Plants chapter, or the build tour's last stop (the plants). */
export const onMap = () => s.chapter === INDIA || (s.chapter === BUILD && clock.t >= BUILD_STARTS[BUILD_STARTS.length - 2]);
export const stopIndex = (t = clock.t) => { let i = 0; while (i < BUILD_STARTS.length - 2 && t >= BUILD_STARTS[i + 1]) i++; return i; };
/** Per-scenario lengths [today, with the system], filled in by lib/scenarios. */
export const SCEN_DUR: [number, number][] = [[12, 24]];
/** Scenario index of the off-route catch in the theft chapter (set by lib/scenarios). */
export const OFFROUTE = 5;
export const dur = () => (s.chapter === NIGHT ? (SCEN_DUR[s.scenario] ?? SCEN_DUR[0])[s.mode === "today" ? 0 : 1] : DUR[s.chapter]);

export const go = (c: number, t = 0, tour?: Tour) => {
  c = Math.max(0, Math.min(BUILD, c));
  clock.t = t;
  // Mine and Close belong to both talks; any other chapter decides which one is playing
  const tr = tour ?? (c === BUILD ? "build" : c === 0 || c === CLOSE ? s.tour : "coal");
  store.set({ chapter: c, mode: "today", scenario: 0, hold: false, sel: null, phase: 0, tour: tr, seek: s.seek + 1, slow: false, ...FRESH });
};
/** Jump to a build stop (0-based), `local` seconds into it. */
export const goStop = (i: number, local = 0) => {
  i = Math.max(0, Math.min(stopCount() - 1, i));
  go(BUILD, Math.min(BUILD_STARTS[i] + Math.max(0, local), BUILD_STARTS[i + 1] - 0.05));
};
export const setTour = (tour: Tour) => { if (tour === "build") goStop(0); else go(0, 0, "coal"); };
export const next = () => {
  if (s.chapter === BUILD) { const i = stopIndex(); if (i < stopCount() - 1) goStop(i + 1); else go(CLOSE); }
  else if (s.chapter === 0 && s.tour === "build") goStop(0);
  else if (s.chapter < CLOSE) go(s.chapter + 1);
};
export const prev = () => {
  if (s.chapter === BUILD) { const i = stopIndex(); if (clock.t - BUILD_STARTS[i] > 2.5) goStop(i); else if (i > 0) goStop(i - 1); else go(0); }
  else if (s.chapter === CLOSE && s.tour === "build") goStop(stopCount() - 1);
  else go(clock.t > 2.5 && s.chapter !== CLOSE ? s.chapter : s.chapter - 1);
};
/** Replay the chapter, or the current stop of the build tour. */
export const replay = () => { if (s.chapter === BUILD) goStop(stopIndex()); else go(s.chapter); };
export const setMode = (m: Mode) => { clock.t = 0; store.set({ mode: m, ...FRESH }); };
/** Presenter picks a theft scenario: play it with the system on, and stay on the chapter afterwards. */
export const setScenario = (k: number, mode: Mode = "system") => { clock.t = 0; store.set({ scenario: k, mode, hold: true, ...FRESH }); };
/** Seek inside the chapter (or the build stop that is playing) without leaving it. The presenter's acknowledgement survives only if it came earlier. */
export const seekTo = (t: number) => { clock.t = Math.max(0, t); const a = s.ackT; store.set({ seek: s.seek + 1, focus: null, ...(a != null && a > clock.t ? { ackT: null, phoneOff: false, closed: "none" as const } : {}) }); };
export const VIEWS: View[] = ["split", "3d", "software"];
export const cycleView = () => store.set({ view: VIEWS[(VIEWS.indexOf(s.view) + 1) % VIEWS.length] });
export const togglePlay = () => store.set({ playing: !s.playing });

/** False until every shader and buffer is on the GPU; the story clock waits for it. */
export const boot = { ready: false };

/** ?capture=1: frames are stepped one at a time by a recorder at a fixed rate (see scene/Experience). */
export const capture = { on: typeof window !== "undefined" && new URLSearchParams(window.location.search).has("capture"), fps: 30 };

let dtS = 1 / 60;
/**
 * Frame deltas come from performance.now(), which jitters by a millisecond or two around the
 * display's true interval. Feeding that straight into motion makes it shimmer, so steady
 * frames use a smoothed delta; a genuinely long frame is taken as it is.
 */
export function smoothDt(raw: number) {
  if (capture.on) return 1 / capture.fps;
  raw = Math.min(Math.max(raw, 1 / 400), 0.1);
  if (Math.abs(raw - dtS) < dtS * 0.35) dtS += (raw - dtS) * 0.12;
  else dtS = raw;
  return dtS;
}

/** Advance the story clock. Called once per frame from the scene. */
export function tick(dt: number) {
  if (!boot.ready) return;
  clock.elapsed += dt;
  if (!s.playing) return;
  clock.t += dt * (s.slow ? 0.35 : 1);
  const d = dur();
  if (clock.t < d) return;
  if (s.chapter === NIGHT && s.mode === "today") setMode("system");
  else if (s.chapter === NIGHT && s.hold) clock.t = d;
  else if (s.chapter === BUILD) go(CLOSE);
  else if (s.chapter !== CLOSE) next();
  else clock.t = d;
}

// ---------- UI updates without per-frame React renders ----------
// One 12 Hz timer drives every time-dependent piece of overlay. Components either re-render
// only when a derived value actually changes (useDerived) or write straight to the DOM (useLive).
const tickers = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
const runAll = () => tickers.forEach((f) => f());
function addTicker(f: () => void) {
  tickers.add(f);
  if (!timer) { timer = setInterval(runAll, 83); store.sub(runAll); }
  return () => { tickers.delete(f); };
}
/** Re-render only when fn() returns a different primitive. */
export function useDerived<T extends string | number | boolean>(fn: () => T): T {
  const [v, set] = useState(fn);
  const ref = useRef({ fn, v });
  ref.current.fn = fn;
  useEffect(() => addTicker(() => { const n = ref.current.fn(); if (n !== ref.current.v) { ref.current.v = n; set(n); } }), []);
  return v;
}
/** Apply fn to an element at 12 Hz (text, width...) with no React render. */
export function useLive<E extends HTMLElement>(fn: (el: E) => void) {
  const el = useRef<E>(null);
  const f = useRef(fn);
  f.current = fn;
  useEffect(() => { const run = () => { if (el.current) f.current(el.current); }; run(); return addTicker(run); }, []);
  return el;
}

export function useTick(hz = 10) {
  const [, set] = useState(0);
  useEffect(() => {
    const i = setInterval(() => set((n) => (n + 1) % 1e6), 1000 / hz);
    return () => clearInterval(i);
  }, [hz]);
  return clock;
}
