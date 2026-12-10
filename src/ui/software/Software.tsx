"use client";
/**
 * The control-room software, beside the 3D model. Five tabs read the same event bus (lib/control), so every
 * screen agrees with the model at every moment. All data is synthetic; the banner says so on every screen.
 */
import { AnimatePresence, motion } from "motion/react";
import { feed, runSeek, RUN_OFF, clockLabel } from "../../lib/control";
import { NIGHT, OFFROUTE, go, setMode, setScenario, store, togglePlay, useStore, type Tab } from "../../lib/story";
import { SCENARIOS } from "../../lib/scenarios";
import { DUR, EASE } from "../theme";
import { Banner, useFeed } from "./common";
import Live from "./Live";
import Alert from "./Alert";
import Caught from "./Caught";
import SystemMap from "./SystemMap";
import Evidence from "./Evidence";

const TABS: [Tab, string][] = [["live", "Live"], ["alert", "Alert"], ["caught", "How it was caught"], ["map", "System map"], ["evidence", "Evidence"]];

function Controls() {
  const playing = useStore((s) => s.playing);
  const slow = useStore((s) => s.slow);
  const btn = "rounded-full px-2.5 py-1 text-[12px] font-semibold transition-colors hover:bg-black/5";
  return (
    <div className="flex items-center gap-0.5" aria-label="Playback">
      <button className={btn} onClick={() => runSeek(0)} title="Restart the run">↺ Restart</button>
      <button className={btn} onClick={togglePlay} title="Play or pause (Space)">{playing ? "❙❙ Pause" : "▶ Play"}</button>
      <button className={btn} onClick={() => { const f = feed(); store.set({ playing: false }); if (f) runSeek(f.t + 1); }} title="One second forward">Step ›</button>
      <button className={`${btn} ${slow ? "bg-sys text-white hover:bg-sys" : ""}`} onClick={() => store.set({ slow: !slow })} title="Slow motion">Slow</button>
    </div>
  );
}

/** In split view the story panel is not over the model, so the theft chapter's scenario and mode switch live here. */
function ScenarioBar() {
  const ch = useStore((s) => s.chapter), k = useStore((s) => s.scenario), mode = useStore((s) => s.mode);
  if (ch !== NIGHT) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-[12px]">
      <select aria-label="Theft scenario" value={k} onChange={(e) => setScenario(Number(e.target.value), mode)} className="rounded-md border px-1.5 py-1 font-semibold" style={{ borderColor: "var(--hair)", background: "var(--card)" }}>
        {SCENARIOS.map((x, i) => <option key={x.key} value={i}>{x.name}</option>)}
      </select>
      <div className="inline-flex rounded-full p-0.5" style={{ background: "var(--hair)" }}>
        {(["today", "system"] as const).map((m) => (
          <button key={m} onClick={() => setMode(m)} className={`rounded-full px-2.5 py-0.5 font-semibold ${mode === m ? "bg-sys text-white" : "fg2"}`}>{m === "today" ? "Today" : "With the system"}</button>
        ))}
      </div>
    </div>
  );
}

function Idle() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
      <p className="text-[15px] font-semibold">No run on the control-room feed</p>
      <p className="fg2 max-w-[340px] text-[13px] leading-snug">The software plays alongside the night scenarios with the system on, and in the build tour&apos;s &ldquo;Everything working together&rdquo; stop.</p>
      <button onClick={() => { go(NIGHT); setScenario(OFFROUTE, "system"); }} className="pointer-events-auto rounded-full bg-sys px-4 py-2 text-[13px] font-semibold text-white">Play &ldquo;{RUN_OFF.name}&rdquo;</button>
    </div>
  );
}

export default function Software({ full }: { full: boolean }) {
  const tab = useStore((s) => s.tab);
  const cap = useStore((s) => s.cap);
  const f = useFeed();
  const crit = f?.crit != null && f.t >= f.crit;
  return (
    <section aria-label="Control-room software (simulated)" className="pointer-events-auto flex h-full flex-col gap-2.5 overflow-hidden border-l px-4 pb-4 pt-4" style={{ background: "var(--card)", borderColor: "var(--hair)", maxWidth: full ? 1180 : undefined, margin: full ? "0 auto" : undefined }}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="mr-auto">
          <p className="kicker">Baranj control room</p>
          <p className="text-[15px] font-semibold leading-tight">{f ? f.def.name : "Standing by"}</p>
        </div>
        {f && (
          <p className="num text-[13px] font-semibold" aria-live="off">
            <span className={`mr-1.5 inline-block h-2 w-2 rounded-full align-middle ${crit ? "bg-bad" : "bg-ok"}`} />
            {clockLabel(f.def, f.t)}
          </p>
        )}
        <label className="fg2 flex items-center gap-1 text-[12px]" title="Show the system as installed up to this phase">
          Installed to
          <select value={cap} onChange={(e) => store.set({ cap: Number(e.target.value) as 1 | 2 | 3 })} className="rounded-md border px-1 py-0.5 text-[12px] font-semibold" style={{ borderColor: "var(--hair)", background: "var(--card)" }}>
            <option value={1}>Phase 1</option>
            <option value={2}>Phase 2</option>
            <option value={3}>Phase 3</option>
          </select>
        </label>
      </header>
      <ScenarioBar />
      <Banner />
      <nav role="tablist" aria-label="Software screens" className="flex gap-1 border-b" style={{ borderColor: "var(--hair)" }}>
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => store.set({ tab: k })} className={`-mb-px whitespace-nowrap border-b-2 px-2 pb-1.5 text-[12.5px] font-semibold transition-colors ${tab === k ? "border-sys text-sys" : "fg2 border-transparent"}`}>
            {label}
            {k === "alert" && crit && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-bad align-middle" />}
          </button>
        ))}
      </nav>
      {f && <Controls />}
      {!f ? <Idle /> : (
        <AnimatePresence mode="wait">
          <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: DUR.cardOut, ease: EASE }} className="min-h-0 flex-1 overflow-y-auto pr-1">
            {tab === "live" && <Live f={f} />}
            {tab === "alert" && <Alert f={f} />}
            {tab === "caught" && <Caught f={f} />}
            {tab === "map" && <SystemMap f={f} />}
            {tab === "evidence" && <Evidence f={f} />}
          </motion.div>
        </AnimatePresence>
      )}
    </section>
  );
}
