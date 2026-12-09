import * as THREE from "three";
export type V2 = [number, number];

/** Flat strip along a polyline (world x/y -> three x/-z) at height h. */
export function ribbon(pts: V2[], width: number, h = 0.5) {
  const pos: number[] = [];
  const idx: number[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const L = Math.hypot(dx, dy) || 1;
    dx /= L; dy /= L;
    const nx = -dy * width / 2, ny = dx * width / 2;
    pos.push(pts[i][0] + nx, h, -(pts[i][1] + ny), pts[i][0] - nx, h, -(pts[i][1] - ny));
    if (i < n - 1) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function shape(pts: V2[], holes: V2[][] = []) {
  // outer must be CCW and holes CW, or triangulation drops the hole
  let outer = pts.map((p) => new THREE.Vector2(p[0], p[1]));
  if (THREE.ShapeUtils.isClockWise(outer)) outer = outer.reverse();
  const s = new THREE.Shape(outer);
  holes.forEach((h) => {
    let v = h.map((p) => new THREE.Vector2(p[0], p[1]));
    if (!THREE.ShapeUtils.isClockWise(v)) v = v.reverse();
    s.holes.push(new THREE.Path(v));
  });
  return s;
}

/** Shape lying on the ground: Shape is drawn in (x, north); rotate to x/-z. */
export function flatShape(pts: V2[], holes: V2[][] = []) {
  const g = new THREE.ShapeGeometry(shape(pts, holes));
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Vertical wall band along a closed outline. */
export function walls(pts: V2[], yTop: number, yBot: number) {
  const pos: number[] = [];
  const idx: number[] = [];
  pts.forEach((p, i) => {
    pos.push(p[0], yTop, -p[1], p[0], yBot, -p[1]);
    if (i < pts.length - 1) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function centroid(pts: V2[]): V2 {
  let x = 0, y = 0;
  pts.forEach((p) => { x += p[0]; y += p[1]; });
  return [x / pts.length, y / pts.length];
}
export const scaleAbout = (pts: V2[], c: V2, s: number, sy = s): V2[] => pts.map((p) => [c[0] + (p[0] - c[0]) * s, c[1] + (p[1] - c[1]) * sy]);

export function inPoly(p: V2, poly: V2[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function distToLine(p: V2, pts: V2[]) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L2 = dx * dx + dy * dy || 1;
    const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
    best = Math.min(best, Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy));
  }
  return best;
}
export function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}
