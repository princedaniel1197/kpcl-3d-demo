"use client";
/**
 * The response officer's phone. It slides in at the first critical alert (lock screen), opens the app two seconds
 * later, and leaves eight seconds after the acknowledgement. N or Esc puts it away. A short beep plays once the
 * page has had a click (browsers block sound before that). On small screens it is a bottom sheet.
 */
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef } from "react";
import { acknowledge, phoneState, witnessName } from "../../lib/control";
import { store } from "../../lib/story";
import { EASE } from "../theme";
import { RunMap, Synthetic, timeOf, useFeed } from "./common";

let audio: AudioContext | null = null;
if (typeof window !== "undefined") window.addEventListener("pointerdown", () => { try { audio ??= new AudioContext(); } catch { /* no audio */ } }, { once: true });
function beep() {
  if (!audio) return;
  const t = audio.currentTime;
  for (const [k, f] of [[0, 880], [0.16, 1175]] as const) {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = f; o.type = "sine";
    g.gain.setValueAtTime(0, t + k); g.gain.linearRampToValueAtTime(0.12, t + k + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + k + 0.14);
    o.connect(g).connect(audio.destination); o.start(t + k); o.stop(t + k + 0.16);
  }
}

export default function Phone({ sheet }: { sheet: boolean }) {
  const f = useFeed();
  const st = phoneState(f);
  const rang = useRef<string | null>(null);
  useEffect(() => {
    const k = f ? `${f.def.key}|${f.crit}` : null;
    if (st !== "hidden" && k && rang.current !== k) { rang.current = k; beep(); }
    if (st === "hidden" && f && f.crit != null && f.t < f.crit) rang.current = null;
  }, [st, f]);
  const crit = f?.inc.critical;
  const body = f && crit && (
    st === "lock" ? (
      <div className="flex h-full flex-col items-center px-4 pt-10 text-white">
        <p className="num text-[44px] font-light leading-none">{timeOf(f, f.t).slice(0, 5)}</p>
        <p className="mt-1 text-[12px] opacity-80">Response officer</p>
        <motion.div initial={{ y: -16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ease: EASE, duration: 0.45 }} className="mt-8 w-full rounded-2xl bg-white/90 px-3 py-2.5 text-[#171a21]">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-bad">Baranj control · critical</p>
          <p className="mt-0.5 text-[13px] font-semibold leading-snug">{crit.title}</p>
          <p className="mt-0.5 text-[11.5px] leading-snug opacity-75">Trip {f.def.trip}. Tap to open.</p>
        </motion.div>
      </div>
    ) : (
      <div className="flex h-full flex-col gap-2 px-3 pb-3 pt-7 text-[#171a21]">
        <div className="flex items-center"><p className="text-[10.5px] font-bold uppercase tracking-wider text-bad">Critical · {timeOf(f, crit.t)}</p><span className="ml-auto"><Synthetic /></span></div>
        <p className="text-[14px] font-semibold leading-snug">{crit.title}</p>
        <div className="overflow-hidden rounded-lg"><RunMap f={f} height={118} light /></div>
        <p className="text-[11.5px] leading-snug">Signals: {f.inc.witnesses.map((w) => witnessName(w.event)).join(" · ")}</p>
        <p className="num text-[11.5px]"><b>{f.inc.witnesses.length}</b> independent signal{f.inc.witnesses.length === 1 ? "" : "s"} · live position</p>
        <div className="mt-auto">
          {f.ackAt == null ? (
            <button onClick={acknowledge} className="pointer-events-auto w-full rounded-xl bg-bad py-2.5 text-[14px] font-semibold text-white">Acknowledge</button>
          ) : (
            <p className="rounded-xl bg-ok/15 py-2.5 text-center text-[13px] font-semibold text-ok">Acknowledged {timeOf(f, f.ackAt).slice(0, 5)} · team on its way</p>
          )}
          <button onClick={() => store.set({ phoneOff: true })} className="pointer-events-auto mt-1.5 w-full text-[11px] opacity-60">Dismiss (N)</button>
        </div>
      </div>
    )
  );
  return (
    <AnimatePresence>
      {st !== "hidden" && body && (sheet ? (
        <motion.div key="sheet" role="dialog" aria-label="Response officer's phone" initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ ease: EASE, duration: 0.5 }} className="pointer-events-auto absolute inset-x-0 bottom-0 h-[62vh] overflow-y-auto rounded-t-3xl shadow-2xl" style={{ background: st === "lock" ? "linear-gradient(#1c2740,#0d1220)" : "#f7f8fa" }}>
          {body}
        </motion.div>
      ) : (
        <motion.div key="phone" role="dialog" aria-label="Response officer's phone" initial={{ x: 60, y: 40, opacity: 0, rotate: 4 }} animate={{ x: 0, y: 0, opacity: 1, rotate: 0 }} exit={{ x: 60, opacity: 0 }} transition={{ ease: EASE, duration: 0.6 }}
          className="pointer-events-auto absolute bottom-[120px] right-8 h-[470px] w-[232px] overflow-hidden rounded-[34px] border-[7px] border-[#111] shadow-2xl" style={{ background: st === "lock" ? "linear-gradient(#1c2740,#0d1220)" : "#f7f8fa" }}>
          <span className="absolute left-1/2 top-1.5 z-10 h-[18px] w-[70px] -translate-x-1/2 rounded-full bg-[#111]" />
          {body}
        </motion.div>
      ))}
    </AnimatePresence>
  );
}
