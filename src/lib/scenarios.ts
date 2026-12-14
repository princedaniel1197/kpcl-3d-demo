/**
 * The theft chapter's scenarios. Each one plays in the scene and names the signal that
 * flags it. Jammer and shale are outside the base scope and are hidden (kept for stable numbering). Wording sticks to what the proposal says the system does; truck numbers,
 * times and weights are sample data.
 */
import { SCEN_DUR } from "./story";
import { OFF_DUR } from "./offroute";

export type Alert = { at: number; time: string; tone: "bad" | "warn" | "sys" | "ok"; title: string; body: string };
export type Scenario = {
  key: "divert" | "jammer" | "shale" | "ballast" | "dup" | "offroute";
  name: string;
  night: boolean;
  title: string;
  caughtBy: string;
  today: string; // caption, today
  system: string; // caption, with the system
  todayRows: [string, string][];
  todayNote: string;
  alerts: Alert[];
  end?: { at: number; text: string };
  dur: [number, number]; // seconds: today, with the system
  /** with the system on, this scenario plays in the control-room software (split view), and its alerts come from the rules engine */
  software?: boolean;
  /** outside the base scope: kept so scenario numbers stay stable, but never offered on screen */
  hidden?: boolean;
};

const REG = "{reg}"; // replaced with the sample truck number where it is shown

export const SCENARIOS: Scenario[] = [
  {
    key: "divert", name: "Truck leaves the pit", night: true, title: "02:10. One truck turns off.", caughtBy: "Pit geofence, from the truck's GPS tracker",
    today: "No alert, no record. By morning the coal is simply short, and nobody can say where it went.",
    system: "The truck leaves the pit geofence and the control room gets an alert within seconds, with its live position. A response team is on its way while it is still inside the lease.",
    todayRows: [["Alerts", "None"], ["Record of this trip", "None"], ["Who knows", "Nobody"]],
    todayNote: "No tracker and no geofence. The truck is just one more set of headlights on open ground.",
    alerts: [
      { at: 4.6, time: "02:10:07", tone: "bad", title: "Left the pit geofence", body: `${REG} is loaded and outside the pit geofence.` },
      { at: 13.2, time: "02:12:18", tone: "bad", title: "Still outside, heading for the village road", body: "The tracker keeps reporting every few seconds. The control room sees where the truck is going." },
      { at: 14.6, time: "02:12:25", tone: "sys", title: "Response team sent", body: "The control room sends the nearest team with the live position." },
    ],
    end: { at: 21.8, text: "Team reaches the truck inside the lease, load still on board." },
    dur: [12, 24],
  },
  {
    key: "jammer", name: "Jammer", night: true, title: "02:40. A truck's GPS goes blind.", caughtBy: "Not in base scope", hidden: true,
    today: "", system: "", todayRows: [], todayNote: "", alerts: [], dur: [12, 24],
  },
  {
    key: "shale", name: "Shale for coal", night: false, title: "Rock in place of coal.", caughtBy: "Not in base scope", hidden: true,
    today: "", system: "", todayRows: [], todayNote: "", alerts: [], dur: [10, 18],
  },
  {
    key: "ballast", name: "Heavier empty truck", night: false, title: "Ballast at the empty weigh.", caughtBy: "Empty weights at both ends, linked by the RFID tag",
    today: "A road truck is weighed empty with ballast hidden in its body. Its empty weight is too high, so the coal on its trip is under-counted.",
    system: "The truck's RFID tag links its empty weight on the way into the crusher to its empty weight on the way out of Majri. The two do not match.",
    todayRows: [["Empty weight", "Taken once"], ["Checked against", "Nothing"], ["Who knows", "Nobody"]],
    todayNote: "A tonne or so a trip, on every trip, and no single reading looks wrong on its own.",
    alerts: [
      { at: 3.2, time: "15:20:05", tone: "sys", title: "Weighed empty at the crusher", body: `${REG}: 14.1 t on the crusher entry weighbridge, RFID tag read.` },
      { at: 6.4, time: "15:21:30", tone: "bad", title: "Empty weights do not match", body: "14.1 t empty in at the crusher, 12.5 t empty out of Majri on its last trip. 1.6 t difference on the same truck." },
    ],
    end: { at: 9.5, text: "Truck held for inspection. Its recent trips are listed for review." },
    dur: [9, 13],
  },
  {
    key: "dup", name: "Short at Majri", night: false, title: "Less coal arrives than left.", caughtBy: "Crusher exit and Majri entry weights, linked by the RFID tag",
    today: "The load is weighed at the crusher. At Majri nobody compares it with what left, so a short load looks like any other.",
    system: "The RFID tag links the full weight leaving the crusher to the full weight arriving at Majri. The tracker and body-up sensor show where the truck stopped on the way.",
    todayRows: [["Full weight at the crusher", "Recorded"], ["Full weight at Majri", "Not compared"], ["Flagged", "No"]],
    todayNote: "Each weight looks valid on its own. Illustrative: no real weighbridge data on this page.",
    alerts: [
      { at: 1.6, time: "09:14:02", tone: "ok", title: "Full out of the crusher", body: `${REG}, 41.2 t on the crusher exit weighbridge. RFID tag read.` },
      { at: 6.2, time: "09:41:40", tone: "bad", title: "2.3 t short at Majri", body: "38.9 t on the Majri entry weighbridge. The tracker shows a 6-minute stop on the road, with the body raised." },
    ],
    end: { at: 9.5, text: "One truck, one trip, one stop to look at. The difference is on record." },
    dur: [9, 13],
  },
  {
    key: "offroute", name: "Night diversion", night: true, title: "02:10. T-214 leaves the pit geofence.", caughtBy: "GPS tracker, body-up sensor and load sensor, one after another",
    today: "The truck turns off the haul road, crosses into the fields and tips its load. No alert, no record, no witness.",
    system: "The tracker sees it leave the pit geofence. The body-up sensor sees it unload in a field, and the load sensor shows it empty. A phone buzzes in the response jeep.",
    todayRows: [["Alerts", "None"], ["Record of this trip", "None"], ["Who knows", "Nobody"]],
    todayNote: "In the morning there is a pile of coal in a field and a truck that came back empty. Nobody can say whose.",
    alerts: [],
    dur: OFF_DUR, software: true,
  },
];
SCENARIOS.forEach((s, i) => { SCEN_DUR[i] = s.dur; });
export const fill = (text: string, reg: string) => text.replace(REG, reg);
