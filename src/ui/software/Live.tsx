"use client";
/** Live: KPIs, the area map, trips in progress with the signals on each, and the event log. */
import type { Feed } from "../../lib/control";
import { DeviceChip, RunMap, Synthetic, logText, timeOf, toneOf } from "./common";
import { TONE_DOT } from "../theme";

function Kpi({ k, v, tone }: { k: string; v: string; tone?: "bad" | "ok" | "warn" }) {
  return (
    <div className="rounded-lg px-2.5 py-2" style={{ background: "var(--hair)" }}>
      <p className="fg3 text-[10.5px] font-semibold uppercase tracking-wider">{k}</p>
      <p className={`num text-[17px] font-semibold leading-tight ${tone === "bad" ? "text-bad" : tone === "ok" ? "text-ok" : tone === "warn" ? "text-warn" : ""}`}>{v}</p>
    </div>
  );
}

export default function Live({ f }: { f: Feed }) {
  const open = f.events.some((e) => e.type === "trip.opened" || e.type === "rfid.read");
  const alerts = f.matches.length;
  const crit = f.matches.filter((m) => m.tier === "critical").length;
  const state = f.inc.tier === "critical" ? "Critical" : f.inc.tier === "warning" ? "Warning" : "On route";
  // sample background trips so the screen looks like a working shift; they never change
  const others = [["T-209", "Pit → crusher", "18.4 t"], ["T-221", "Pit → crusher", "18.9 t"], ["R-12", "Crusher → Majri", "28.3 t"]] as const;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-4 gap-2">
        <Kpi k="Trips open" v={String(others.length + (open ? 1 : 0))} />
        <Kpi k="Alerts" v={String(alerts)} tone={alerts ? "warn" : undefined} />
        <Kpi k="Critical" v={String(crit)} tone={crit ? "bad" : "ok"} />
        <Kpi k="Devices live" v={String(f.events.length ? new Set(f.events.map((e) => e.device)).size : 0)} />
      </div>
      <RunMap f={f} height={180} />
      <div>
        <p className="kicker mb-1">Trips in progress <Synthetic /></p>
        <table className="w-full text-[12.5px]">
          <thead className="fg3 text-left text-[10.5px] uppercase tracking-wider"><tr><th className="py-1 font-semibold">Truck</th><th className="font-semibold">Trip</th><th className="font-semibold">State</th><th className="text-right font-semibold">Signals</th></tr></thead>
          <tbody>
            {open && (
              <tr className="border-t" style={{ borderColor: "var(--hair)" }}>
                <td className="num py-1 font-semibold">{f.def.truck}</td>
                <td className="num fg2">{f.def.trip}</td>
                <td className={f.inc.tier === "critical" ? "font-semibold text-bad" : f.inc.tier === "warning" ? "font-semibold text-warn" : "text-ok"}>{state}</td>
                <td className="num text-right">{f.inc.witnesses.length ? <span title="Independent signals from the truck's own devices">{f.inc.witnesses.length} of 3</span> : "—"}</td>
              </tr>
            )}
            {others.map(([t, r, c]) => (
              <tr key={t} className="border-t" style={{ borderColor: "var(--hair)" }}>
                <td className="num py-1 font-semibold">{t}</td><td className="fg2">{r}</td><td className="text-ok">On route</td><td className="num fg2 text-right">{c} on board</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <p className="kicker mb-1">Event log</p>
        <ol className="flex flex-col-reverse gap-1" aria-live="polite">
          {f.events.map((e) => {
            const tone = toneOf(e, f);
            return (
              <li key={e.id} className="flex items-start gap-2 text-[12.5px] leading-snug">
                <span className={`mt-[5px] h-2 w-2 shrink-0 rounded-full ${TONE_DOT[tone]}`} />
                <span className="num fg3 w-[58px] shrink-0">{timeOf(f, e.t)}</span>
                <span className="flex-1">{logText(e)}</span>
                <DeviceChip id={e.device} />
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
