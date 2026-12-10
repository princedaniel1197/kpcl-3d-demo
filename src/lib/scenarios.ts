/**
 * The theft chapter's scenarios. Each one plays in the scene and names the signal that
 * catches it. Wording sticks to what the proposal says the system does; truck numbers,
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
};

const REG = "{reg}"; // replaced with the sample truck number where it is shown

export const SCENARIOS: Scenario[] = [
  {
    key: "divert", name: "Diverted truck", night: true, title: "02:10. One truck turns off.", caughtBy: "Haul-road corridor, then the crossing camera",
    today: "No alert, no record. By morning the coal is simply short, and nobody can say where it went.",
    system: "The truck leaves the allowed corridor and the control room knows within seconds. A response team is on its way while it is still inside the lease.",
    todayRows: [["Alerts", "None"], ["Record of this trip", "None"], ["Who knows", "Nobody"]],
    todayNote: "No tracker, no checkpoint, no gate. The truck is just one more set of headlights on open ground.",
    alerts: [
      { at: 4.6, time: "02:10:07", tone: "bad", title: "Off route", body: `${REG} has left the allowed corridor.` },
      { at: 13.2, time: "02:12:18", tone: "bad", title: "Truck at village crossing", body: "The crossing camera records it and the tag reader names it: the truck that left the corridor." },
      { at: 14.6, time: "02:12:25", tone: "sys", title: "Response team sent", body: "The control room sends the nearest team with the live position and the photo." },
    ],
    end: { at: 21.8, text: "Team reaches the truck inside the lease, load still on board." },
    dur: [12, 24],
  },
  {
    key: "jammer", name: "Jammer", night: true, title: "02:40. A truck's GPS goes blind.", caughtBy: "Hidden LoRa tracker still checking in",
    today: "There is no tracker to jam. The truck leaves by the village road and nothing records it.",
    system: "A jammer blinds GPS, not the LoRa radio. The hidden tracker keeps checking in with no location: that is the jammer's signature. The last fix says where to look.",
    todayRows: [["Alerts", "None"], ["Record of this trip", "None"], ["Who knows", "Nobody"]],
    todayNote: "With nothing on the truck, there is nothing to switch off and nothing to miss.",
    alerts: [
      { at: 3.3, time: "02:40:33", tone: "bad", title: "Jammer suspected", body: "GPS lost, but the hidden LoRa tracker is still checking in with no location. If both had gone silent, that would be a separate alert: trackers pulled." },
      { at: 13.2, time: "02:42:12", tone: "bad", title: "Untagged truck at village crossing", body: "The camera records a heavy truck. No tag answers." },
      { at: 14.6, time: "02:42:26", tone: "sys", title: "Response team sent", body: "The control room sends the nearest team with the last position and the photo." },
    ],
    end: { at: 21.8, text: "Team reaches the truck inside the lease, load still on board." },
    dur: [12, 24], software: true,
  },
  {
    key: "shale", name: "Shale for coal", night: false, title: "Rock in place of coal.", caughtBy: "Automatic sampler on the belt",
    today: "Shale is grey rock that looks and weighs like coal but barely burns. On a weighbridge the load is in order.",
    system: "Weight cannot catch it, so quality does. An automatic sampler on the belt tests what was tipped and ties the result to the trip.",
    todayRows: [["Weighed full", "In order"], ["Quality check", "None"], ["Who knows", "Nobody"]],
    todayNote: "The tonnes add up. What was delivered is not coal.",
    alerts: [
      { at: 2.6, time: "11:02:40", tone: "ok", title: "Weighed full", body: "Weight is in line with the truck's other loads. Nothing unusual." },
      { at: 8.4, time: "11:04:55", tone: "ok", title: "Body raised at the hopper", body: "Tipped where it should be." },
      { at: 12.6, time: "11:06:10", tone: "bad", title: "Sampler: not coal", body: `The belt sample taken after ${REG} tipped fails the quality check. The load is flagged against this trip.` },
    ],
    end: { at: 15.5, text: "One trip, one truck, one driver to ask. The tonnes were never in question." },
    dur: [10, 18],
  },
  {
    key: "ballast", name: "Ballast at the empty weigh", night: false, title: "A heavier empty truck.", caughtBy: "Random empty re-weigh",
    today: "A truck is weighed empty with ballast hidden in its body. Its empty weight goes on record too high, so every load after it is under-counted.",
    system: "The system re-weighs empty trucks at random and checks each reading against that truck's own record.",
    todayRows: [["Empty weight on record", "Taken once"], ["Re-checked", "Never"], ["Who knows", "Nobody"]],
    todayNote: "A few hundred kilograms a trip, on every trip, and no reading ever looks wrong on its own.",
    alerts: [
      { at: 3.2, time: "15:20:05", tone: "sys", title: "Empty re-weigh requested", body: `${REG} is sent over the weighbridge empty, unannounced.` },
      { at: 6.4, time: "15:21:30", tone: "bad", title: "Empty weight mismatch", body: "14.1 t on the weighbridge against 12.5 t on record for this truck." },
    ],
    end: { at: 9.5, text: "Truck held for inspection. Its recent trips are re-opened." },
    dur: [9, 13],
  },
  {
    key: "dup", name: "Duplicate transit pass", night: false, title: "Two passes for one trip.", caughtBy: "One pass per trip, tied to tag and weight",
    today: "A second transit pass can be issued for the same truck minutes after the first. Each pass looks valid on its own.",
    system: "A pass is tied to the truck's tag and its weighed load. A trip that already has one cannot be given another.",
    todayRows: [["First pass", "Issued"], ["Second pass, minutes later", "Issued"], ["Flagged", "No"]],
    todayNote: "Only a count of passes against trips shows the extra one. Illustrative: no real pass data on this page.",
    alerts: [
      { at: 1.6, time: "09:14:02", tone: "ok", title: "Transit pass issued", body: `${REG}, 28.7 t, one pass for this trip.` },
      { at: 6.2, time: "09:19:40", tone: "bad", title: "Second pass refused", body: "A second pass was requested for the same trip. Refused and logged with the user who asked." },
    ],
    end: { at: 9.5, text: "The truck leaves with one pass. The attempt stays on record." },
    dur: [9, 13], software: true,
  },
  {
    key: "offroute", name: "Night diversion", night: true, title: "02:10. T-214 leaves the corridor.", caughtBy: "Six independent witnesses, one after another",
    today: "The truck turns off the haul road, crosses into the fields and tips its load. No alert, no record, no witness.",
    system: "LoRa sees it leave the corridor. Radar, the heat camera, the drone, the buried fibre and the body sensor each confirm the last. A phone buzzes in the response jeep.",
    todayRows: [["Alerts", "None"], ["Record of this trip", "None"], ["Who knows", "Nobody"]],
    todayNote: "In the morning there is a pile of coal in a field and a truck that came back empty. Nobody can say whose.",
    alerts: [],
    dur: OFF_DUR, software: true,
  },
];
SCENARIOS.forEach((s, i) => { SCEN_DUR[i] = s.dur; });
export const fill = (text: string, reg: string) => text.replace(REG, reg);
