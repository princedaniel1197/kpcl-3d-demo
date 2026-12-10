"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import Experience from "../scene/Experience";
import { CHAPTERS, SHALE_BODY, T_SHALE } from "../lib/chapters";
import { quality, frameStats, useQuality } from "../lib/quality";
import { SCENARIOS } from "../lib/scenarios";
import { BUILD, CLOSE, N, NIGHT, OFFROUTE, VIEWS, capture, clock, cycleView, dur, go, goStop, next, onMap, prev, replay, setMode, setScenario, setTour, store, togglePlay, useDerived, useLive, useStore, type Mode, type View } from "../lib/story";
import { softwareScene } from "../lib/control";
import Software from "./software/Software";
import Phone from "./software/Phone";
import { BUILD_TOTAL, N_STOPS, SEGMENTS, STOPS, buildNight, buildNow, stopOf } from "../lib/buildTour";
import { PIT } from "../lib/geo";
import { CREDIT } from "../lib/terrainData";
import { startPerf } from "../lib/perf";
import Labels from "./Labels";
import RightPanel from "./Panels";

const ease = [0.22, 1, 0.36, 1] as const;

function useKeys() {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const s = store.get();
      // Enter on a focused button presses that button and nothing else. Space always pauses or resumes.
      if (e.key === "Enter" && e.target instanceof HTMLElement && e.target.closest("button") != null) return;
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === "Enter") next();
      else if (e.key === "ArrowLeft" || e.key === "PageUp") prev();
      else if (e.key === " ") togglePlay();
      else if (e.key === "r" || e.key === "R") replay();
      else if (e.key === "b" || e.key === "B") setTour(s.tour === "build" ? "coal" : "build");
      else if ((e.key === "t" || e.key === "T") && s.chapter === NIGHT) setMode(s.mode === "today" ? "system" : "today");
      else if (e.key === "f" || e.key === "F") { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen(); }
      else if ((e.key === "s" || e.key === "S") && s.chapter === NIGHT) setScenario((s.scenario + 1) % SCENARIOS.length);
      else if ((e.key === "p" || e.key === "P") && s.chapter === CLOSE) store.set({ phase: ((s.phase + 1) % 4) as 0 | 1 | 2 | 3 });
      else if (e.key === "q" || e.key === "Q") quality.setBase(quality.get().base === "high" ? "presentation" : "high");
      else if (e.key === "v" || e.key === "V") cycleView();
      else if (e.key === "n" || e.key === "N" || e.key === "Escape") store.set({ phoneOff: true });
      else if (/^[1-9]$/.test(e.key)) go(Number(e.key) - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
}

/** ?c=5&t=12&m=system&paused=1 : open on a given moment (rehearsal and screenshots). */
function useUrlState() {
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const c = q.get("c"), t = q.get("t"), m = q.get("m") as Mode | null, tour = q.get("tour"), stop = q.get("stop");
    const sec = Math.max(0, Number(t) || 0);
    // ?c=10 is the build tour: &stop=<slug> picks a stop and &t counts from its start; without a stop, &t counts through the whole tour.
    // No chapter at all opens the build tour from the Mine; ?tour=coal opens the coal story. ?c=1..9 are the coal story's chapters, as before.
    if (c && Number(c) - 1 === BUILD) { if (stop) goStop(stopOf(stop), sec); else go(BUILD, Math.min(sec, BUILD_TOTAL - 0.05)); }
    else if (c) { go(Number(c) - 1, 0, tour === "build" ? "build" : "coal"); if (t) clock.t = Number(t); }
    else { go(0, 0, tour === "coal" ? "coal" : "build"); if (t) clock.t = Number(t); }
    if (m === "system" || m === "today") store.set({ mode: m });
    if (q.get("paused")) store.set({ playing: false });
    if (q.get("phase")) store.set({ phase: Number(q.get("phase")) as 0 | 1 | 2 | 3 });
    if (q.get("perf")) startPerf();
    if (q.get("q") === "high") quality.setBase("high");
    if (q.get("s")) store.set({ scenario: Math.max(0, Math.min(SCENARIOS.length - 1, Number(q.get("s")) - 1)), hold: true });
    // ?scenario=offroute opens the theft chapter on the off-route catch (with the system on, unless &m=today)
    if (q.get("scenario") === "offroute") { if (store.get().chapter !== NIGHT) go(NIGHT); setScenario(OFFROUTE, m === "today" ? "today" : "system"); if (t) clock.t = Number(t); if (q.get("paused")) store.set({ playing: false }); }
    const v = q.get("view") as View | null;
    if (v && VIEWS.includes(v)) { urlView.v = v; store.set({ view: v }); }
    (window as unknown as Record<string, unknown>).__demo = { go, goStop, setTour, setMode, setScenario, store, clock, quality, routeM: Math.round(PIT.total), stops: STOPS.map((x) => x.slug) };
    if (process.env.NODE_ENV !== "production") {
      const w = window as unknown as { __errs?: string[] };
      w.__errs = [];
      const orig = console.error;
      console.error = (...a: unknown[]) => { w.__errs!.push(a.map(String).join(" ").slice(0, 300)); orig(...a); };
    }
  }, []);
}

/** A view chosen in the address wins over the automatic switch when the page opens. */
const urlView: { v: View | null } = { v: null };
/** Software scenes open in split view, and close back to the 3D model when they end. */
function useAutoView() {
  const sw = useDerived(() => softwareScene());
  useEffect(() => {
    if (urlView.v) { urlView.v = null; return; }
    const s = store.get();
    if (sw) store.set({ view: "split", tab: s.chapter === BUILD ? "map" : "live" });
    else if (s.view !== "3d") store.set({ view: "3d" });
  }, [sw]);
}

function Caption() {
  const ch = useStore((s) => s.chapter);
  const mode = useStore((s) => s.mode);
  const build = ch === BUILD;
  const stopI = useDerived(() => (store.get().chapter === BUILD ? buildNow().i : 0));
  const c = build ? { kicker: "", title: STOPS[stopI].title, body: STOPS[stopI].line } : CHAPTERS[ch];
  const shale = useDerived(() => store.get().chapter === 3 && clock.t > T_SHALE);
  const scen = useStore((s) => s.scenario);
  const sc = SCENARIOS[scen];
  const body = ch === NIGHT ? sc[mode] : shale ? SHALE_BODY : c.body;
  const title = ch === NIGHT ? sc.title : c.title;
  return (
    <div className="pointer-events-none absolute bottom-0 left-0 h-[62%] w-[min(900px,70%)]">
      <div data-avoid="30" className="caption-plate absolute bottom-[112px] left-10 w-[min(520px,42vw)]">
        <AnimatePresence mode="wait">
          <motion.div key={ch === NIGHT ? `n${scen}` : build ? `b${stopI}` : ch} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.55, ease }}>
            <p className="kicker text-sys">{build ? `How we build it · ${stopI + 1} of ${N_STOPS}` : `${String(ch + 1).padStart(2, "0")} · ${c.kicker}`}</p>
            <h1 className="mt-3 font-serif text-[clamp(34px,3.5vw,50px)] leading-[1.04] tracking-[-0.01em] text-balance">{title}</h1>
            <AnimatePresence mode="wait">
              {body && (
                <motion.p key={ch === NIGHT ? mode + scen : shale ? "shale" : "b"} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }} className="fg2 mt-4 text-[16.5px] leading-[1.55] text-pretty">
                  {ch === NIGHT && <span className={`mr-2 inline-block rounded px-1.5 py-0.5 align-[1px] text-[11px] font-semibold uppercase tracking-wider ${mode === "system" ? "bg-sys text-white" : ""}`} style={mode === "system" ? undefined : { background: "var(--hair)", color: "var(--fg)" }}>{mode === "system" ? "With the system" : "Today"}</span>}
                  {body}
                </motion.p>
              )}
            </AnimatePresence>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function Icon({ d }: { d: string }) {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden><path d={d} /></svg>;
}

/** The build tour's bar: the chain again (Pit · Haul · Crusher · Road · Majri · Rake · Plants), with a dot for every stop. */
function BuildChain() {
  const ch = useStore((s) => s.chapter);
  const stopI = useDerived(() => (store.get().chapter === BUILD ? buildNow().i : -1));
  // nodes: Mine, the 14 stops, Costs
  const cur = ch === BUILD ? stopI + 1 : ch === CLOSE ? N_STOPS + 1 : 0;
  const fill = useLive<HTMLDivElement>((el) => { const b = store.get().chapter === BUILD ? buildNow() : null; el.style.transform = `scaleX(${b ? b.l / b.stop.dur : Math.min(1, clock.t / dur())})`; });
  const nodes = [{ label: "Mine", title: "The mine", big: true, go: () => go(0, 0, "build") }, ...STOPS.map((s, i) => ({ label: i === 0 || STOPS[i - 1].seg !== s.seg ? SEGMENTS[s.seg] : "", title: s.place, big: i === 0 || STOPS[i - 1].seg !== s.seg, go: () => goStop(i) })), { label: "Costs", title: "Phases and costs", big: true, go: () => go(CLOSE, 0, "build") }];
  return (
    <ol className="relative flex flex-1 items-start" aria-label="Build tour stops">
      {nodes.map((n, k) => {
        const done = k < cur, on = k === cur;
        return (
          <li key={k} className={`relative ${k === nodes.length - 1 ? "w-[44px] shrink-0" : "flex-1"}`}>
            {k < nodes.length - 1 && (
              <div className="absolute left-[7px] right-[-7px] top-[6px] h-[2px] rounded" style={{ background: "var(--hair)" }}>
                {on ? <div ref={fill} className="h-full w-full origin-left rounded bg-sys transition-transform duration-150 ease-linear" style={{ transform: "scaleX(0)" }} /> : <div className="h-full rounded bg-sys" style={{ width: done ? "100%" : "0%" }} />}
              </div>
            )}
            <button onClick={n.go} title={n.title} aria-label={n.label ? `${n.label}: ${n.title}` : n.title} className="group relative flex h-[40px] flex-col items-start gap-2 text-left" aria-current={on ? "step" : undefined}>
              <span className={`relative block rounded-full border-2 transition-colors duration-300 ${n.big ? "h-[14px] w-[14px]" : "ml-[3px] mt-[3px] h-[8px] w-[8px]"} ${done || on ? "border-sys bg-sys" : "bg-[var(--card)]"}`} style={done || on ? undefined : { borderColor: "var(--fg3)" }}>
                {on && <span className="absolute -inset-[5px] rounded-full border border-sys/50" />}
              </span>
              {n.label && <span className={`whitespace-nowrap text-[12px] font-medium transition-colors ${on || (!n.big && false) ? "" : "fg3 group-hover:text-sys"} ${cur > 0 && cur <= N_STOPS && STOPS[cur - 1] && k > 0 && k <= N_STOPS && STOPS[k - 1].seg === STOPS[cur - 1].seg ? "!text-[var(--fg)]" : ""}`}>{n.label}</span>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** The chapter bar is the custody chain: where the tonne is right now. */
function ChainBar() {
  const ch = useStore((s) => s.chapter);
  const tour = useStore((s) => s.tour);
  const playing = useStore((s) => s.playing);
  // the running segment fills by a transform written straight to the DOM: no render per tick
  const fill = useLive<HTMLDivElement>((el) => { el.style.transform = `scaleX(${Math.min(1, clock.t / dur())})`; });
  return (
    <div className="pointer-events-auto absolute inset-x-0 bottom-0 flex items-center gap-5 px-10 pb-6 pt-3">
      {!capture.on && <>
      <button onClick={togglePlay} aria-label={playing ? "Pause" : "Play"} className="card flex h-10 w-10 shrink-0 items-center justify-center !rounded-full">
        <Icon d={playing ? "M4 3h3v10H4zM9 3h3v10H9z" : "M5 3l8 5-8 5z"} />
      </button>
      <QualityMenu />
      </>}
      {tour === "build" ? <BuildChain /> : <ol className="relative flex flex-1 items-start">
        {CHAPTERS.map((k, i) => {
          const done = i < ch, cur = i === ch;
          return (
            <li key={k.key} className="relative flex-1">
              {i < N - 1 && (
                <div className="absolute left-[7px] right-[-7px] top-[6px] h-[2px] rounded" style={{ background: "var(--hair)" }}>
                  {cur ? <div ref={fill} className="h-full w-full origin-left rounded bg-sys transition-transform duration-150 ease-linear" style={{ transform: "scaleX(0)" }} /> : <div className="h-full rounded bg-sys" style={{ width: done ? "100%" : "0%" }} />}
                </div>
              )}
              <button onClick={() => go(i)} className="group relative flex flex-col items-start gap-2 text-left" aria-current={cur ? "step" : undefined}>
                <span className={`relative block h-[14px] w-[14px] rounded-full border-2 transition-colors duration-300 ${done || cur ? "border-sys bg-sys" : "bg-[var(--card)]"}`} style={done || cur ? undefined : { borderColor: "var(--fg3)" }}>
                  {cur && <span className="absolute -inset-[5px] rounded-full border border-sys/50" />}
                </span>
                <span className={`text-[12px] font-medium transition-colors ${cur ? "" : "fg3 group-hover:text-sys"}`}>{k.key}</span>
              </button>
            </li>
          );
        })}
      </ol>}
      <div className={`flex shrink-0 gap-2 ${capture.on ? "hidden" : ""}`}>
        <button onClick={prev} aria-label="Back" className="card flex h-10 w-10 items-center justify-center !rounded-full"><Icon d="M10 3L5 8l5 5 1.2-1.2L7.4 8l3.8-3.8z" /></button>
        <button onClick={next} disabled={ch === CLOSE} className="flex h-10 items-center gap-2 rounded-full bg-sys px-5 text-[13px] font-semibold text-white shadow-lg shadow-blue-600/30 disabled:opacity-40">
          Next <Icon d="M6 3l5 5-5 5-1.2-1.2L8.6 8 4.8 4.2z" />
        </button>
      </div>
    </div>
  );
}

/** Presentation (steady on any machine) or High. Also the Q key and ?q=high. */
function QualityMenu() {
  const q = useQuality();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative shrink-0">
      <button onClick={() => setOpen((o) => !o)} aria-label="Picture quality" aria-expanded={open} className="card flex h-10 w-10 items-center justify-center !rounded-full">
        <Icon d="M2 4h7v1.5H2zM11 4h3v1.5h-3zM9 2.8h1.6v4H9zM2 10.5h3V12H2zM7 10.5h7V12H7zM5 9.2h1.6v4H5z" />
      </button>
      {open && (
        <div className="card absolute bottom-12 left-0 w-[236px] p-2 text-[12.5px]" role="menu">
          {(["presentation", "high"] as const).map((b) => (
            <button key={b} role="menuitemradio" aria-checked={q.base === b} onClick={() => { quality.setBase(b); setOpen(false); }} className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left ${q.base === b ? "bg-sys/10" : ""}`}>
              <span className={`mt-[5px] h-2 w-2 shrink-0 rounded-full ${q.base === b ? "bg-sys" : "border hair"}`} />
              <span><span className="block font-semibold">{b === "presentation" ? "Presentation" : "High quality"}</span><span className="fg3 block text-[11.5px] leading-snug">{b === "presentation" ? "Steady on any laptop or projector" : "Live shadows from everything, glow on lights"}</span></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** ?perf=1 only: current quality level and live frame figures. */
function PerfOverlay() {
  const q = useQuality();
  const ref = useLive<HTMLSpanElement>((el) => { el.textContent = `${frameStats.fps.toFixed(0)} fps · ${(frameStats.late * 100).toFixed(1)}% late · display ${frameStats.refresh ? Math.round(1000 / frameStats.refresh) : "?"} Hz, drawing every ${frameStats.every === 1 ? "refresh" : "2nd refresh"}`; });
  return (
    <p className="card num pointer-events-none absolute bottom-[78px] left-1/2 -translate-x-1/2 whitespace-nowrap px-3 py-1.5 text-[11px]" id="perf-overlay">
      <span className="font-semibold">{q.label}</span> · render scale ≤{q.set.dprCap} · shadows {q.set.shadows} · <span ref={ref} />
    </p>
  );
}

/** Split · 3D · Software (also the V key). */
export function ViewSwitch() {
  const view = useStore((s) => s.view);
  return (
    <div className="card pointer-events-auto inline-flex !rounded-full p-1" role="tablist" aria-label="View">
      {VIEWS.map((v) => (
        <button key={v} role="tab" aria-selected={view === v} title={`${v === "split" ? "3D and software side by side" : v === "3d" ? "3D model only" : "Software only"} (V)`} onClick={() => store.set({ view: v })} className={`rounded-full px-3 py-1 text-[12px] font-semibold transition-colors ${view === v ? "bg-sys text-white" : "fg2"}`}>
          {v === "split" ? "Split" : v === "3d" ? "3D" : "Software"}
        </button>
      ))}
    </div>
  );
}

function TopBar() {
  const playing = useStore((s) => s.playing);
  const tour = useStore((s) => s.tour);
  const view = useStore((s) => s.view);
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between px-10 pt-7">
      <div>
        <div data-avoid className="plate -ml-3 -mt-2 w-fit px-3 py-2">
          <p className="text-[15px] font-semibold tracking-[-0.01em]">Baranj coal <span className="fg2 font-normal">· pit to plant</span></p>
          <p className="fg2 mt-0.5 text-[12px]">Prepared for KPCL</p>
        </div>
        {/* the two talks: follow one load of coal, or walk the hardware (also the B key) */}
        {!capture.on && (
          <div className="-ml-1 mt-2.5 flex flex-wrap items-center gap-2">
          <div className="card pointer-events-auto inline-flex !rounded-full p-1" role="tablist" aria-label="Which walk-through">
            {(["coal", "build"] as const).map((t) => (
              <button key={t} role="tab" aria-selected={tour === t} onClick={() => setTour(t)} className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors ${tour === t ? "bg-sys text-white" : "fg2"}`}>
                {t === "coal" ? "Follow the coal" : "How we build it"}
              </button>
            ))}
          </div>
          <ViewSwitch />
          </div>
        )}
      </div>
      <AnimatePresence>
        {!playing && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className={`card absolute top-7 -translate-x-1/2 whitespace-nowrap px-3 py-1.5 text-[12px] ${view === "3d" ? "left-[37%]" : "left-[50%]"}`}>
            Paused. Drag to look around, scroll to zoom, Space to resume.
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Covers the one hard change of scene (mine to map and back). */
function Veil() {
  const map = useDerived(() => onMap());
  const stage = map ? "map" : "mine";
  return (
    <AnimatePresence initial={false}>
      <motion.div key={stage} initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 1.1, ease: "easeOut" }} className="pointer-events-none absolute inset-0" style={{ background: "#e6ebee" }} />
    </AnimatePresence>
  );
}

export default function Demo() {
  useKeys();
  useUrlState();
  useAutoView();
  const ch = useStore((s) => s.chapter);
  const scen = useStore((s) => s.scenario);
  const q = useQuality();
  const [perf] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("perf"));
  const [lost, setLost] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const on = () => setReady(true);
    window.addEventListener("demo:ready", on);
    return () => window.removeEventListener("demo:ready", on);
  }, []);
  const [ui, setUi] = useState(1);
  useEffect(() => {
    const fit = () => {
      const k = Math.max(0.85, Math.min(1.7, Math.min(window.innerWidth / 1440, window.innerHeight / 900)));
      setUi(k);
      document.documentElement.style.setProperty("--ui", String(k));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  useEffect(() => {
    const a = () => setLost(true), b = () => setLost(false);
    window.addEventListener("demo:gl-lost", a); window.addEventListener("demo:gl-back", b);
    return () => { window.removeEventListener("demo:gl-lost", a); window.removeEventListener("demo:gl-back", b); };
  }, []);
  const map = useDerived(() => onMap());
  const dark = useDerived(() => store.get().chapter === BUILD && buildNight());
  useEffect(() => {
    document.documentElement.dataset.sky = (ch === NIGHT && SCENARIOS[scen].night) || dark ? "night" : map ? "map" : "day";
  }, [ch, scen, map, dark]);
  const view = useStore((s) => s.view);
  // small screens stack the two parts: the 3D model above, the software below
  const [W, setW] = useState(1440);
  useEffect(() => { const f = () => setW(window.innerWidth); f(); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  const narrow = W < 900;
  const split = view === "split", sw = view === "software";
  // in split view each column scales its own controls to its width, so nothing spills over the other column
  const side = split && !narrow;
  const z3 = side ? Math.max(0.6, Math.min(ui, (0.62 * W) / 960)) : ui;
  const zs = side ? Math.max(0.6, Math.min(ui, (0.38 * W) / 560)) : ui;
  const stage: React.CSSProperties = split ? (narrow ? { left: 0, top: 0, width: "100%", height: "55%" } : { left: 0, top: 0, width: "62%", height: "100%" }) : { inset: 0 };
  const wide = split && !narrow ? 62 : 100, tall = split && narrow ? 55 : 100;
  return (
    <main className="relative h-screen w-screen select-none overflow-hidden">
      <div className="sky" />
      <div className="absolute isolate" style={stage}>
        <Experience />
        <Labels />
        {!q.set.post && <div className="vignette pointer-events-none absolute inset-0" />}
      </div>
      {/* everything below scales with the window, so it stays legible on a projector */}
      <div className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ zoom: z3, width: `${wide / z3}vw`, height: `${tall / z3}vh` }}>
      <Veil />
      <div className="scrim-bottom pointer-events-none absolute inset-x-0 bottom-0 h-[150px]" />
      <Caption />
      <TopBar />
      {!side && <RightPanel />}
      <p data-avoid className="plate fg2 pointer-events-none absolute bottom-[80px] right-8 max-w-[396px] px-2.5 py-1.5 text-right text-[11px] leading-snug">
        {map ? (ch === BUILD ? "Stylised map, indicative rail route. The tippler is drawn at wagon scale beside the plant marker. Wagon number and weights are sample data." : "Stylised map, indicative rail route.") : <>Indicative layout. Terrain, mapped roads and rail use source data. Equipment layouts and sample loads are illustrative.<span className="mt-0.5 block text-[9.5px] opacity-70">{CREDIT}</span></>}
      </p>
      <ChainBar />
      {perf && <PerfOverlay />}
      {!narrow && !side && <Phone sheet={false} />}
      </div>
      {(split || sw) && (
        <div className="absolute origin-top-left" style={side ? { zoom: zs, left: `${62 / zs}vw`, top: 0, width: `${38 / zs}vw`, height: `${100 / zs}vh` } : split ? { zoom: ui * 0.9, left: 0, top: `${55 / (ui * 0.9)}vh`, width: `${100 / (ui * 0.9)}vw`, height: `${45 / (ui * 0.9)}vh` } : { zoom: ui, left: 0, top: 0, width: `${100 / ui}vw`, height: `${100 / ui}vh` }}>
          <Software full={sw} />
          {side && <div className="pointer-events-none absolute inset-0"><Phone sheet={false} /></div>}
        </div>
      )}
      {narrow && <div className="pointer-events-none absolute inset-0"><Phone sheet /></div>}
      <div className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ zoom: ui, width: `${100 / ui}vw`, height: `${100 / ui}vh` }}>
      <AnimatePresence>
        {!ready && (
          <motion.div exit={{ opacity: 0 }} transition={{ duration: 0.7 }} className="absolute inset-0 flex items-center justify-center" style={{ background: "#e6ebee" }}>
            <p className="fg3 text-sm">Loading the Baranj model…</p>
          </motion.div>
        )}
      </AnimatePresence>
      {lost && (
        <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/40">
          <div className="card px-6 py-5 text-center">
            <p className="text-[15px] font-semibold">The 3D view was interrupted</p>
            <p className="fg2 mt-1 text-[13px]">This can happen when a display is connected or the laptop wakes.</p>
            <button onClick={() => window.location.reload()} className="mt-4 rounded-full bg-sys px-5 py-2 text-[13px] font-semibold text-white">Reload</button>
          </div>
        </div>
      )}
      </div>
    </main>
  );
}
