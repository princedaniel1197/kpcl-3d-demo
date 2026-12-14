import { CROSSING, IMWB_D, LANE_V, RAKE, ROAD, SPUR, YARD, YARD_AZ, lerp, ramp, smooth, yardPt, type V2 } from "./geo";
import { heroPit, heroRoad, heroU, thief } from "./sim";
import { buildCam } from "./buildTour";
import { offCam } from "./offroute";
import { focusCam } from "./focus";
import { BUILD, store, type Mode } from "./story";

export const CHAPTERS = [
  { key: "Mine", kicker: "Baranj open-cast mine, Chandrapur", title: "Thousands of tonnes of coal leave Baranj every day.", body: "Today nobody can prove where all of it goes." },
  { key: "Pit", kicker: "At the pit", title: "Every trip starts with a record.", body: "Each tipper carries a GPS tracker, a load sensor and a body-up sensor. When it is loaded and leaves the loading zone, a trip opens on its own. Nobody fills in a form." },
  { key: "Haul", kicker: "Pit to crusher", title: "From the face to the crusher, one geofence.", body: "Today this stretch is open ground with no single exit. Our software draws a pit geofence around it. A truck that leaves it raises an alert. So does a body raised outside the pit or crusher geofence." },
  { key: "Crusher", kicker: "At the crusher", title: "The crusher closes the trip.", body: "The tipper enters the crusher geofence and raises its body at the hopper, where it should. The load sensor reads empty and the trip closes on its own." },
  { key: "Theft", kicker: "Four ways coal goes missing", title: "", body: "" },
  { key: "Road", kicker: "Crusher to Majri siding", title: "Weighed at both ends.", body: "Hundreds of trips a day carry crushed coal to the railway. Each road truck is weighed empty into the crusher and full out, then full into Majri and empty out. Its RFID tag links every weight to the truck, and its tracker and body-up sensor watch the road between." },
  { key: "Stockyard", kicker: "Majri stockyard", title: "The stockyard balances every day.", body: "Every truck is weighed full on arrival at Majri. The railway receipt says what left on each rake. Coal weighed in minus railway receipts out gives the stockyard balance, every day." },
  { key: "Plants", kicker: "To the power plants", title: "700 km to Karnataka.", body: "Rakes run to Raichur (RTPS) and Ballari (BTPS), each with its railway receipt from Majri." },
  { key: "Close", kicker: "Pit to railway", title: "Every tonne, traced to a trip.", body: "" },
] as const;

export const SHALE_BODY = "Weight is not the whole story. Shale is grey rock that looks and weighs like coal but barely burns. A weighbridge cannot tell them apart; an automatic sampler on the belt can.";
/** The shale (sampling) beat is outside the base scope: it never comes. */
export const T_SHALE = Infinity;

export const NIGHT_BODY: Record<Mode, string> = {
  today: "No alert, no record. By morning the coal is simply short, and nobody can say where it went.",
  system: "An alert within seconds, the live position every few seconds, and a response team on its way while the truck is still inside the lease.",
};

/** Camera pose: look at c (world metres) + height h from azimuth az (deg, 0 = from the south), elevation el (deg) and distance. */
export type Cam = { c: V2; h: number; az: number; el: number; dist: number };
const yardAz = YARD_AZ; // camera on the public-road side of the yard, looking across it

const sidingEast = SPUR.at(SPUR.total * 0.815);
const imwb = RAKE.at(IMWB_D);

export function camera(ch: number, t: number, mode: Mode, scen = 0): Cam {
  // a device picked in the software (the catch chain or the system map): fly there and hold
  const f = store.get().focus;
  if (f) { const c = focusCam(f); if (c) return c; }
  switch (ch) {
    case BUILD:
      return buildCam(t);
    case 0:
      // lake, working pit and black yard first; then widen west to take in the road and Majri
      return { c: [lerp(2960, 700, smooth((t - 2) / 11)), lerp(-60, 150, smooth((t - 2) / 11))], h: 0, az: lerp(-18, 34, smooth(t / 15)), el: lerp(31, 35, smooth(t / 13)), dist: lerp(4300, 10400, smooth((t - 2) / 11)) };
    case 1: {
      const p = heroPit(1, t);
      const base = heroPit(1, 0);
      const u = ramp(t, 10.4, 17);
      // from over the open pit floor, looking north at the face
      return { c: [lerp(base.x, p.x, 0.92), lerp(base.y, p.y, 0.92)], h: lerp(base.h, p.h, 0.92) + 8, az: lerp(-38, -8, smooth(t / 17)), el: lerp(15, 30, u), dist: lerp(250, 760, u) };
    }
    case 2: {
      const p = heroPit(2, t);
      const u = smooth(t / 20);
      return { c: [p.x, p.y], h: p.h * 0.6, az: lerp(-8, -70, u), el: lerp(30, 38, Math.sin(u * Math.PI)), dist: lerp(760, 1250, Math.sin(u * Math.PI) ** 0.7) };
    }
    case 3: {
      const u = heroU(t);
      const push = ramp(t, 9.5, 11.5) - ramp(t, 16.5, 19);
      const c = yardPt(lerp(u * 0.55 + 18, YARD.hopper + 2, push), lerp(LANE_V + 46, LANE_V + 18, push));
      return { c, h: 6, az: yardAz + lerp(-18, 16, t / 24), el: lerp(25, 17, push), dist: lerp(620, 300, push) };
    }
    case 4: {
      if (scen === 5) return offCam(t, mode === "today");
      if (scen === 2) {
        // crusher lane: hopper first, then drift to the sampler on the product belt
        const k = ramp(t, 9.5, 12.5);
        return { c: yardPt(lerp(YARD.hopper + 10, YARD.sampler[0] - 10, k), lerp(LANE_V + 26, YARD.sampler[1] - 40, k)), h: lerp(6, 24, k), az: yardAz + lerp(-10, 8, t / 18), el: lerp(18, 22, k), dist: lerp(330, 420, k) };
      }
      if (scen === 3) return { c: yardPt(YARD.wbOut + 14, LANE_V + 8), h: 6, az: yardAz + lerp(-12, 6, t / 13), el: 19, dist: lerp(360, 300, smooth(t / 6)) };
      if (scen === 4) { const p = thief(4, mode, t, 4); return { c: [p.x + 20, p.y + 10], h: 6, az: yardAz + 30 + lerp(0, 14, t / 13), el: 24, dist: lerp(380, 520, ramp(t, 7, 13)) }; }
      // ride with the truck, close enough to read it, easing toward the crossing as it approaches
      const p = thief(4, mode, mode === "today" ? Math.min(t, 11.5) : t);
      const w = mode === "system" ? ramp(t, 9, 14) * 0.45 : 0.1;
      return { c: [lerp(p.x, CROSSING[0], w) + 50, lerp(p.y, CROSSING[1], w) - 30], h: 0, az: -34 + (mode === "system" ? lerp(0, 16, smooth(t / 24)) : lerp(0, 6, t / 12)), el: lerp(34, 38, w), dist: mode === "system" ? lerp(760, 980, ramp(t, 8, 15)) : lerp(720, 900, t / 12) };
    }
    case 5: {
      const p = heroRoad(5, t);
      const a = ramp(t, 0, 4.5), z = ramp(t, 14, 16.5);
      return { c: [p.x, p.y], h: 0, az: lerp(lerp(-64, 14, a), 32, z), el: lerp(lerp(24, 36, a), 24, z), dist: lerp(lerp(520, 1500, a), 520, z) };
    }
    case 6: {
      const u = ramp(t, 5.6, 10);
      return { c: [lerp(sidingEast.x, imwb.x + 60, u), lerp(sidingEast.y - 10, imwb.y - 30, u)], h: 6, az: lerp(-30, 26, smooth(t / 20)), el: lerp(20, 19, u), dist: lerp(370, 500, u) };
    }
    case 7:
      return { c: [150, 60], h: 0, az: lerp(-6, 4, t / 16), el: 55, dist: lerp(8600, 8000, smooth(t / 16)) };
    default: {
      return { c: [3000, 60], h: 0, az: -30 + Math.min(t, 60) * 0.45, el: 36, dist: 6200 };
    }
  }
}
