"use client";
/**
 * The right-hand card for each chapter. Nothing here re-renders on a timer: discrete states
 * come through useDerived (renders only when the state changes) and running numbers are
 * written straight into the DOM by useLive.
 */
import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import gsap from "gsap";
import { toLatLon, WAGONS } from "../lib/geo";
import { HERO, HERO_ROAD, RAKE_T, T4, T6, T_OPEN, THIEF_ID, heroDist, rakeTonnes, roadKm, truckInfo, wagonFill, wagonsWeighed } from "../lib/sim";
import { SCENARIOS, fill } from "../lib/scenarios";
import { BUILD, CLOSE, INDIA, NIGHT, clock, go, goStop, next, prev, setMode, setScenario, store, useDerived, useLive, useStore } from "../lib/story";
import { COST_ONE_TIME, COST_RUNNING, DEVICES, N_STOPS, PHASE_COST, SEGMENTS, STOPS, activeRow, buildNow, buildStatus, phasesOf, type Device } from "../lib/buildTour";
import { truckPose } from "../scene/Actors";

const ease = [0.22, 1, 0.36, 1] as const;
const en = (v: number, d = 0) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} transition={{ duration: 0.5, ease }} data-avoid="28" className={`card pointer-events-auto w-full p-5 ${className}`}>
      {children}
    </motion.div>
  );
}
export const Label = ({ children }: { children: React.ReactNode }) => <p className="fg3 text-[11px] font-semibold uppercase tracking-[0.08em]">{children}</p>;
export function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-[5px] text-[13px]">
      <span className="fg3 shrink-0">{k}</span>
      <span className="num text-right text-[12.5px]">{children}</span>
    </div>
  );
}
/** Text that changes continuously, written to the DOM at 12 Hz without a render. */
export function Live({ fn }: { fn: () => string }) {
  const ref = useLive<HTMLSpanElement>((el) => { const v = fn(); if (el.textContent !== v) el.textContent = v; });
  return <span ref={ref} />;
}
export function Pill({ tone, children }: { tone: "sys" | "ok" | "bad" | "warn" | "mute"; children: React.ReactNode }) {
  const c = { sys: "bg-sys/12 text-sys", ok: "bg-ok/12 text-ok", bad: "bg-bad/12 text-bad", warn: "bg-warn/15 text-warn", mute: "bg-black/5 fg3" }[tone];
  return <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${c}`}>{children}</span>;
}
export function Step({ done, live, tone = "sys", time, children }: { done: boolean; live?: boolean; tone?: "sys" | "warn"; time?: string; children: React.ReactNode }) {
  return (
    <li className={`flex items-center gap-3 py-[5px] text-[13px] transition-opacity duration-500 ${done || live ? "" : "opacity-35"}`}>
      <motion.span key={done ? "d" : "p"} initial={done ? { scale: 0.3 } : false} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 520, damping: 16 }} className={`flex h-[16px] w-[16px] shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white ${done ? (tone === "warn" ? "bg-warn" : "bg-sys") : live ? "bg-sys/40" : "border hair"}`}>{done ? (tone === "warn" ? "!" : "✓") : ""}</motion.span>
      <span className="flex-1 leading-snug">{children}</span>
      {time && <span className="num fg3 text-[11.5px]">{done ? time : ""}</span>}
    </li>
  );
}
const Sample = () => <p className="fg3 mt-3 border-t pt-2.5 text-[11px] hair">Sample data, for illustration.</p>;
const position = (id: number) => () => { const p = truckPose(id); const ll = toLatLon(p.x, p.y); return `${ll.lat.toFixed(5)}° N, ${ll.lon.toFixed(5)}° E`; };

// ---------- 1. the gap ----------
function GapPanel() {
  const num = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const o = { v: 0 };
    const tw = gsap.to(o, { v: 18000, duration: 2.4, delay: 0.6, ease: "power2.out", onUpdate: () => { if (num.current) num.current.textContent = en(o.v); } });
    return () => { tw.kill(); };
  }, []);
  return (
    <Card>
      <Label>An illustrative month · sample figures</Label>
      <div className="mt-3">
        <Row k="Left by road (transit passes)">300,000 t</Row>
        <div className="mb-2 h-[6px] rounded-full bg-sys/80" />
        <Row k="Loaded on rail (railway receipts)">282,000 t</Row>
        <div className="flex h-[6px] overflow-hidden rounded-full">
          <div className="bg-sys/80" style={{ width: "94%" }} />
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8, duration: 0.8 }} className="flex-1 bg-bad" />
        </div>
      </div>
      <div className="mt-5 border-t pt-4 hair">
        <p className="fg3 text-[12px]">Not reconciled</p>
        <p className="num mt-1 text-[38px] font-semibold leading-none tracking-[-0.03em] text-bad"><span ref={num}>0</span> <span className="text-[20px]">t</span></p>
        <p className="fg2 mt-2 text-[13px]">6% of the coal that left by road, with nothing to say where it went.</p>
        <p className="fg3 mt-2 text-[11px] leading-snug">Illustrative figures for this public demo, not KPCL data.</p>
      </div>
    </Card>
  );
}

// ---------- 2-4. hero trip ----------
/** How far the hero trip has got: 0 not opened, 1 opened, 2 in corridor done ... 7 closed. */
function tripStage() {
  const ch = store.get().chapter, t = clock.t;
  const after = (k: number, at: number) => ch > k || (ch === k && t >= at);
  if (!after(1, T_OPEN)) return 0;
  if (ch < 3) return ch === 2 ? 1.5 : 1;
  return after(3, T4.closed) ? 7 : after(3, T4.empty) ? 6 : after(3, T4.bodyUp) ? 5 : after(3, T4.full) ? 4 : after(3, T4.tag) ? 3 : 2;
}
function TripCard() {
  const st = useDerived(tripStage);
  const info = truckInfo(HERO);
  if (st === 0) return null;
  const closed = st >= 7;
  return (
    <Card>
      <div className="flex items-center justify-between">
        <Label>Trip record</Label>
        <Pill tone={closed ? "ok" : "sys"}>{closed ? "Closed" : "Open"}</Pill>
      </div>
      <p className="num mt-2 text-[21px] font-semibold tracking-[-0.02em]">{info.reg}</p>
      <div className="mt-2">
        <Row k="Tag">{info.tag}</Row>
        <Row k="Position"><Live fn={position(HERO)} /></Row>
        <Row k="Since loading"><Live fn={() => `${(heroDist(store.get().chapter, clock.t) / 1000).toFixed(1)} km · ${truckPose(HERO).moving ? "moving" : "stopped"}`} /></Row>
      </div>
      <ol className="mt-2 border-t pt-2 hair">
        <Step done time="06:41">Loaded at the face</Step>
        <Step done time="06:42">Left the loading zone, trip opened</Step>
        <Step done={st >= 2} live={st === 1.5} time="06:57">Stayed inside the corridor</Step>
        <Step done={st >= 3} time="06:58">Tag read at crusher gate</Step>
        <Step done={st >= 4} time="06:59">Weighed full · 31.2 t</Step>
        <Step done={st >= 5} time="07:01">Body raised at the hopper</Step>
        <Step done={st >= 6} time="07:03">Weighed empty · 12.5 t</Step>
      </ol>
      <AnimatePresence>
        {closed && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} transition={{ duration: 0.5, ease }} className="overflow-hidden">
            <div className="mt-2 flex items-center justify-between rounded-lg bg-ok/10 px-3 py-2.5 text-[13px] font-medium text-ok">
              <span>Coal received at crusher</span><span className="num">18.7 t ✓</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <Sample />
    </Card>
  );
}

// ---------- 5. theft scenarios ----------
function NightPanel() {
  const view = useStore((st) => st.view);
  const mode = useStore((s) => s.mode);
  const k = useStore((s) => s.scenario);
  const sc = SCENARIOS[k];
  const n = useDerived(() => SCENARIOS[store.get().scenario].alerts.filter((a) => clock.t >= a.at).length);
  const ended = useDerived(() => { const e = SCENARIOS[store.get().scenario].end; return !!e && clock.t >= e.at; });
  const reg = truckInfo(THIEF_ID).reg;
  const dot = { bad: "bg-bad", warn: "bg-warn", sys: "bg-sys", ok: "bg-ok" };
  return (
    <Card className="!p-4">
      <Label>Scenario</Label>
      <div className="mt-2 flex flex-wrap gap-1.5" role="tablist" aria-label="Theft scenario">
        {SCENARIOS.map((x, i) => (
          <button key={x.key} role="tab" aria-selected={i === k} onClick={() => setScenario(i)} className={`rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition-colors ${i === k ? "bg-sys text-white" : "fg2"}`} style={i === k ? undefined : { background: "var(--hair)" }}>
            {x.name}
          </button>
        ))}
      </div>
      <div className="mt-3 flex rounded-full p-1" style={{ background: "var(--hair)" }} role="tablist" aria-label="Today or with the system">
        {(["today", "system"] as const).map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`flex-1 rounded-full px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${mode === m ? (m === "system" ? "bg-sys text-white" : "bg-white text-ink") : "fg2"}`}>
            {m === "today" ? "Today" : "With the system"}
          </button>
        ))}
      </div>
      <div className={`mt-3 ${mode === "system" && sc.software && (view !== "3d" || !sc.alerts.length) ? "" : "min-h-[232px]"}`}>
        {mode === "system" && sc.software && (view !== "3d" || !sc.alerts.length) ? (
          <p className="fg2 rounded-lg px-3 py-2 text-[12.5px] leading-snug" style={{ background: "var(--hair)" }}>
            {view === "3d" ? <>The alerts for this one play in the control-room software. Press <b>V</b> for the split view.</> : <>The alerts play live in the control-room software beside the model.</>}
          </p>
        ) : mode === "today" ? (
          <motion.div key={"t" + k} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}>
            <Label>What anyone sees</Label>
            {sc.todayRows.map(([a, b]) => <Row key={a} k={a}>{b}</Row>)}
            <p className="fg2 mt-3 text-[13px] leading-relaxed">{sc.todayNote}</p>
          </motion.div>
        ) : (
          <motion.div key={"s" + k} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}>
            <div className="flex items-center justify-between"><Label>Control room</Label><span className="num fg3 text-[11.5px]">{n} of {sc.alerts.length}</span></div>
            <ul className="mt-2 space-y-1.5">
              {sc.alerts.slice(0, n).map((a) => (
                <motion.li key={a.title} initial={{ opacity: 0, y: 10, backgroundColor: "rgba(120,140,255,0.16)" }} animate={{ opacity: 1, y: 0, backgroundColor: "rgba(120,140,255,0)" }} transition={{ duration: 0.45, ease, backgroundColor: { duration: 1.4 } }} className="-mx-2 flex gap-3 rounded-lg px-2 py-1">
                  <span className="relative mt-[6px] h-2 w-2 shrink-0"><span className={`absolute inset-0 rounded-full ${dot[a.tone]}`} /><motion.span initial={{ scale: 1, opacity: 0.8 }} animate={{ scale: 3.2, opacity: 0 }} transition={{ duration: 1.1, repeat: 2 }} className={`absolute inset-0 rounded-full ${dot[a.tone]}`} /></span>
                  <div>
                    <p className="text-[13px] font-semibold leading-tight">{a.title} <span className="num fg3 ml-1 text-[11px] font-normal">{a.time}</span></p>
                    <p className="fg2 mt-0.5 text-[12.5px] leading-snug">{fill(a.body, reg)}</p>
                  </div>
                </motion.li>
              ))}
            </ul>
            {ended && sc.end && (
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-3 rounded-lg bg-sys/15 px-3 py-2 text-[12.5px] font-medium">{sc.end.text}</motion.p>
            )}
          </motion.div>
        )}
      </div>
      <p className="fg3 mt-2 border-t pt-2.5 text-[11px] leading-snug hair"><span className="font-semibold">Caught by:</span> {sc.caughtBy.toLowerCase()}. Sample truck, times and weights.</p>
    </Card>
  );
}

// ---------- 6. road leg ----------
function RoadCard() {
  const st = useDerived(() => (clock.t >= T6.recv ? 3 : clock.t >= T6.dup ? 2 : clock.t >= T6.pass ? 1 : 0));
  const info = truckInfo(HERO_ROAD);
  const recv = st >= 3;
  return (
    <Card>
      <div className="flex items-center justify-between"><Label>Road trip</Label><Pill tone={recv ? "ok" : "sys"}>{recv ? "Received" : "On the road"}</Pill></div>
      <p className="num mt-2 text-[21px] font-semibold tracking-[-0.02em]">{info.reg}</p>
      <div className="mt-2">
        <Row k="Tag">{info.tag}</Row>
        <Row k="Position"><Live fn={position(HERO_ROAD)} /></Row>
        <Row k="Distance"><Live fn={() => `${roadKm(clock.t).toFixed(1)} of 6.2 km`} /></Row>
      </div>
      <ol className="mt-2 border-t pt-2 hair">
        <Step done time="09:12">Loaded at the crusher · 28.7 t</Step>
        <Step done={st >= 1} time="09:14">Transit pass issued, tied to tag and weight</Step>
        <Step done={st >= 2} tone="warn" time="09:19">Second pass for the same trip: refused</Step>
        <Step done={recv} time="09:41">Received at Majri siding · 28.7 t</Step>
      </ol>
      <Sample />
    </Card>
  );
}

// ---------- 7. rake ----------
const loadedNow = () => { let n = 0; for (let i = 0; i < WAGONS; i++) if (wagonFill(i, 6, clock.t) > 0.95) n++; return n; };
function RakeCard() {
  const st = useDerived(() => { const n = wagonsWeighed(6, clock.t); return n >= WAGONS ? 2 : n > 0 ? 1 : 0; });
  const bar = useLive<HTMLDivElement>((el) => { el.style.transform = `scaleX(${wagonsWeighed(6, clock.t) / WAGONS})`; });
  const done = st === 2;
  return (
    <Card>
      <div className="flex items-center justify-between"><Label>Rake at Majri siding</Label><Pill tone={done ? "ok" : st ? "sys" : "mute"}>{done ? "Matched" : st ? "Weighing" : "Loading"}</Pill></div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div><p className="fg3 text-[12px]">Wagons loaded</p><p className="num mt-0.5 text-[24px] font-semibold tracking-[-0.02em]"><Live fn={() => String(loadedNow())} /><span className="fg3 text-[14px] font-normal"> / {WAGONS}</span></p></div>
        <div><p className="fg3 text-[12px]">Weighed in motion</p><p className="num mt-0.5 text-[24px] font-semibold tracking-[-0.02em]"><Live fn={() => String(wagonsWeighed(6, clock.t))} /><span className="fg3 text-[14px] font-normal"> / {WAGONS}</span></p></div>
      </div>
      <div className="mt-3 h-[6px] overflow-hidden rounded-full" style={{ background: "var(--hair)" }}><div ref={bar} className="h-full w-full origin-left rounded-full bg-sys transition-transform duration-150 ease-linear" /></div>
      <div className="mt-3 border-t pt-2 hair">
        <Row k="Weighed so far"><Live fn={() => `${en(rakeTonnes(wagonsWeighed(6, clock.t)))} t`} /></Row>
        <Row k="Railway receipt">{en(RAKE_T)} t</Row>
        <Row k="Difference">{done ? "0 t ✓" : "…"}</Row>
      </div>
      <p className="fg3 mt-3 border-t pt-2.5 text-[11px] leading-snug hair">Wagon count, receipt and wagon weights are sample data.</p>
    </Card>
  );
}

// ---------- 8. plants ----------
function PlantCard() {
  const a = useDerived(() => clock.t > 8.5), b = useDerived(() => clock.t > 14.2);
  return (
    <Card>
      <Label>Closing the far end</Label>
      <ol className="mt-2">
        <Step done time="">Railway receipt issued at Majri</Step>
        <Step done={a} live={!a} time="">Rake received at RTPS, Raichur</Step>
        <Step done={b} live={!b} time="">Rake received at BTPS, Ballari</Step>
      </ol>
      <p className="fg2 mt-3 border-t pt-3 text-[12.5px] leading-relaxed hair">Each rake keeps one record from wagon loading to plant receipt. A difference at the plant points to a rake, a date and a wagon list.</p>
    </Card>
  );
}

// ---------- 10. close, with the phase switch ----------
export const PHASES = [
  { n: 1, name: "Crusher to rail and plant", cost: PHASE_COST[1], items: ["Crusher dispatch weighbridge made unmanned: tag readers, evidence cameras, barriers", "One transit pass per trip, tied to the truck's tag and weight", "KPCL's own wired LoRa trackers and body-up sensors on all 75 road trucks, on KPCL's own gateways; the state feed as a second check", "Majri gate: a new 100 t unmanned weighbridge; every truck weighed on arrival", "Stockyard cameras and a monthly drone stock survey", "Automatic belt sampler and sealed sample bags, tested by an independent agency", "At both plants: wagon number readers, wagon cameras and tippler loggers", "Edge boxes, a lean control room and the software: alerts, two-person closing, evidence packs, debit notes"] },
  { n: 2, name: "Pit to crusher", cost: PHASE_COST[2], items: ["Tag, LoRa tracker and body-up sensor on every pit tipper, with pit-side gateways", "Pit loading zones and the haul-road corridor: off-route and long-stop alerts", "Crusher checkpoint: two unmanned weighbridges with digital load cells, hopper tag reader, belt weigher", "Side tracks trenched; remaining exits gated; cameras at village crossings", "Monthly drone survey of each pit", "Moved from Phase 1: second Majri weighbridge, digital load cells, stockyard fence, bays and wind nets, in-motion rail scale, tippler weighing"] },
  { n: 3, name: "Watch the hotspots", cost: PHASE_COST[3], items: ["Buried fibre that senses vehicles and digging: a 2 km pilot, then a ring", "Ground radar with a day and heat camera: two masts budgeted, start with one", "Tethered drone with a heat camera", "More hidden LoRa trackers, on pit tippers too"] },
] as const;
/** One switch for the map and the card: Overview, or a phase. Phases build up: Phase 2 keeps Phase 1 on the map. */
function ClosePanel() {
  const phase = useStore((s) => s.phase);
  // how many phases the automatic walk-through has lit, then whether the gap bar has turned
  const lit = useDerived(() => [1.5, 6, 10.5].filter((a) => clock.t > a).length);
  const traced = useDerived(() => clock.t > 14);
  const p = PHASES.find((x) => x.n === phase);
  return (
    <Card className="!p-5">
      <div className="flex rounded-full p-1" style={{ background: "var(--hair)" }} role="tablist" aria-label="Phase">
        {[0, 1, 2, 3].map((k) => (
          <button key={k} role="tab" aria-selected={phase === k} onClick={() => store.set({ phase: k as 0 | 1 | 2 | 3 })} className={`flex-1 rounded-full px-2 py-1.5 text-[12.5px] font-semibold transition-colors ${phase === k ? "bg-sys text-white" : "fg2"}`}>
            {k === 0 ? "Overview" : `Phase ${k}`}
          </button>
        ))}
      </div>
      {!p ? (
        <motion.div key="o" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }}>
          <div className="mt-4"><Label>An illustrative month, road against rail</Label></div>
          <div className="mt-2.5 flex h-[10px] overflow-hidden rounded-full">
            <div className="bg-sys/80" style={{ width: "94%" }} />
            <div className={`flex-1 transition-colors duration-[1500ms] ${traced ? "bg-sys/35" : "bg-bad"}`} />
          </div>
          <div className="tnum mt-2 flex items-baseline justify-between text-[12.5px]">
            <span className="fg2">282,000 t reached the railway</span>
            <span className={`font-semibold transition-colors duration-[1500ms] ${traced ? "text-sys" : "text-bad"}`}>18,000 t unreconciled (6%)</span>
          </div>
          <p className={`fg2 mt-1.5 text-[12.5px] leading-snug transition-opacity duration-1000 ${traced ? "opacity-100" : "opacity-0"}`}>With every trip recorded, a gap like this comes with truck numbers, places and times.</p>
          <div className="tnum mt-3 rounded-lg px-3 py-2.5 text-[12.5px] leading-snug" style={{ background: "var(--hair)" }}>
            Phase 1 pays for itself, running costs included, over two years if it recovers <span className="font-semibold">290 to 490 t</span> a month at an illustrative ₹4,000/t: under 3% of this sample gap.
          </div>
          <ul className="mt-3 divide-y hair">
            {PHASES.map((x) => (
              <li key={x.n}>
                <button onClick={() => store.set({ phase: x.n })} className={`flex w-full items-baseline justify-between gap-3 py-2.5 text-left transition-opacity duration-500 ${lit >= x.n ? "opacity-100" : "opacity-35"}`}>
                  <span className="text-[13.5px] font-semibold"><span className="mr-2 text-sys">Phase {x.n}</span>{x.name}</span>
                  <span className="tnum shrink-0 text-[13px] font-semibold">{x.cost}</span>
                </button>
              </li>
            ))}
          </ul>
        </motion.div>
      ) : (
        <motion.div key={p.n} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }}>
          <div className="mt-4 flex items-baseline justify-between gap-3">
            <p className="text-[17px] font-semibold tracking-[-0.01em]">{p.name}</p>
            <p className="tnum text-[20px] font-semibold tracking-[-0.02em] text-sys">{p.cost}</p>
          </div>
          <p className="fg3 mt-0.5 text-[12px]">{p.n === 1 ? "On the map now, labelled in blue. The plants' tippler weighing is in Karnataka, off this map." : p.n === 3 ? "Pilot cost, with two radar masts budgeted. Start with one. Added to Phases 1 and 2 on the map." : "Added to Phase 1 on the map."}</p>
          <ul className="mt-3 space-y-2">
            {p.items.map((it) => (
              <li key={it} className="flex gap-2.5 text-[13px] leading-snug"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-sys" />{it}</li>
            ))}
          </ul>
        </motion.div>
      )}
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t pt-3 text-[13px] hair">
        <span className="fg2 tnum">Running {COST_RUNNING}</span>
        <span className="tnum font-semibold">One-time {COST_ONE_TIME} <span className="fg3 font-normal">incl. software</span></span>
      </div>
    </Card>
  );
}

// ---------- build tour: one card per stop ----------
const TONE = { plain: "fg2", sys: "text-sys", ok: "text-ok", warn: "text-warn", bad: "text-bad", quiet: "fg3" } as const;
const TONE_DOT = { plain: "bg-[var(--fg3)]", sys: "bg-sys", ok: "bg-ok", warn: "bg-warn", bad: "bg-bad", quiet: "bg-[var(--fg3)]" } as const;
function BuildCard() {
  const i = useDerived(() => buildNow().i);
  const stop = STOPS[i];
  const act = useDerived(() => { const f = buildNow(); return activeRow(f.stop, f.l); });
  const status = useDerived(() => buildStatus(clock.t).join("|"));
  const [tone, text] = status.split("|") as [keyof typeof TONE, string];
  const n = stop.rows.length;
  // at most three rows on show; the window slides so the row in play stays in view
  const first = Math.max(0, Math.min(n - 3, act - 1));
  const phases = phasesOf(stop);
  return (
    <Card className="!p-4">
      <div className="flex items-center justify-between gap-3">
        <Label>{SEGMENTS[stop.seg]} · stop {i + 1} of {N_STOPS}</Label>
        <span className="flex gap-1.5">{phases.map((ph) => <span key={ph} className="rounded-full bg-sys/12 px-2 py-0.5 text-[10.5px] font-semibold text-sys">Phase {ph}</span>)}</span>
      </div>
      <p className="mt-1.5 text-[18px] font-semibold tracking-[-0.01em]">{stop.place}</p>
      <p className={`mt-1 flex min-h-[34px] items-start gap-2 text-[12.5px] font-medium leading-snug ${TONE[tone]}`}><span className={`mt-[5px] h-[7px] w-[7px] shrink-0 rounded-full ${TONE_DOT[tone]}`} />{text}</p>
      <ul className="mt-2 border-t hair" aria-label="What goes here">
        {stop.rows.slice(first, first + 3).map((r, k) => {
          const d: Device = DEVICES[r.dev], idx = first + k, live = idx === act, later = idx > act;
          return (
            <li key={`${i}-${r.dev}`} className="border-b hair">
              <button onClick={() => { goStop(i, r.at + 0.25); store.set({ playing: false }); }} title="Show this working" className={`relative block w-full py-2 pl-3 text-left transition-opacity duration-500 ${later ? "opacity-45" : ""}`}>
                <span className={`absolute bottom-2 left-0 top-2 w-[3px] rounded-full transition-colors duration-300 ${live ? "bg-sys" : "bg-transparent"}`} />
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-[13.5px] font-semibold leading-tight">{d.name}</span>
                  {phases.length > 1 && <span className="fg3 shrink-0 text-[10.5px] font-semibold">Phase {d.phase}</span>}
                </span>
                <span className="fg2 mt-0.5 block text-[12px] leading-snug">{d.what}</span>
                <span className="tnum mt-1 block text-[11.5px] leading-snug"><span className="font-semibold">{d.qty}</span> · {d.cost}{d.note && <span className="fg3"> · {d.note}</span>}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {n > 3 && <p className="fg3 mt-1.5 text-[10.5px]">Items {first + 1} to {first + 3} of {n} at this stop</p>}
      <div className="mt-2.5 flex items-center gap-2">
        <button onClick={prev} aria-label="Previous stop" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[15px] leading-none" style={{ background: "var(--hair)" }}>‹</button>
        <div className="flex flex-1 items-center justify-between" role="tablist" aria-label="Stops">
          {STOPS.map((x, k) => (
            <button key={x.slug} role="tab" aria-selected={k === i} aria-label={`Stop ${k + 1}: ${x.place}`} title={`${k + 1} · ${x.place}`} onClick={() => goStop(k)} className="flex h-5 flex-1 items-center justify-center">
              <span className={`block rounded-full transition-all duration-300 ${k === i ? "h-[8px] w-[8px] bg-sys" : k < i ? "h-[5px] w-[5px] bg-sys/60" : "h-[5px] w-[5px]"}`} style={k > i ? { background: "var(--fg3)", opacity: 0.5 } : undefined} />
            </button>
          ))}
        </div>
        <button onClick={next} aria-label="Next stop" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[15px] leading-none" style={{ background: "var(--hair)" }}>›</button>
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-3 border-t pt-2.5 hair">
        <p className="fg3 text-[10.5px] leading-snug">Planning costs, without GST. Readings are sample data.</p>
        <button onClick={() => go(CLOSE, 0, "build")} className="shrink-0 rounded-full bg-sys/12 px-2.5 py-1 text-[11.5px] font-semibold text-sys">Phase costs →</button>
      </div>
    </Card>
  );
}

// ---------- any clicked truck ----------
function SelectedCard({ id }: { id: number }) {
  const info = truckInfo(id);
  const road = id >= 30 || id === HERO_ROAD;
  const leg = () => { const p = truckPose(id); return id === THIEF_ID ? "Haul route, loaded" : road ? (p.load > 0.5 ? "Crusher to Majri siding, loaded" : "Returning to crusher, empty") : p.load > 0.5 ? "Pit to crusher, loaded" : "Returning to pit, empty"; };
  return (
    <Card>
      <div className="flex items-center justify-between">
        <Label>Truck</Label>
        <button onClick={() => store.set({ sel: null })} aria-label="Close" className="fg3 -mr-1 rounded px-1.5 text-[16px] leading-none">×</button>
      </div>
      <p className="num mt-2 text-[21px] font-semibold tracking-[-0.02em]">{info.reg}</p>
      <div className="mt-2">
        <Row k="Tag">{info.tag}</Row>
        <Row k="Position"><Live fn={position(id)} /></Row>
        <Row k="Leg"><Live fn={leg} /></Row>
        <Row k="Body"><Live fn={() => (truckPose(id).tip > 0.1 ? "Raised" : "Down")} /></Row>
        <Row k="Load"><Live fn={() => (truckPose(id).load > 0.5 ? (road ? "28.7 t" : "18.7 t") : "Empty")} /></Row>
      </div>
      <Sample />
    </Card>
  );
}

export default function RightPanel() {
  const ch = useStore((s) => s.chapter);
  const sel = useStore((s) => s.sel);
  const key = sel != null ? `sel${sel}` : ch >= 1 && ch <= 3 ? "trip" : `c${ch}`;
  return (
    <div className={`pointer-events-none absolute right-10 top-7 ${ch === CLOSE && sel == null ? "w-[430px]" : ch === BUILD && sel == null ? "w-[372px]" : "w-[344px]"}`}>
      <AnimatePresence mode="wait">
        <motion.div key={key} exit={{ opacity: 0, transition: { duration: 0.25 } }}>
          {sel != null ? <SelectedCard id={sel} />
            : ch === 0 ? <GapPanel />
            : ch <= 3 ? <TripCard />
            : ch === NIGHT ? <NightPanel />
            : ch === 5 ? <RoadCard />
            : ch === 6 ? <RakeCard />
            : ch === INDIA ? <PlantCard />
            : ch === BUILD ? <BuildCard />
            : <ClosePanel />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
