"use client";
/** Shared pieces of the control-room software: the feed hook, device chips, the banner and the map. */
import { useEffect, useRef } from "react";
import * as A from "../../lib/anchors";
import { UNIT, type FieldType } from "../../lib/anchors";
import { feed, clockLabel, CORRIDOR_HALF, type Feed } from "../../lib/control";
import { PIT, type V2 } from "../../lib/geo";
import { offTrace } from "../../lib/offroute";
import { clock, store, useDerived } from "../../lib/story";
import type { SensorEvent } from "../../lib/rules";
import { COLOR } from "../theme";

/** The feed, re-rendering only when an event lands, an alert changes, or the presenter acts. */
export function useFeed(): Feed | null {
  useDerived(() => { const f = feed(); const s = store.get(); return f ? `${f.def.key}|${f.events.length}|${f.matches.length}|${s.cap}|${s.ackT}|${s.closed}|${Math.floor(f.t)}` : ""; });
  return feed();
}
export const timeOf = (f: Feed, t: number) => clockLabel(f.def, t);

// ---------- icons (16 px, one stroke weight, drawn for this panel) ----------
const ICON: Record<FieldType | "sys", string> = {
  tracker: "M8 1.5a4 4 0 0 1 4 4c0 3-4 8.5-4 8.5S4 8.5 4 5.5a4 4 0 0 1 4-4zm0 2.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z",
  bodyup: "M1.5 12.5h13M3 12.5V9l8.5-5 1.5 2.5-8 4.5",
  hidden: "M8 3a5 5 0 0 1 5 5M8 5.5A2.5 2.5 0 0 1 10.5 8M3 8a5 5 0 0 0 5 5M5.5 8A2.5 2.5 0 0 0 8 10.5M8 8h.01",
  rfid: "M3 4h10v8H3zM5.5 6.5h5M5.5 9.5h3",
  weighbridge: "M1.5 11h13M3 11V8h10v3M8 8V4.5M6 4.5h4",
  camera: "M2 5.5h9v6H2zM11 7.5l3-2v6l-3-2",
  radar: "M8 14V8M8 8l4.5-4.5M3 13a6.5 6.5 0 0 1 10 0M5 11a3.5 3.5 0 0 1 6 0",
  ptz: "M3.5 4.5h7v5h-7zM10.5 6l2.5-1.5v4L10.5 7M7 9.5V14M4.5 14h5",
  fibre: "M1.5 10c2-3 4 3 6.5 0s4.5-3 6.5 0M1.5 13.5h13",
  drone: "M4 4h.01M12 4h.01M4 4l8 8M12 4l-8 8M2.5 2.5h3M10.5 2.5h3M2.5 13.5h3M10.5 13.5h3",
  gateway: "M8 14V7M5.5 4.5a3.5 3.5 0 0 1 5 0M3.5 2.5a6.3 6.3 0 0 1 9 0M8 7h.01",
  edge: "M2.5 4h11v8h-11zM5 7h2M5 9h4M11 7.5h.01",
  control: "M1.5 3h13v8h-13zM6 14h4M8 11v3",
  sys: "M8 2l5.5 3v6L8 14 2.5 11V5z",
};
export function DevIcon({ type, className = "" }: { type: FieldType | "sys"; className?: string }) {
  return <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden><path d={ICON[type]} /></svg>;
}
/** A device chip: icon, id and phase. Clicking it flies the 3D camera to the device. */
export function DeviceChip({ id, tone = "plain", fly = true }: { id: string; tone?: "plain" | "bad" | "warn" | "ok" | "sys" | "quiet"; fly?: boolean }) {
  const u = UNIT[id];
  const type = (u?.type ?? "sys") as FieldType | "sys";
  const style = tone === "plain" ? { background: "var(--hair)", color: "var(--fg)" } : undefined;
  const cls = { plain: "", bad: "bg-bad/12 text-bad", warn: "bg-warn/15 text-warn", ok: "bg-ok/12 text-ok", sys: "bg-sys/12 text-sys", quiet: "fg3" }[tone];
  const body = (
    <>
      <DevIcon type={type} />
      <span className="num text-[12px] font-semibold">{id === "SYS" ? "Software" : id}</span>
      {u && <span className="text-[10.5px] font-semibold opacity-70">P{u.phase}</span>}
    </>
  );
  if (!fly || !u || (!u.at && !u.truck)) return <span className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-[3px] ${cls}`} style={style}>{body}</span>;
  return <button title={`${u.label}, ${u.site} · show in 3D`} onClick={(e) => { e.stopPropagation(); store.set({ focus: id, playing: false }); }} className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-[3px] transition-shadow hover:shadow-[0_0_0_1.5px_#2f6bff] ${cls}`} style={style}>{body}</button>;
}

/** Permanent banner on every software screen. */
export function Banner() {
  return (
    <p className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-[12px] font-medium leading-snug" style={{ background: "var(--hair)" }}>
      <span className="rounded bg-warn/20 px-1.5 py-[1px] text-[10.5px] font-bold tracking-wider text-warn">SYNTHETIC</span>
      Simulated feed for demonstration; trucks, times and weights are illustrative.
    </p>
  );
}
/** Provenance chip on a data point. */
export const Synthetic = () => <span title="Simulated data, for demonstration" className="rounded px-1 py-[1px] align-[1px] text-[9.5px] font-bold tracking-wider text-warn" style={{ background: "rgba(217,119,6,.13)" }}>SYNTHETIC</span>;

// ---------- the map: corridor, fibre, devices, trucks ----------
type Box = { x0: number; y0: number; x1: number; y1: number };
const PIT_LINE: V2[] = (() => { const o: V2[] = []; for (let d = 0; d <= PIT.total; d += 20) { const p = PIT.at(d); o.push([p.x, p.y]); } return o; })();
function boxOf(f: Feed): Box {
  const pts: V2[] = f.def.events.filter((e) => e.pos).map((e) => e.pos!);
  if (f.def.key === "offroute") pts.push(A.PILOT_MAST, A.TETHER, A.GW_PIT, [3720, -600]);
  if (f.def.key === "dup") pts.push([A.DISPATCH.at[0] - 260, A.DISPATCH.at[1] - 160], [A.DISPATCH.at[0] + 260, A.DISPATCH.at[1] + 160]);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const pad = 90;
  return { x0: Math.min(...xs) - pad, y0: Math.min(...ys) - pad, x1: Math.max(...xs) + pad, y1: Math.max(...ys) + pad };
}
/**
 * Top-down map of the run's area. The approved corridor is drawn in blue, the path actually driven in red once
 * it leaves. The truck's dot moves at 12 Hz without React renders.
 */
export function RunMap({ f, height = 190, trace = true, light = false }: { f: Feed; height?: number; trace?: boolean; light?: boolean }) {
  const b = boxOf(f);
  const W = 600, H = Math.round((W * (b.y1 - b.y0)) / (b.x1 - b.x0));
  const sx = (x: number) => ((x - b.x0) / (b.x1 - b.x0)) * W, sy = (y: number) => ((b.y1 - y) / (b.y1 - b.y0)) * H;
  const path = (pts: V2[]) => pts.map((p, i) => `${i ? "L" : "M"}${sx(p[0]).toFixed(1)} ${sy(p[1]).toFixed(1)}`).join("");
  const scale = W / (b.x1 - b.x0);
  const truck = useRef<SVGGElement>(null), drv = useRef<SVGPathElement>(null);
  const isOff = f.def.key === "offroute";
  useEffect(() => {
    let raf = 0;
    const run = () => {
      raf = requestAnimationFrame(run);
      const g = feed(); if (!g) return;
      const pos = isOff ? offTrace(g.t, 16) : null;
      const at = pos ? pos[pos.length - 1] : [...g.events].reverse().find((e) => e.pos && e.truck === g.def.truck)?.pos;
      if (truck.current && at) truck.current.setAttribute("transform", `translate(${sx(at[0]).toFixed(1)} ${sy(at[1]).toFixed(1)})`);
      if (drv.current && pos) drv.current.setAttribute("d", path(pos));
    };
    run();
    return () => cancelAnimationFrame(raf);
  });
  const units = Object.values(UNIT).filter((u) => u.at && u.at[0] > b.x0 && u.at[0] < b.x1 && u.at[1] > b.y0 && u.at[1] < b.y1 && u.phase <= store.get().cap && u.type !== "edge");
  const ink = light ? "#20242d" : "var(--fg)";
  const breach = f.matches.some((m) => m.rule === "geofence_breach");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ height, width: "100%" }} className="block overflow-hidden rounded-lg" preserveAspectRatio="xMidYMid slice" aria-label="Map of the area: corridor, fibre, devices and the truck">
      <rect width={W} height={H} fill={light ? "#ebe5d6" : "var(--hair)"} />
      {/* approved corridor */}
      <path d={path(PIT_LINE)} stroke={COLOR.sys} strokeOpacity={0.22} strokeWidth={CORRIDOR_HALF * 2 * scale} fill="none" strokeLinejoin="round" />
      <path d={path(PIT_LINE)} stroke={COLOR.sys} strokeWidth={1.4} strokeDasharray="5 4" fill="none" />
      {/* pit zone */}
      {isOff && <circle cx={sx(A.SHOVEL_AT.at[0] + 0)} cy={sy(A.SHOVEL_AT.at[1])} r={180 * scale} fill="none" stroke={COLOR.sys} strokeOpacity={0.5} strokeDasharray="2 3" />}
      {/* buried fibre (Phase 3) */}
      {store.get().cap >= 3 && <path d={path(A.FIBRE_PTS)} stroke="#38bdf8" strokeWidth={2} fill="none" />}
      {trace && isOff && <path ref={drv} stroke={breach ? COLOR.bad : COLOR.sys} strokeWidth={2.4} fill="none" strokeLinecap="round" />}
      {units.map((u) => (
        <g key={u.id} transform={`translate(${sx(u.at![0])} ${sy(u.at![1])})`} onClick={() => store.set({ focus: u.id, playing: false })} className="cursor-pointer">
          <rect x={-3.5} y={-3.5} width={7} height={7} rx={1.5} fill={light ? "#fff" : "var(--card)"} stroke={ink} strokeWidth={1.2} />
          <text x={6} y={-5} fontSize={10.5} fontFamily="var(--font-mono)" fill={ink} opacity={0.8}>{u.id}</text>
        </g>
      ))}
      <g ref={truck}>
        <circle r={8} fill={breach ? COLOR.bad : COLOR.sys} opacity={0.22} />
        <circle r={4.2} fill={breach ? COLOR.bad : COLOR.sys} stroke="#fff" strokeWidth={1.4} />
        <text x={8} y={14} fontSize={11} fontWeight={700} fontFamily="var(--font-mono)" fill={ink}>{f.def.truck}</text>
      </g>
      <text x={W - 8} y={H - 8} textAnchor="end" fontSize={10} fill={ink} opacity={0.6}>Indicative layout · sample truck</text>
    </svg>
  );
}

/** Tone of an event in the log: red for critical alerts, amber for warnings, green for everything that is in order. */
export function toneOf(e: SensorEvent, f: Feed): "ok" | "warn" | "bad" | "sys" {
  const m = f.matches.filter((x) => x.events.some((y) => y.id === e.id));
  if (e.type === "qrt.acknowledged" || e.type === "evidence.sealed" || e.type === "drone.dispatched") return "sys";
  if (m.some((x) => x.tier === "critical" && x.t === e.t)) return "bad";
  if (m.some((x) => x.tier === "warning" && x.t === e.t) || e.type === "gps.lost") return "warn";
  return "ok";
}
/** Plain-English text for a log line. */
export function logText(e: SensorEvent): string {
  const p = e.payload ?? {};
  switch (e.type) {
    case "trip.opened": return `Trip ${e.trip} opened: ${e.truck} left the ${p.zone ?? "loading"} zone, loaded.`;
    case "lora.position": return `${e.truck} position over LoRa${p.gw ? ` via ${p.gw}` : ""}.`;
    case "radar.track": return `Vehicle-size target off the road, ${p.range ?? "?"} m from the mast.`;
    case "ptz.slew": return "Heat camera swung to the radar's bearing.";
    case "ptz.snapshot": return "Heat image taken: a loaded truck.";
    case "drone.dispatched": return "Tethered drone launched.";
    case "drone.track": return `Drone has ${e.truck} in its heat camera.`;
    case "gps.lost": return `${e.truck}: main tracker lost its GPS fix.`;
    case "lora.heartbeat": return `Hidden tracker checked in, no location fix${p.rssi ? ` (${p.rssi} dBm)` : ""}.`;
    case "lora.silent": return `${e.device} stopped checking in.`;
    case "das.alarm": return `Fibre: heavy vehicle over segment ${p.segment}.`;
    case "bodyup.changed": return `${e.truck}: body raised ${p.angle ?? ""}°.`;
    case "rfid.read": return `Tag read: ${e.truck}.`;
    case "camera.capture": return p.heavy ? "Camera: heavy truck at night." : "Camera clip recorded.";
    case "weighbridge.weight": return `${e.truck} weighed: ${p.tonnes} t.`;
    case "pass.issued": return `Transit pass ${p.pass ?? ""} issued for trip ${e.trip}.`;
    case "pass.requested": return `Second pass requested for trip ${e.trip}.`;
    case "qrt.acknowledged": return `Acknowledged by the ${p.by}. ETA ${p.eta}.`;
    case "evidence.sealed": return "Evidence pack sealed. Debit note drafted.";
    default: return e.type;
  }
}
export const nowT = () => feed()?.t ?? clock.t;
