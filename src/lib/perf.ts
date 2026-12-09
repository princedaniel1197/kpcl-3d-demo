"use client";
/**
 * Frame-time recorder, on with ?perf=1. Buckets every frame by chapter and by whether the
 * chapter is still easing in ("T", first 2.5 s) or playing ("P").
 *   dt  = time between frames (what the eye sees; quantised to the display's refresh)
 *   cpu = main-thread time spent producing the frame (update + render calls), which is what
 *         decides whether a faster display could be fed
 * window.__perf.report() returns the summary.
 */
import { addAfterEffect, addEffect } from "@react-three/fiber";
import { boot, clock, store } from "./story";

type B = { dt: number[]; cpu: number[]; long: number; longMs: number; gc: number };
const buckets = new Map<string, B>();
const get = (k: string) => { let b = buckets.get(k); if (!b) { b = { dt: [], cpu: [], long: 0, longMs: 0, gc: 0 }; buckets.set(k, b); } return b; };
const key = () => { const s = store.get(); return `${s.chapter + 1}${s.chapter === 4 ? s.mode[0] : ""} ${clock.t < 2.5 ? "T" : "P"}`; };
const q = (a: number[], p: number) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0);

export function startPerf() {
  let last = 0, start = 0, heap = 0, readyAt = 0;
  // nothing is recorded until the scene has finished loading and a second has passed
  const on = () => { if (!boot.ready) return false; if (!readyAt) readyAt = performance.now(); return performance.now() - readyAt > 1000; };
  addEffect(() => {
    const now = performance.now();
    if (last && on()) get(key()).dt.push(now - last);
    last = now; start = now;
  });
  addAfterEffect(() => {
    const now = performance.now();
    if (on()) {
      const b = get(key());
      b.cpu.push(now - start);
      const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      if (m) { if (heap - m.usedJSHeapSize > 1e6) b.gc++; heap = m.usedJSHeapSize; }
    }
  });
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (on()) { const b = get(key()); b.long++; b.longMs += e.duration; } })).observe({ entryTypes: ["longtask"] });
  } catch { /* longtask not supported */ }
  const report = () => {
    const rows: Record<string, unknown>[] = [];
    const all: B = { dt: [], cpu: [], long: 0, longMs: 0, gc: 0 };
    const row = (k: string, b: B) => {
      const d = [...b.dt].sort((x, y) => x - y), c = [...b.cpu].sort((x, y) => x - y);
      const r1 = (v: number) => Math.round(v * 10) / 10;
      return { k, n: d.length, p50: r1(q(d, 0.5)), p95: r1(q(d, 0.95)), p99: r1(q(d, 0.99)), max: r1(d[d.length - 1] ?? 0), o25: d.filter((v) => v > 25).length, o50: d.filter((v) => v > 50).length, cpu50: r1(q(c, 0.5)), cpu95: r1(q(c, 0.95)), cpu99: r1(q(c, 0.99)), cpuMax: r1(c[c.length - 1] ?? 0), long: b.long, longMs: Math.round(b.longMs), gc: b.gc };
    };
    [...buckets.entries()].sort().forEach(([k, b]) => { rows.push(row(k, b)); all.dt.push(...b.dt); all.cpu.push(...b.cpu); all.long += b.long; all.longMs += b.longMs; all.gc += b.gc; });
    rows.push(row("ALL", all));
    const edges = [0, 9, 14, 18, 22, 25, 34, 50, 1e9];
    const hist = edges.slice(0, -1).map((e, i) => `${e}-${edges[i + 1] > 1e8 ? "" : edges[i + 1]}:${all.dt.filter((v) => v >= e && v < edges[i + 1]).length}`).join(" ");
    return { rows, hist };
  };
  (window as unknown as { __perf: unknown }).__perf = { report, reset: () => buckets.clear() };
}
