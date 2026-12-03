// Pattern fills of rectangles, ellipses and diamonds: hachure, cross-hatch and dots, clipped to the
// shape's outline. Hand-drawn, each line is drawn twice with its own wobble, as rough.js does.

import { num } from '../render/svg';
import { insidePolygon, outlinePolygon } from './outline';
import type { FillStyle, HatchPaths, ShapeGeometry } from './paths';
import { jit, type P, seededRandom } from './sketch';

/** Space between pattern lines, px (spec: "jarak garis sekitar 7 px"). */
export const HATCH_GAP = 7;

// Where the line p + t·d enters and leaves a convex polygon, or null when it misses (or only
// grazes it).
function chord(poly: P[], px: number, py: number, dx: number, dy: number): [number, number] | null {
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

const circlePath = (cx: number, cy: number, r: number) =>
  `M${num(cx - r)} ${num(cy)}a${num(r)} ${num(r)} 0 1 0 ${num(2 * r)} 0a${num(r)} ${num(r)} 0 1 0 ${num(-2 * r)} 0Z`;

/** The lines or dots of a pattern fill, in the shape's own frame (not cached; see `hatchPaths`). */
export function computeHatch(g: ShapeGeometry, style: Exclude<FillStyle, 'solid'>): HatchPaths {
  const rand = seededRandom((g.seed || 1) + 101);
  const hand = g.strokeStyle === 'hand';
  const poly = outlinePolygon(g, hand ? 4 : 3);
  const gap = hand ? HATCH_GAP + 0.5 : HATCH_GAP;
  const width = hand ? 1.8 : 1.4;
  let xs = Infinity;
  let ys = Infinity;
  let xe = -Infinity;
  let ye = -Infinity;
  for (const [x, y] of poly) {
    xs = Math.min(xs, x);
    ys = Math.min(ys, y);
    xe = Math.max(xe, x);
    ye = Math.max(ye, y);
  }
  let d = '';
  if (style === 'dots') {
    const step = HATCH_GAP * 1.25;
    for (let y = ys + step / 2, row = 0; y < ye; y += step, row++) {
      for (let x = xs + step / 4 + (row % 2 ? step / 2 : 0); x < xe; x += step) {
        const px = x + (hand ? jit(rand, 0.8) : 0);
        const py = y + (hand ? jit(rand, 0.8) : 0);
        if (insidePolygon(poly, px, py)) d += circlePath(px, py, 1.5);
      }
    }
    return { d, dots: true, width };
  }
  const cx = (xs + xe) / 2;
  const cy = (ys + ye) / 2;
  const half = Math.hypot(xe - xs, ye - ys) / 2;
  for (const deg of style === 'cross' ? [-41, 49] : [-41]) {
    const angle = (deg * Math.PI) / 180;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const nx = -dy;
    const ny = dx;
    for (let k = -half + gap / 2; k <= half; k += gap) {
      const px = cx + nx * k;
      const py = cy + ny * k;
      const c = chord(poly, px, py, dx, dy);
      if (!c) continue;
      const x1 = px + dx * c[0];
      const y1 = py + dy * c[0];
      const x2 = px + dx * c[1];
      const y2 = py + dy * c[1];
      if (!hand) {
        d += `M${num(x1)} ${num(y1)}L${num(x2)} ${num(y2)}`;
        continue;
      }
      // Each line drawn twice, each time with its own wobble, as rough.js does.
      for (let pass = 0; pass < 2; pass++) {
        const o = pass ? 1.6 : 1;
        const ax = x1 + jit(rand, o);
        const ay = y1 + jit(rand, o);
        const bx = x2 + jit(rand, o);
        const by = y2 + jit(rand, o);
        const bow = jit(rand, 1.6);
        d += `M${num(ax)} ${num(ay)}Q${num((ax + bx) / 2 + nx * bow)} ${num((ay + by) / 2 + ny * bow)} ${num(bx)} ${num(by)}`;
      }
    }
  }
  return { d, dots: false, width };
}
