"use client";
/**
 * System map: every device in the run, the network it reports over, the edge box, the rules engine, and the two
 * outputs (this screen and the phone). A pulse travels the whole chain each time a device reports. Devices that
 * have said nothing yet are grey and dashed; devices of a later phase than installed are marked "not installed".
 */
import { useEffect, useRef } from "react";
import { UNIT, type Unit } from "../../lib/anchors";
import type { Feed } from "../../lib/control";
import { store, useStore } from "../../lib/story";
import { COLOR } from "../theme";
import { DevIcon, timeOf } from "./common";

const W = 560, ROW = 34, TOP = 30;
const X = { dev: 8, net: 196, edge: 300, eng: 396, out: 492 };
type Pt = [number, number];

function Pulse({ pts, tone }: { pts: Pt[]; tone: string }) {
  const ref = useRef<SVGCircleElement>(null);
  useEffect(() => {
    const L: number[] = [0];
    for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = L[L.length - 1], t0 = performance.now(), dur = 1400;
    let raf = 0;
    const run = () => {
      const u = (performance.now() - t0) / dur, el = ref.current;
      if (!el) return;
      if (u >= 1) { el.setAttribute("opacity", "0"); return; }
      const d = u * total; let i = 1; while (i < L.length - 1 && L[i] < d) i++;
      const k = (d - L[i - 1]) / (L[i] - L[i - 1] || 1);
      el.setAttribute("cx", String(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k));
      el.setAttribute("cy", String(pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k));
      raf = requestAnimationFrame(run);
    };
    run();
    return () => cancelAnimationFrame(raf);
  }, [pts]);
  return <circle ref={ref} r={4} fill={tone} style={{ filter: `drop-shadow(0 0 4px ${tone})` }} />;
}

export default function SystemMap({ f }: { f: Feed }) {
  const cap = useStore((s) => s.cap);
  // the run's devices, in the order they first report
  const ids: string[] = [];
  for (const e of [...f.def.events].sort((a, b) => a.t - b.t)) if (UNIT[e.device] && !ids.includes(e.device)) ids.push(e.device);
  const devs = ids.map((i) => UNIT[i]);
  const nets = [...new Set(devs.map((u) => u.via ?? u.net))];
  const edges = [...new Set(devs.map((u) => u.edge))];
  const H = TOP + Math.max(devs.length, 3) * ROW + 10;
  const yDev = (i: number) => TOP + i * ROW + ROW / 2;
  const spread = (n: number, i: number) => TOP + ((i + 0.5) * (H - TOP - 10)) / n;
  const yNet = (u: Unit) => spread(nets.length, nets.indexOf(u.via ?? u.net));
  const yEdge = (u: Unit) => spread(edges.length, edges.indexOf(u.edge));
  const yEng = (H + TOP - 10) / 2;
  const heard = new Set(f.events.map((e) => e.device));
  const route = (u: Unit, i: number): Pt[] => [[X.dev + 150, yDev(i)], [X.net, yNet(u)], [X.net + 70, yNet(u)], [X.edge, yEdge(u)], [X.edge + 64, yEdge(u)], [X.eng, yEng], [X.eng + 64, yEng]];
  const recent = f.events.filter((e) => UNIT[e.device] && f.t - e.t < 1.4 && f.t >= e.t);
  const phone = f.crit != null && f.t >= f.crit;
  const box = (x: number, y: number, w: number, label: string, sub: string, on: boolean, key?: string) => (
    <g key={key ?? label} transform={`translate(${x} ${y - 13})`}>
      <rect width={w} height={26} rx={6} fill="var(--card)" stroke={on ? COLOR.sys : "var(--fg3)"} strokeWidth={on ? 1.4 : 1} strokeDasharray={on ? undefined : "3 3"} />
      <text x={8} y={11} fontSize={10.5} fontWeight={600} fill="var(--fg)">{label}</text>
      <text x={8} y={21} fontSize={9} fill="var(--fg3)">{sub}</text>
    </g>
  );
  return (
    <div className="flex flex-col gap-2">
      <p className="fg2 text-[12.5px] leading-snug">Every reading travels device → network → edge box → rules engine → screen and phone. Click a device to see it in 3D.</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" aria-label="System map">
        {[["Devices", X.dev], ["Network", X.net], ["Edge", X.edge], ["Rules", X.eng], ["Out", X.out]].map(([l, x]) => <text key={l} x={Number(x)} y={14} fontSize={10} fontWeight={700} letterSpacing=".08em" fill="var(--fg3)">{String(l).toUpperCase()}</text>)}
        {devs.map((u, i) => {
          const live = heard.has(u.id), installed = u.phase <= cap;
          const r = route(u, i);
          return <polyline key={`l${u.id}`} points={r.slice(0, 6).map((p) => p.join(",")).join(" ")} fill="none" stroke={live ? COLOR.sys : "var(--fg3)"} strokeOpacity={live ? 0.45 : 0.3} strokeDasharray={live ? undefined : "3 4"} strokeWidth={1.2} />;
        })}
        <polyline points={`${X.eng + 64},${yEng} ${X.out},${yEng - 22}`} fill="none" stroke={COLOR.sys} strokeOpacity={0.45} />
        <polyline points={`${X.eng + 64},${yEng} ${X.out},${yEng + 22}`} fill="none" stroke={phone ? COLOR.bad : "var(--fg3)"} strokeOpacity={0.45} strokeDasharray={phone ? undefined : "3 4"} />
        {devs.map((u, i) => {
          const live = heard.has(u.id), installed = u.phase <= cap;
          const last = [...f.events].reverse().find((e) => e.device === u.id);
          return (
            <g key={u.id} transform={`translate(${X.dev} ${yDev(i) - 13})`} className="cursor-pointer" onClick={() => store.set({ focus: u.id, playing: false })} opacity={installed ? 1 : 0.55}>
              <title>{`${u.label}, ${u.site} · Phase ${u.phase}${last ? ` · last report ${timeOf(f, last.t)}` : ""}`}</title>
              <rect width={150} height={26} rx={6} fill="var(--card)" stroke={live ? COLOR.sys : "var(--fg3)"} strokeWidth={live ? 1.4 : 1} strokeDasharray={live ? undefined : "3 3"} />
              <g transform="translate(6 6)" color={live ? COLOR.sys : "var(--fg3)"}><foreignObject width={14} height={14}><DevIcon type={u.type} /></foreignObject></g>
              <text x={25} y={11} fontSize={10.5} fontWeight={600} fontFamily="var(--font-mono)" fill="var(--fg)">{u.id}<tspan fill="var(--fg3)" fontWeight={500}> P{u.phase}</tspan></text>
              <text x={25} y={21} fontSize={9} fill="var(--fg3)">{installed ? (live ? u.label : `${u.label} · silent`) : "not installed"}</text>
            </g>
          );
        })}
        {nets.map((n) => { const u = devs.find((d) => (d.via ?? d.net) === n)!; return box(X.net, yNet(u), 70, n, u.via ? "LoRaWAN" : "link", heard.has(n) || devs.some((d) => (d.via ?? d.net) === n && heard.has(d.id)), `n${n}`); })}
        {edges.map((n) => { const u = devs.find((d) => d.edge === n)!; return box(X.edge, yEdge(u), 64, n, UNIT[n]?.site ?? "", devs.some((d) => d.edge === n && heard.has(d.id)), `e${n}`); })}
        {box(X.eng, yEng, 64, "Rules", `${f.matches.length} alert${f.matches.length === 1 ? "" : "s"}`, true, "eng")}
        {box(X.out, yEng - 22, 64, "Screen", "control room", true, "scr")}
        {box(X.out, yEng + 22, 64, "Phone", phone ? "alerted" : "quiet", phone, "ph")}
        {recent.map((e) => {
          const i = ids.indexOf(e.device);
          if (i < 0) return null;
          const r = route(devs[i], i);
          const tone = f.matches.some((m) => m.tier === "critical" && m.events.some((x) => x.id === e.id)) ? COLOR.bad : COLOR.sys;
          return <Pulse key={e.id} pts={[...r, [X.out, tone === COLOR.bad ? yEng + 22 : yEng - 22]]} tone={tone} />;
        })}
      </svg>
      <p className="fg3 text-[11.5px]">Grey dashed: installed but has not reported on this run. Faded: a later phase than the one selected above.</p>
    </div>
  );
}
