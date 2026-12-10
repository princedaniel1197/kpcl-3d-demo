"use client";
/**
 * Evidence: the pack the system seals at the end of a run, and the debit note drafted from it. Each exhibit is
 * hashed (SHA-256, in the browser) and the pack hash covers every exhibit, so any later change shows. Frames are
 * rendered from the 3D model on request. Everything here is illustrative; the documents say so.
 */
import { useEffect, useState } from "react";
import { PerspectiveCamera } from "three";
import { UNIT } from "../../lib/anchors";
import { witnessName, type Feed } from "../../lib/control";
import { focusCam } from "../../lib/focus";
import type { Cam } from "../../lib/chapters";
import type { SensorEvent } from "../../lib/rules";
import { COLOR } from "../theme";
import { logText, timeOf } from "./common";

async function sha256(s: string) {
  if (!globalThis.crypto?.subtle) return "unavailable (needs a secure context)";
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
const canon = (e: SensorEvent) => JSON.stringify({ id: e.id, t: e.t, device: e.device, type: e.type, truck: e.truck ?? null, trip: e.trip ?? null, pos: e.pos ? e.pos.map((v) => Math.round(v * 10) / 10) : null, payload: e.payload ?? null });

type R3F = { gl: { render: (s: unknown, c: unknown) => void; domElement: HTMLCanvasElement }; scene: unknown; camera: PerspectiveCamera };
const RAD = Math.PI / 180;
/** Render the model from a camera pose and return a JPEG; the next frame redraws the normal view. */
function frameFrom(cam: Cam | null): string | null {
  const r = (window as unknown as { __r3f?: R3F }).__r3f;
  if (!r) return null;
  const c = r.camera.clone();
  if (cam) {
    const ce = Math.cos(cam.el * RAD);
    c.position.set(cam.c[0] + Math.sin(cam.az * RAD) * ce * cam.dist, cam.h + Math.sin(cam.el * RAD) * cam.dist, -cam.c[1] + Math.cos(cam.az * RAD) * ce * cam.dist);
    c.lookAt(cam.c[0], cam.h, -cam.c[1]);
  }
  r.gl.render(r.scene, c);
  return r.gl.domElement.toDataURL("image/jpeg", 0.72);
}

const inr = (v: number) => "₹" + Math.round(v).toLocaleString("en-IN");

function DebitNote({ f, rate, setRate, packHash }: { f: Feed; rate: number; setRate: (v: number) => void; packHash: string }) {
  const t = f.def.loadT ?? 0, amount = t * rate;
  return (
    <article className="print-doc rounded-md px-6 py-5 text-[12.5px] leading-relaxed shadow-sm" style={{ background: COLOR.ivory, color: "#20242d", fontFamily: "Georgia, 'Times New Roman', serif" }}>
      <div className="flex items-start justify-between border-b pb-2" style={{ borderColor: COLOR.gold }}>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.18em]" style={{ color: COLOR.gold }}>Draft debit note · illustrative</p>
          <p className="mt-0.5 text-[17px] font-semibold">Shortage on trip {f.def.trip}</p>
        </div>
        <p className="text-right text-[11px]">No. DN-{f.def.trip.replace(/\D/g, "")}<br />Sample document</p>
      </div>
      <p className="mt-3">To: <b>Transport contractor (sample)</b><br />Vehicle: <b>{f.def.truck}</b> · Trip: <b>{f.def.trip}</b> · Time of incident: <b>{timeOf(f, f.crit ?? 0)}</b></p>
      <table className="mt-3 w-full">
        <tbody>
          <tr><td>Coal not delivered (load at dispatch, illustrative)</td><td className="text-right font-semibold">{t.toFixed(1)} t</td></tr>
          <tr><td>Rate (landed cost, illustrative, editable)
            <input aria-label="Rate in rupees per tonne" type="number" min={0} step={100} value={rate} onChange={(e) => setRate(Math.max(0, Number(e.target.value) || 0))} className="no-print ml-2 w-[84px] rounded border px-1 text-right text-[12px]" style={{ borderColor: COLOR.gold, background: "#fffdf7" }} />
            <span className="print-only hidden"> {inr(rate)}</span> /t</td><td className="text-right font-semibold">{inr(rate)} /t</td></tr>
          <tr className="border-t" style={{ borderColor: COLOR.gold }}><td className="pt-1 font-semibold">Amount to be debited</td><td className="pt-1 text-right text-[15px] font-bold">{inr(amount)}</td></tr>
        </tbody>
      </table>
      <p className="mt-3">Basis: evidence pack sealed at {f.def.sealAt != null ? timeOf(f, f.def.sealAt) : "—"}, {f.inc.witnesses.length} independent witnesses ({f.inc.witnesses.map((w) => witnessName(w.event)).join(", ")}).</p>
      <p className="mt-1 break-all text-[10.5px]">Pack SHA-256: <span style={{ fontFamily: "var(--font-mono)" }}>{packHash || "…"}</span></p>
      <p className="mt-3 text-[10.5px] italic opacity-75">Illustrative document produced by a simulated feed for demonstration. Trucks, times, weights and the rate are sample values, not KPCL data.</p>
      <div className="mt-4 flex justify-between text-[11px]"><span>Prepared by: shift officer</span><span>Approved by: ____________</span></div>
    </article>
  );
}

export default function Evidence({ f }: { f: Feed }) {
  const ex = f.inc.witnesses.map((w) => w.event);
  for (const e of f.inc.jammer?.events ?? []) if (!ex.includes(e)) ex.push(e);
  ex.sort((a, b) => a.t - b.t);
  const [hashes, setHashes] = useState<Record<string, string>>({});
  const [pack, setPack] = useState("");
  const [frames, setFrames] = useState<{ id: string; label: string; src: string; hash: string }[]>([]);
  const [rate, setRate] = useState(4000);
  const key = ex.map((e) => e.id).join(",") + "|" + frames.map((x) => x.hash).join(",");
  useEffect(() => {
    let live = true;
    (async () => {
      const h: Record<string, string> = {};
      for (const e of ex) h[e.id] = await sha256(canon(e));
      const p = await sha256([...ex.map((e) => h[e.id]), ...frames.map((x) => x.hash)].join("\n"));
      if (live) { setHashes(h); setPack(p); }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const capture = async () => {
    const shots: { id: string; label: string; cam: Cam | null }[] = [{ id: "view", label: "Current 3D view", cam: null }];
    const tracker = Object.values(UNIT).find((u) => u.truck === f.def.truck && u.type === "tracker");
    if (tracker) shots.push({ id: "truck", label: `${f.def.truck} from close by`, cam: focusCam(tracker.id) });
    for (const d of ["PTZ-1", "DAS-1", "CAM-X1", "WB-D"]) if (ex.some((e) => e.device === d)) shots.push({ id: d, label: `${d}: ${UNIT[d]?.label ?? ""}`, cam: focusCam(d) });
    const out = [];
    for (const s of shots) { const src = frameFrom(s.cam); if (src) out.push({ id: s.id, label: s.label, src, hash: await sha256(src) }); }
    setFrames(out);
  };
  if (!ex.length) return <p className="fg2 py-8 text-center text-[13px]">Nothing to put in a pack yet: no alert on this run.</p>;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <div className="mr-auto">
          <p className="kicker">Evidence pack · {f.def.truck} · {f.def.trip}</p>
          <p className={`text-[13px] font-semibold ${f.sealed ? "text-ok" : "text-warn"}`}>{f.sealed ? `Sealed at ${timeOf(f, f.def.sealAt ?? f.t)}` : "Collecting: seals when the run ends"}</p>
        </div>
        <button onClick={capture} className="rounded-full border px-3 py-1 text-[12px] font-semibold" style={{ borderColor: "var(--fg3)" }}>Capture frames from the model</button>
        <button onClick={() => window.print()} className="rounded-full bg-sys px-3 py-1 text-[12px] font-semibold text-white">Print</button>
      </div>
      <ol className="flex flex-col gap-1.5">
        {ex.map((e, i) => (
          <li key={e.id} className="rounded-lg px-2.5 py-1.5 text-[12px]" style={{ background: "var(--hair)" }}>
            <p><span className="num fg3 mr-2">E{i + 1}</span><span className="num mr-2 font-semibold">{e.device}</span><span className="num fg3 mr-2">{timeOf(f, e.t)}</span>{logText(e)}</p>
            <p className="num fg3 mt-0.5 break-all text-[10.5px]">sha256 {hashes[e.id] ?? "…"}</p>
          </li>
        ))}
      </ol>
      {frames.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {frames.map((x) => (
            <figure key={x.id} className="overflow-hidden rounded-lg" style={{ background: "var(--hair)" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={x.src} alt={x.label} className="block aspect-video w-full object-cover" />
              <figcaption className="px-2 py-1 text-[11px]"><b>{x.label}</b><span className="num fg3 block truncate text-[10px]">sha256 {x.hash.slice(0, 32)}…</span></figcaption>
            </figure>
          ))}
        </div>
      )}
      <p className="num fg2 break-all text-[11px]"><b>Pack SHA-256</b> {pack || "…"}</p>
      <DebitNote f={f} rate={rate} setRate={setRate} packHash={pack} />
    </div>
  );
}
