/** Where the camera goes when a device is picked in the software (the catch chain, the witness matrix or the system map). */
import type { Cam } from "./chapters";
import { UNIT } from "./anchors";
import { groundH } from "./geo";
import { offTruck } from "./offroute";
import { thief } from "./sim";
import { BUILD, NIGHT, clock, store } from "./story";

/** A close, slightly raised view of the device; truck-mounted devices follow their truck. Null if it has no place at the mine (the plants). */
export function focusCam(id: string): Cam | null {
  const u = UNIT[id];
  if (!u) return null;
  const s = store.get();
  if (u.truck) {
    const run = s.chapter === BUILD || (s.chapter === NIGHT && s.scenario === 5);
    const p = u.truck === "T-118" ? thief(NIGHT, "system", clock.t, 1) : run ? offTruck(s.chapter === BUILD ? Math.max(0, focusL.l()) : clock.t, false) : null;
    if (!p) return null;
    return { c: [p.x, p.y], h: p.h + 6, az: -150, el: 24, dist: 150 };
  }
  if (!u.at) return null;
  const tall = (u.h ?? 0) > 20;
  return { c: u.at, h: groundH(u.at) + (u.h ?? 0) * 0.6, az: -140, el: tall ? 14 : 26, dist: tall ? 190 : 140 };
}
/** Seconds into the "Everything working together" stop (plugged in by lib/buildTour). */
export const focusL = { l: () => clock.t };
