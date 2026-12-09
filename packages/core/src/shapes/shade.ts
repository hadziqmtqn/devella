// A few loose strokes of shading in the lower right of a hand-drawn box's solid fill, as in a
// sketchnote (spec, "Bentuk dan warna"). Only on boxes whose shorter side is 36 px or more; smaller
// ones would be all shading. Seeded with the shape's seed + 211, apart from its outline's wobble,
// so the shading doesn't change when the outline's drawing does.

import { num } from '../render/svg';
import { jit, seededRandom } from '../sketch';
import { chord, outlinePolygon } from './outline';
import type { ShapeGeometry } from './paths';

/** Boxes with a shorter side under this many px get no shading. */
export const SHADE_MIN_SIDE = 36;
/** Stroke width of the shading, px. */
export const SHADE_WIDTH = 1;
/** Opacity of the shading strokes. */
export const SHADE_OPACITY = 0.3;

/**
 * The shading strokes of a box, in its own frame: parallel strokes at about −50°, 4.6–6.4 px
 * apart, over the half of the box beyond its centre towards the lower right. Each covers part of
 * its chord from one edge, so the shaded patch has a ragged inner side. Not cached (see
 * `shadePaths`).
 */
export function computeShade(g: ShapeGeometry): string {
  const rand = seededRandom((g.seed || 1) + 211);
  const poly = outlinePolygon(g, 7);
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
  const cx = (xs + xe) / 2;
  const cy = (ys + ye) / 2;
  const half = Math.hypot(xe - xs, ye - ys) / 2;
  let d = '';
  for (let k = half * 0.5; k <= half; k += 4.6 + rand() * 1.8) {
    const angle = ((-50 + jit(rand, 3)) * Math.PI) / 180;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const nx = -dy;
    const ny = dx;
    const px = cx + nx * k;
    const py = cy + ny * k;
    const c = chord(poly, px, py, dx, dy);
    if (!c) continue;
    const length = c[1] - c[0];
    const part = length * (0.45 + rand() * 0.4);
    const fromEnd = rand() < 0.5;
    const s0 = fromEnd ? c[1] - part : c[0] + length * 0.04;
    const e0 = fromEnd ? c[1] - length * 0.04 : c[0] + part;
    if (e0 - s0 < 6) continue;
    const ax = px + dx * s0;
    const ay = py + dy * s0;
    const bx = px + dx * e0;
    const by = py + dy * e0;
    const bow = jit(rand, 1.2);
    d +=
      `M${num(ax)} ${num(ay)}` +
      `Q${num((ax + bx) / 2 + nx * bow)} ${num((ay + by) / 2 + ny * bow)} ${num(bx)} ${num(by)}`;
  }
  return d;
}
