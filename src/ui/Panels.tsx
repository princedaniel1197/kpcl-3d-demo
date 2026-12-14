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
import { DEVICES, N_STOPS, SEGMENTS, STOPS, activeRow, buildNow, buildStatus, type Device } from "../lib/buildTour";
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
        <p className="fg2 mt-2 text-[13px]">Tonnes that left by road with nothing to say where they went.</p>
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
        <Row k="Tracker">GPS · AIS-140 · 4G</Row>
        <Row k="Position"><Live fn={position(HERO)} /></Row>
        <Row k="Since loading"><Live fn={() => `${(heroDist(store.get().chapter, clock.t) / 1000).toFixed(1)} km · ${truckPose(HERO).moving ? "moving" : "stopped"}`} /></Row>
      </div>
      <ol className="mt-2 border-t pt-2 hair">
        <Step done time="06:41">Load sensor: loaded at the face</Step>
        <Step done time="06:42">Left the loading zone, trip opened</Step>
        <Step done={st >= 2} live={st === 1.5} time="06:57">Stayed inside the pit geofence</Step>
        <Step done={st >= 3} time="06:58">Entered the crusher geofence</Step>
        <Step done={st >= 5} time="07:01">Body raised at the hopper</Step>
        <Step done={st >= 6} time="07:02">Load sensor: empty</Step>
      </ol>
      <AnimatePresence>
        {closed && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} transition={{ duration: 0.5, ease }} className="overflow-hidden">
            <div className="mt-2 flex items-center justify-between rounded-lg bg-ok/10 px-3 py-2.5 text-[13px] font-medium text-ok">
              <span>Trip closed at the crusher</span><span className="num">1 trip ✓</span>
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
        {SCENARIOS.map((x, i) => x.hidden ? null : (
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
        <Row k="RFID tag">{info.tag}</Row>
        <Row k="Position"><Live fn={position(HERO_ROAD)} /></Row>
        <Row k="Distance"><Live fn={() => `${roadKm(clock.t).toFixed(1)} of 6.2 km`} /></Row>
      </div>
      <ol className="mt-2 border-t pt-2 hair">
        <Step done time="08:58">Crusher entry weighbridge · empty 12.5 t</Step>
        <Step done time="09:12">Crusher exit weighbridge · full 41.2 t</Step>
        <Step done={st >= 1} time="09:14">On the road · tracker reporting, body down</Step>
        <Step done={recv} time="09:41">Majri entry weighbridge · full 41.2 t · 0.0 t short</Step>
      </ol>
      <Sample />
    </Card>
  );
}

// ---------- 7. Majri stockyard balance ----------
const IN_T = 4120; // illustrative: coal weighed in at Majri today
function RakeCard() {
  const done = useDerived(() => wagonsWeighed(6, clock.t) >= WAGONS);
  return (
    <Card>
      <div className="flex items-center justify-between"><Label>Majri stockyard · today</Label><Pill tone={done ? "ok" : "sys"}>{done ? "Balanced" : "Rake loading"}</Pill></div>
      <div className="mt-3 border-t pt-2 hair">
        <Row k="Weighed in at Majri">{en(IN_T)} t · 144 trips</Row>
        <Row k="Railway receipts out">{en(RAKE_T)} t · 1 rake</Row>
        <Row k="Stock change">{done ? `+${en(IN_T - RAKE_T)} t` : "…"}</Row>
      </div>
      <p className="fg2 mt-3 border-t pt-3 text-[12.5px] leading-relaxed hair">Coal weighed in at Majri minus railway receipts out gives the stockyard balance every day. A stock that does not add up shows the day and the trips to look at.</p>
      <p className="fg3 mt-3 border-t pt-2.5 text-[11px] leading-snug hair">Illustrative figures, not KPCL data.</p>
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
      <p className="fg2 mt-3 border-t pt-3 text-[12.5px] leading-relaxed hair">Each rake leaves Majri with a railway receipt. That receipt is the "out" side of the stockyard balance.</p>
    </Card>
  );
}

// ---------- 10. close: the one complete solution ----------
const NEW4: [string, string][] = [["GPS tracker", "AIS-140, 4G, KPCL-owned · stores points with no signal"], ["Load sensor", "On the axle and suspension · shows when a truck is loaded"], ["Body-up sensor", "At the body hinge · shows when it unloads"], ["RFID tag", "Links every weight to its truck"]];
const OLD2: [string, string][] = [["Geofences", "Set up in our software"], ["Weighbridges", "4 new automatic: crusher empty in and full out, Majri full in and empty out"]];
function ClosePanel() {
  const lit = useDerived(() => (clock.t > 6 ? 2 : clock.t > 1.5 ? 1 : 0));
  return (
    <>
      <Card className="!p-5">
        <div className="flex items-baseline justify-between gap-3"><Label>One complete solution · four plus two</Label><span className="tnum text-[12.5px] font-semibold text-sys">6 months</span></div>
        <p className="fg3 mt-2 text-[11px] font-semibold uppercase tracking-[0.06em]">Four new devices</p>
        <ul className="mt-1 divide-y hair">
          {NEW4.map(([k, v]) => <li key={k} className="py-1.5 text-[13px] leading-snug"><span className="font-semibold">{k}</span> <span className="fg2">· {v}</span></li>)}
        </ul>
        <p className="fg3 mt-2.5 text-[11px] font-semibold uppercase tracking-[0.06em]">Two existing, integrated</p>
        <ul className="mt-1 divide-y hair">
          {OLD2.map(([k, v]) => <li key={k} className="py-1.5 text-[13px] leading-snug"><span className="font-semibold">{k}</span> <span className="fg2">· {v}</span></li>)}
        </ul>
        <div className={`mt-3 grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg px-3 py-2.5 text-[12.5px] transition-opacity duration-700 ${lit ? "opacity-100" : "opacity-40"}`} style={{ background: "var(--hair)" }}>
          <p className="col-span-2 fg3 text-[11px]">An illustrative month, with every trip tracked</p>
          <span className="fg2">Trucks</span><span className="tnum text-right font-semibold">115</span>
          <span className="fg2">Trips</span><span className="tnum text-right font-semibold">42,600</span>
          <span className="fg2">Tonnes weighed at Majri</span><span className="tnum text-right font-semibold">282,000 t</span>
          <span className="fg2">Alerts raised</span><span className="tnum text-right font-semibold">37</span>
        </div>
        <p className="fg2 mt-3 text-[12.5px] leading-snug">It tracks every trip, alerts the control room, and gives visibility from the pit to the railway. Illustrative numbers.</p>
      </Card>
      <div className="mt-3"><PremiumCard /></div>
    </>
  );
}
/** The one place fibre and drones appear: optional extras, outside the base scope. */
function PremiumCard() {
  return (
    <Card className="!p-4">
      <div className="flex items-center justify-between gap-3"><Label>Premium options</Label><Pill tone="mute">Not in base scope</Pill></div>
      <ul className="mt-2 space-y-1.5 text-[12.5px] leading-snug">
        <li><span className="font-semibold">Buried fibre</span> <span className="fg2">· senses vehicles and digging along the lease edge</span></li>
        <li><span className="font-semibold">Drones</span> <span className="fg2">· a tethered drone for night watch, a survey drone for monthly volumes</span></li>
      </ul>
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
  return (
    <Card className="!p-4">
      <div className="flex items-center justify-between gap-3">
        <Label>{SEGMENTS[stop.seg]} · stop {i + 1} of {N_STOPS}</Label>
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
                  <span className={`shrink-0 text-[10.5px] font-semibold ${d.kind === "new" ? "text-sys" : "fg3"}`}>{d.kind === "new" ? "New" : d.kind === "existing" ? "Integrated" : "Software"}</span>
                </span>
                <span className="fg2 mt-0.5 block text-[12px] leading-snug">{d.what}</span>
                <span className="tnum mt-1 block text-[11.5px] leading-snug"><span className="font-semibold">{d.qty}</span>{d.where && <span className="fg3"> · {d.where}</span>}</span>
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
        <p className="fg3 text-[10.5px] leading-snug">Readings are illustrative.</p>
        <button onClick={() => go(CLOSE, 0, "build")} className="shrink-0 rounded-full bg-sys/12 px-2.5 py-1 text-[11.5px] font-semibold text-sys">The full solution →</button>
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
        {road && <Row k="RFID tag">{info.tag}</Row>}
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
