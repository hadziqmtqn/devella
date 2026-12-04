// A shape's outline as a convex polygon, for its fill patterns, shading and hit tests, and the
// corner radius of a rectangle.

import type { P } from '../sketch';
import type { ShapeGeometry } from './paths';
import { clamp, roundRectPoints } from './sketch';

/**
 * Corner radius of a rectangle: round edges use 16% of the shorter side (8–48 px), also when
 * hand-drawn; sharp edges none. Without `edges`, a neat rectangle is slightly rounded and a
 * hand-drawn one sharp (the prototype's default).
 */
export function rectRadius(
  edges: ShapeGeometry['edges'],
  strokeStyle: ShapeGeometry['strokeStyle'],
  w: number,
  h: number,
): number {
  if (edges === 'round') return Math.min(clamp(Math.min(w, h) * 0.16, 8, 48), w / 2, h / 2);
  if (edges === 'sharp' || strokeStyle === 'hand') return 0;
  return Math.min(10, w / 4, h / 4);
}

/** The convex outline `inset` px inside the shape's box, for patterns and hit tests. */
export function outlinePolygon(g: ShapeGeometry, inset = 0): P[] {
  const w = Math.max(1, Math.abs(g.width));
  const h = Math.max(1, Math.abs(g.height));
  const cx = w / 2;
  const cy = h / 2;
  const ax = Math.max(0.5, w / 2 - inset);
  const ay = Math.max(0.5, h / 2 - inset);
  if (g.shape === 'ellipse') {
    const out: P[] = [];
    for (let k = 0; k < 36; k++) {
      const t = (k / 36) * Math.PI * 2;
      out.push([cx + ax * Math.cos(t), cy + ay * Math.sin(t)]);
    }
    return out;
  }
  if (g.shape === 'diamond') {
    return [
      [cx, cy - ay],
      [cx + ax, cy],
      [cx, cy + ay],
      [cx - ax, cy],
    ];
  }
  const r = Math.max(0, rectRadius(g.edges, g.strokeStyle, w, h) - inset * 0.3);
  const box: P[] = [
    [cx - ax, cy - ay],
    [cx + ax, cy - ay],
    [cx + ax, cy + ay],
    [cx - ax, cy + ay],
  ];
  if (!r) return box;
  return roundRectPoints(2 * ax, 2 * ay, Math.min(r, ax, ay), false, null, 0).map(
    (p): P => [p[0] + cx - ax, p[1] + cy - ay],
  );
}

/** Whether (x, y) is inside the convex polygon `poly` (or on its edge). */
export function insidePolygon(poly: readonly (readonly number[])[], x: number, y: number): boolean {
  let pos = false;
  let neg = false;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i] as readonly number[];
    const b = poly[(i + 1) % poly.length] as readonly number[];
    const c =
      ((b[0] as number) - (a[0] as number)) * (y - (a[1] as number)) -
      ((b[1] as number) - (a[1] as number)) * (x - (a[0] as number));
    if (c > 0) pos = true;
    else if (c < 0) neg = true;
    if (pos && neg) return false;
  }
  return true;
}

/**
 * Where the line p + t·d enters and leaves the convex polygon `poly`, as [t0, t1], or null when it
 * misses (or only grazes it).
 */
export function chord(
  poly: P[],
  px: number,
  py: number,
  dx: number,
  dy: number,
): [number, number] | null {
  let t0 = Infinity;
  let t1 = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i] as P;
    const b = poly[(i + 1) % poly.length] as P;
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-9) continue;
    const qx = a[0] - px;
    const qy = a[1] - py;
    const t = (qx * ey - qy * ex) / den;
    const u = (qx * dy - qy * dx) / den;
    if (u < -1e-9 || u > 1 + 1e-9) continue;
    t0 = Math.min(t0, t);
    t1 = Math.max(t1, t);
  }
  return t1 - t0 > 1 ? [t0, t1] : null;
}
