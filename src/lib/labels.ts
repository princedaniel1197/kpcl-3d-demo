/**
 * In-scene labels are plain DOM nodes positioned by one projection pass per frame.
 * (drei's <Html> gave every label its own React root and repositioned all of them every
 * frame, shown or not.) Hidden labels cost nothing here.
 *
 * The same pass keeps labels apart. Each label has a rank (an alert or a device reading outranks a plain
 * name, which outranks a quiet note or a place name). Taken in rank order, a label that would touch one
 * already placed, or a card, steps aside: above, below, or to a side, whichever is nearest. A label keeps
 * the side it chose while that still works, and moves there smoothly, so nothing flickers as the camera drifts.
 */
import * as THREE from "three";
import { capture } from "./story";

export type LabelRec = {
  el: HTMLElement; pos: (out: THREE.Vector3) => void; show: boolean; x: number; y: number;
  /** managed here: size and rank (re-measured now and then), the chosen step-aside and its eased value */
  w?: number; h?: number; rank?: number; pick?: number; ox?: number; oy?: number; age?: number; px?: number; py?: number; on?: boolean;
};
export const labels = new Set<LabelRec>();

const v = new THREE.Vector3();
const GAP = 12; // least clear space between two labels, in pixels
type Rect = [number, number, number, number]; // left, top, right, bottom
let frame = 0, cards: Rect[] = [];
const hits = (a: Rect, b: Rect) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const rankOf = (el: HTMLElement) => {
  const c = el.querySelector(".chip");
  if (!c) return el.querySelector(".place-name, .map-name") ? 0 : 2;
  const k = c.className;
  return /chip-(bad|warn)/.test(k) ? 5 : /chip-(ok|sys)/.test(k) ? 4 : /chip-quiet/.test(k) ? 1 : 3;
};
const live: LabelRec[] = [], placed: Rect[] = [];

export function projectLabels(camera: THREE.Camera, w: number, h: number) {
  frame++;
  // cards and the caption are obstacles too; their boxes change rarely, so they are read a few times a second
  // (a frame-stepped capture renders only a few frames per still, so there they are read every frame and labels do not ease)
  if ((capture.on || frame % 20 === 1) && typeof document !== "undefined") {
    cards = [];
    document.querySelectorAll<HTMLElement>("[data-avoid]").forEach((el) => { const r = el.getBoundingClientRect(); const m = Number(el.dataset.avoid) || 6; if (r.width > 4 && r.height > 4) cards.push([r.left - m, r.top - m, r.right + m, r.bottom + m]); });
  }
  live.length = 0;
  labels.forEach((r) => {
    if (!r.show) { r.on = false; return; }
    r.pos(v);
    v.project(camera);
    if (v.z > 1) { r.on = false; if (r.x !== -9999) { r.x = -9999; r.el.style.transform = "translate3d(-9999px,0,0)"; } return; }
    r.px = (v.x * 0.5 + 0.5) * w; r.py = (-v.y * 0.5 + 0.5) * h;
    if (!r.on) { r.on = true; r.age = 0; r.pick = 0; r.ox = 0; r.oy = 0; r.w = undefined; }
    r.age = (r.age ?? 0) + 1;
    if (r.w === undefined || (frame + live.length) % 15 === 0) { const t = (r.el.firstElementChild as HTMLElement | null) ?? r.el; r.w = t.offsetWidth; r.h = t.offsetHeight; r.rank = rankOf(r.el); }
    live.push(r);
  });
  // higher rank first; among equals, the one nearer the middle of the frame keeps its place
  live.sort((a, b) => (b.rank! - a.rank!) || (Math.abs(a.px! - w * 0.45) - Math.abs(b.px! - w * 0.45)));
  placed.length = 0;
  for (const r of live) {
    const lw = r.w! || 80, lh = r.h! || 24, hw = lw / 2 + GAP / 2, hh = lh / 2 + GAP / 2;
    let cx = r.px!, cy = r.py!;
    const onScreen = cx > -lw && cx < w + lw && cy > -lh && cy < h + lh;
    // a label whose point is in view is kept whole inside the frame
    if (onScreen && cx > 0 && cx < w) cx = Math.min(Math.max(cx, lw / 2 + 8), w - lw / 2 - 8);
    const sy = lh + GAP, sx = lw * 0.5 + 26;
    const cand: [number, number][] = [[0, 0], [0, -sy], [0, sy], [sx, -sy * 0.5], [-sx, -sy * 0.5], [sx, sy * 0.5], [-sx, sy * 0.5], [0, -2 * sy], [0, 2 * sy], [sx * 1.5, 0], [-sx * 1.5, 0], [sx, -1.5 * sy], [-sx, -1.5 * sy]];
    const free = (k: number): Rect | null => {
      const x = cx + cand[k][0], y = cy + cand[k][1], rc: Rect = [x - hw, y - hh, x + hw, y + hh];
      for (const p of placed) if (hits(rc, p)) return null;
      for (const c of cards) if (hits(rc, c)) return null;
      return rc;
    };
    let pick = -1, rc: Rect | null = null;
    if (onScreen) {
      // stay where it already is if that still works and its own point is not free again
      const keep = r.pick ?? 0;
      rc = free(0); if (rc) pick = 0;
      if (pick < 0 && keep > 0) { rc = free(keep); if (rc) pick = keep; }
      for (let k = 1; pick < 0 && k < cand.length; k++) { rc = free(k); if (rc) pick = k; }
    }
    if (pick < 0) {
      pick = 0; rc = [cx - hw, cy - hh, cx + hw, cy + hh];
      // nowhere clear and it would lie half under a card: better not shown than cut in two
      if (onScreen && cards.some((c) => hits(rc!, c))) { r.pick = 0; if (r.x !== -9999) { r.x = -9999; r.el.style.transform = "translate3d(-9999px,0,0)"; } continue; }
    }
    r.pick = pick;
    if (onScreen) placed.push(rc!);
    const tx = cx - r.px! + cand[pick][0], ty = cand[pick][1];
    const ease = capture.on || r.age! <= 2 ? 1 : 0.3;
    r.ox = (r.ox ?? 0) + (tx - (r.ox ?? 0)) * ease; r.oy = (r.oy ?? 0) + (ty - (r.oy ?? 0)) * ease;
    const x = Math.round((r.px! + r.ox) * 4) / 4, y = Math.round((r.py! + r.oy) * 4) / 4;
    if (x !== r.x || y !== r.y) { r.x = x; r.y = y; r.el.style.transform = `translate3d(${x}px,${y}px,0)`; }
  }
}
