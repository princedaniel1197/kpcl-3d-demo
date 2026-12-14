"use client";
/**
 * Alert: the incident as the shift sees it. Closing needs two people in different roles: one proposes, the other
 * approves. One person alone cannot make an alert disappear.
 */
import { useState } from "react";
import { acknowledge, type Feed } from "../../lib/control";
import type { RuleId } from "../../lib/rules";
import { store, useStore } from "../../lib/story";
import { DeviceChip, RunMap, Synthetic, timeOf } from "./common";

/** What each rule means, in one line, for the shift. */
const WHY: Record<RuleId, string> = {
  geofence_breach: "The truck's GPS tracker reported a position outside the pit geofence on an open trip.",
  offroute_confirmed: "Still outside the pit geofence after the dwell time: not a GPS wobble.",
  load_gone_outside: "The load sensor reads empty, and the truck is outside every geofence where it may unload.",
  radar_offroad: "The radar sees a vehicle-size target away from every mapped road.",
  radar_matched: "The radar target sits on the tracker's position: it is this truck.",
  jammer: "The GPS fix is gone, but the tracker still checks in with no location.",
  both_dark: "Both trackers stopped checking in: they were pulled or destroyed.",
  das_breach: "The buried fibre felt a heavy vehicle cross the coal-zone edge on a segment that is not a masked village crossing.",
  bodyup_outside_dump: "The body was raised outside the pit and crusher geofences: the load came off where it should not.",
  unload_outside_majri: "A road truck raised its body outside the Majri yard.",
  trip_not_closed: "The trip has been open longer than the limit and the destination has not seen the truck.",
  weight_mismatch: "Two weights for the same truck, linked by its RFID tag, do not match.",
  duplicate_pass: "A second transit pass was asked for on a trip that already has one tied to its tag and weight.",
  identity_mismatch: "A heavy truck passed a reader with no tag answering.",
};

const ROLES = ["Shift officer", "Security head"] as const;
type Role = (typeof ROLES)[number];

export default function Alert({ f }: { f: Feed }) {
  const closed = useStore((s) => s.closed);
  const [role, setRole] = useState<Role>("Shift officer");
  const [proposer, setProposer] = useState<Role | null>(null);
  const inc = f.inc;
  if (!inc.matches.length) return <p className="fg2 py-8 text-center text-[13px]">No alerts on this run yet. {f.def.truck} is where it should be.</p>;
  const crit = inc.critical;
  const top = crit ?? inc.matches[inc.matches.length - 1];
  const btn = "rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div className="flex flex-col gap-3">
      <div className={`rounded-xl border-l-4 px-3 py-2.5 ${crit ? "border-bad bg-bad/8" : "border-warn bg-warn/10"}`}>
        <p className={`text-[11px] font-bold uppercase tracking-wider ${crit ? "text-bad" : "text-warn"}`}>{crit ? "Critical" : "Warning"} · {timeOf(f, top.t)} <Synthetic /></p>
        <p className="mt-0.5 text-[15px] font-semibold leading-snug">{top.title} · trip {f.def.trip}</p>
        <p className="fg2 mt-1 text-[12.5px] leading-snug">{WHY[top.rule]}</p>
        <p className="num fg2 mt-1.5 text-[12px]">{inc.witnesses.length} independent signal{inc.witnesses.length === 1 ? "" : "s"} · {inc.matches.length} alert{inc.matches.length === 1 ? "" : "s"} on this trip</p>
      </div>
      <RunMap f={f} height={170} />
      <div>
        <p className="kicker mb-1">All alerts on this trip</p>
        <ul className="flex flex-col gap-1.5">
          {inc.matches.map((m, i) => (
            <li key={i} className="flex items-start gap-2 text-[12.5px] leading-snug">
              <span className={`mt-[2px] shrink-0 rounded px-1.5 text-[10.5px] font-bold uppercase ${m.tier === "critical" ? "bg-bad/12 text-bad" : "bg-warn/15 text-warn"}`}>{m.tier}</span>
              <span className="num fg3 shrink-0">{timeOf(f, m.t)}</span>
              <span className="flex-1">{m.title}</span>
              <span className="flex flex-wrap justify-end gap-1">{[...new Set(m.events.map((e) => e.device))].slice(0, 3).map((d) => <DeviceChip key={d} id={d} />)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="rounded-xl px-3 py-2.5" style={{ background: "var(--hair)" }}>
        <div className="flex items-center gap-2">
          <p className="kicker mr-auto">Response</p>
          <label className="fg2 text-[12px]">Signed in as{" "}
            <select value={role} onChange={(e) => setRole(e.target.value as Role)} className="rounded-md border px-1 py-0.5 text-[12px] font-semibold" style={{ borderColor: "var(--hair)", background: "var(--card)" }}>
              {ROLES.map((r) => <option key={r}>{r}</option>)}
            </select>
          </label>
        </div>
        <p className="mt-1 text-[12.5px]">
          {f.ackAt != null ? <>Acknowledged at <span className="num">{timeOf(f, f.ackAt)}</span>. Quick-response team on its way, ETA 7 min.</> : crit ? "Waiting for acknowledgement." : "Warning only: watching."}
          {f.sealed && " Evidence sealed."}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button className={`${btn} bg-bad text-white`} disabled={!crit || f.ackAt != null} onClick={acknowledge}>Acknowledge</button>
          <button className={`${btn} border`} style={{ borderColor: "var(--fg3)" }} disabled={closed !== "none" || f.ackAt == null} onClick={() => { setProposer(role); store.set({ closed: "proposed" }); }}>Propose close</button>
          <button className={`${btn} bg-ok text-white`} disabled={closed !== "proposed" || proposer === role} title={closed === "proposed" && proposer === role ? "A second person, in a different role, must approve" : undefined} onClick={() => store.set({ closed: "approved" })}>Approve close</button>
        </div>
        {closed === "proposed" && <p className="fg2 mt-1.5 text-[12px]">Proposed by the {proposer?.toLowerCase()}. {proposer === role ? "Switch to a different role to approve: one person alone cannot close an alert." : "Ready for your approval."}</p>}
        {closed === "approved" && <p className="mt-1.5 text-[12px] font-semibold text-ok">Closed by two people: {proposer?.toLowerCase()} proposed, {ROLES.find((r) => r !== proposer)?.toLowerCase()} approved. The record stays.</p>}
      </div>
    </div>
  );
}
