"use client";
/**
 * How it was caught: each independent witness, what it saw and how it confirmed the one before. Built from the
 * matched events, so with fewer phases installed the chain is honestly shorter. Clicking a step flies the 3D
 * camera to the device; "Show me again" replays the run from that moment.
 */
import { explain, runSeek, summary, witnessName, type Feed } from "../../lib/control";
import { STAGES, type Stage } from "../../lib/rules";
import { store, useStore } from "../../lib/story";
import { DeviceChip, timeOf } from "./common";
import { COLOR } from "../theme";

const STAGE_LABEL: Record<Stage, string> = { "left corridor": "Left the corridor", identity: "It is this truck", "crossed boundary": "Crossed the boundary", unloaded: "Unloaded", jammer: "Jammer", "not delivered": "Not delivered", weight: "Weight", pass: "Pass" };

function Meter({ v }: { v: number }) {
  const tone = v >= 80 ? COLOR.bad : v >= 40 ? COLOR.warn : COLOR.sys;
  return (
    <div className="flex items-center gap-3">
      <div className="h-2.5 flex-1 overflow-hidden rounded-full" style={{ background: "var(--hair)" }} role="meter" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label="Confidence this is a theft">
        <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${v}%`, background: tone }} />
      </div>
      <p className="num w-[52px] text-right text-[17px] font-semibold" style={{ color: tone }}>{v}%</p>
    </div>
  );
}

export default function Caught({ f }: { f: Feed }) {
  const cap = useStore((s) => s.cap);
  const w = f.inc.witnesses;
  const stages = STAGES.filter((s) => w.some((x) => x.stages.includes(s)) || (s === "jammer" && f.inc.jammer));
  const sum = summary(f);
  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="kicker mb-1">Confidence this is a theft</p>
        <Meter v={f.inc.confidence} />
        <p className="fg3 mt-1 text-[11.5px]">Each independent witness adds weight. No single sensor can raise a critical alert on its own.{cap < 3 && ` Installed to Phase ${cap}: later-phase devices are not on site, so they cannot witness.`}</p>
      </div>
      {!w.length && <p className="fg2 py-6 text-center text-[13px]">Nothing out of order yet.</p>}
      <ol className="relative flex flex-col gap-2 pl-5">
        <span className="absolute bottom-3 left-[7px] top-3 w-[2px] rounded" style={{ background: "var(--hair)" }} />
        {w.map((x, i) => {
          const ex = explain(x.event, w[i - 1]?.event, f.events);
          return (
            <li key={x.device} className="relative">
              <span className="absolute -left-5 top-2.5 flex h-4 w-4 items-center justify-center rounded-full bg-sys text-[9.5px] font-bold text-white">{i + 1}</span>
              <div role="button" tabIndex={0} onClick={() => store.set({ focus: x.device, playing: false })} onKeyDown={(e) => { if (e.key === "Enter") store.set({ focus: x.device, playing: false }); }} className="cursor-pointer rounded-xl px-3 py-2 transition-shadow hover:shadow-[0_0_0_1.5px_#2f6bff]" style={{ background: "var(--hair)" }} title="Show this device in 3D">
                <div className="flex items-center gap-2">
                  <DeviceChip id={x.device} fly={false} />
                  <span className="text-[12.5px] font-semibold">{witnessName(x.event)}</span>
                  <span className="num fg3 ml-auto text-[12px]">{timeOf(f, x.event.t)}</span>
                </div>
                <p className="mt-1 text-[12.5px] leading-snug">{ex.saw}</p>
                {ex.why && <p className="mt-0.5 text-[12.5px] font-semibold leading-snug text-sys">{ex.why}</p>}
                <button onClick={(e) => { e.stopPropagation(); store.set({ focus: null, playing: true }); runSeek(Math.max(0, x.event.t - 1.5)); }} className="fg2 mt-1 text-[11.5px] font-semibold underline-offset-2 hover:underline">Show me again from {x.device} ↺</button>
              </div>
            </li>
          );
        })}
        {f.inc.jammer && (
          <li className="relative">
            <span className="absolute -left-5 top-2.5 flex h-4 w-4 items-center justify-center rounded-full bg-warn text-[9.5px] font-bold text-white">!</span>
            <div className="rounded-xl bg-warn/10 px-3 py-2">
              <p className="text-[12.5px] font-semibold text-warn">Jammer attempt · {timeOf(f, f.inc.jammer.t)}</p>
              {f.inc.jammer.events.map((e) => <p key={e.id} className="mt-0.5 text-[12.5px] leading-snug">{explain(e, undefined, f.events).saw} <span className="fg2">{explain(e, undefined, f.events).why}</span></p>)}
            </div>
          </li>
        )}
      </ol>
      {stages.length > 0 && (
        <div>
          <p className="kicker mb-1">Witness matrix</p>
          <div className="overflow-x-auto">
            <table className="text-[11.5px]">
              <thead><tr><th />{w.map((x) => <th key={x.device} className="num px-1.5 pb-1 font-semibold">{x.device}</th>)}</tr></thead>
              <tbody>
                {stages.map((s) => (
                  <tr key={s} className="border-t" style={{ borderColor: "var(--hair)" }}>
                    <td className="fg2 whitespace-nowrap py-1 pr-2">{STAGE_LABEL[s]}</td>
                    {w.map((x) => {
                      const on = x.stages.includes(s) || (s === "jammer" && f.inc.jammer?.events.some((e) => e.device === x.device));
                      return <td key={x.device} className="px-1.5 text-center">{on ? <span className="inline-block h-2.5 w-2.5 rounded-full bg-ok" title={`${x.device} confirms: ${STAGE_LABEL[s]}`} /> : <span className="fg3">·</span>}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {sum && f.t >= f.def.dur - 8 && (
        <div className="rounded-xl border px-3 py-2.5" style={{ borderColor: COLOR.sys }}>
          <p className="kicker mb-0.5 text-sys">Summary</p>
          <p className="text-[13px] leading-snug">{sum}</p>
        </div>
      )}
    </div>
  );
}
