"use client";
/**
 * Render quality. Two starting points:
 *   presentation (default): built to hold a steady frame rate on any laptop or projector
 *   high (?q=high, the settings menu, or the Q key): live shadows from everything, bloom, full detail
 * From either one, the watcher steps down one notch at a time if frames keep arriving late:
 * render scale first, then post-processing, then shadows, then particles and trees.
 * It never steps back up on its own, so the picture cannot flicker between levels.
 */
import { useSyncExternalStore } from "react";

export type Base = "presentation" | "high";
export type Shadows = "live" | "demand" | "off";
export type Settings = { dprCap: number; post: boolean; shadows: Shadows; fx: number; trees: number };

const START: Record<Base, Settings> = {
  high: { dprCap: 1.5, post: true, shadows: "live", fx: 1, trees: 1 },
  presentation: { dprCap: 1.5, post: false, shadows: "demand", fx: 0.6, trees: 0.62 },
};
type Step = { label: string; ok: (s: Settings) => boolean; apply: (s: Settings) => void };
const STEPS: Step[] = [
  { label: "render scale 1.25", ok: (s) => s.dprCap > 1.25, apply: (s) => { s.dprCap = 1.25; } },
  { label: "render scale 1.0", ok: (s) => s.dprCap > 1, apply: (s) => { s.dprCap = 1; } },
  { label: "post-processing off", ok: (s) => s.post, apply: (s) => { s.post = false; } },
  { label: "shadows redrawn on demand", ok: (s) => s.shadows === "live", apply: (s) => { s.shadows = "demand"; } },
  { label: "shadow map off", ok: (s) => s.shadows !== "off", apply: (s) => { s.shadows = "off"; } },
  { label: "fewer particles and trees", ok: (s) => s.fx > 0.3, apply: (s) => { s.fx = 0.3; s.trees = 0.45; } },
];

type State = { base: Base; steps: number; auto: boolean; set: Settings; label: string };
function compute(base: Base, steps: number): { set: Settings; label: string; left: number } {
  const set = { ...START[base] };
  const todo = STEPS.filter((x) => x.ok(set));
  const done: string[] = [];
  // applicability is re-checked as we go: an earlier step can make a later one moot
  let n = steps;
  for (const st of STEPS) { if (n <= 0) break; if (st.ok(set)) { st.apply(set); done.push(st.label); n--; } }
  let left = 0;
  { const probe = { ...set }; for (const st of STEPS) if (st.ok(probe)) { st.apply(probe); left++; } }
  void todo;
  return { set, label: (base === "high" ? "High" : "Presentation") + (done.length ? ` − ${done.length} (${done[done.length - 1]})` : ""), left };
}

const init = compute("presentation", 0);
let q: State = { base: "presentation", steps: 0, auto: true, set: init.set, label: init.label };
/** Read every frame by the scene without subscribing. */
export const Q: { set: Settings } = { set: q.set };
const subs = new Set<() => void>();
const emit = () => { Q.set = q.set; subs.forEach((f) => f()); };
export const quality = {
  get: () => q,
  setBase(base: Base) { const c = compute(base, 0); q = { ...q, base, steps: 0, set: c.set, label: c.label }; emit(); },
  setAuto(auto: boolean) { q = { ...q, auto }; emit(); },
  /** One notch down. Returns false when there is nothing left to give up. */
  stepDown() {
    if (compute(q.base, q.steps).left === 0) return false;
    const c = compute(q.base, q.steps + 1);
    q = { ...q, steps: q.steps + 1, set: c.set, label: c.label };
    emit();
    return true;
  },
};
export function useQuality() {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => q, () => q);
}

/** Live frame statistics for the ?perf=1 overlay. */
export const frameStats = { fps: 0, late: 0, every: 1, refresh: 0 };
