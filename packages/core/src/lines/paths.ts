// A line or arrow as SVG path data, without a DOM, in the line's parent coordinates. Neat lines
// are exact; hand-drawn ones bow and wobble a little, from a generator seeded with the line's
// `seed` and scaled by its `wobble`, so they look the same every time they are drawn. Elbows turn
// with rounded corners (radius 18). The body and the arrowhead are separate paths, so a dashed
// arrow keeps a whole head.

import type { ShapeElement } from '../model';
import type { Point } from '../model/geometry';
import { num } from '../render/svg';
import { wobbleOf } from '../shapes/paths';
import { clamp, jit, type Rand, seededRandom } from '../shapes/sketch';
import {
  arrivalFrom,
  arrowHeadPoints,
  headLength,
  type LineGeometry,
  type LineShape,
  lineGeometry,
} from './route';

/** Radius of an elbow's corners, px. */
export const ELBOW_RADIUS = 18;

export interface LinePaths {
  /** The line itself. */
  body: string;
  /** The arrowhead: two strokes meeting at the end. Empty for a line. */
  head: string;
}

/** What a line's paths depend on. */
export type LineLook = LineShape &
  Pick<ShapeElement, 'shape' | 'strokeStyle' | 'seed'> &
  Partial<Pick<ShapeElement, 'wobble'>>;

const pt = (p: Point) => `${num(p.x)} ${num(p.y)}`;

/** A polyline through `points` whose corners are rounded with radius `r` (less on short legs). */
export function roundedPolyline(points: readonly Point[], r: number): string {
  let d = `M${pt(points[0] as Point)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    const c = points[i + 1] as Point;
    const l1 = Math.hypot(b.x - a.x, b.y - a.y);
    const l2 = Math.hypot(c.x - b.x, c.y - b.y);
    const rr = Math.min(r, l1 / 2, l2 / 2);
    if (rr < 0.5) {
      d += `L${pt(b)}`;
      continue;
    }
    const enter = { x: b.x + ((a.x - b.x) / l1) * rr, y: b.y + ((a.y - b.y) / l1) * rr };
    const leave = { x: b.x + ((c.x - b.x) / l2) * rr, y: b.y + ((c.y - b.y) / l2) * rr };
    d += `L${pt(enter)}Q${pt(b)} ${pt(leave)}`;
  }
  return `${d}L${pt(points[points.length - 1] as Point)}`;
}

const nudge = (p: Point, rand: Rand | null, a: number): Point =>
  rand ? { x: p.x + jit(rand, a), y: p.y + jit(rand, a) } : p;

function body(g: LineGeometry, rand: Rand | null, w: number): { d: string; from: Point } {
  const { start, end } = g;
  if (g.route === 'elbow') {
    const points = g.points.map((p, i) =>
      i === 0 || i === g.points.length - 1 ? p : nudge(p, rand, 0.9 * w),
    );
    return { d: roundedPolyline(points, ELBOW_RADIUS), from: arrivalFrom({ ...g, points }) };
  }
  if (g.route === 'smooth') {
    const c1 = nudge(g.controls[0], rand, 1.2 * w);
    const c2 = nudge(g.controls[1], rand, 1.2 * w);
    return { d: `M${pt(start)}C${pt(c1)} ${pt(c2)} ${pt(end)}`, from: c2 };
  }
  if (g.route === 'straight' && !rand) return { d: `M${pt(start)}L${pt(end)}`, from: start };
  // A straight line drawn by hand bows a little: a quadratic through a point just off its middle.
  let c = g.route === 'curve' ? g.control : { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  let s = start;
  if (rand) {
    const len = Math.hypot(end.x - start.x, end.y - start.y) || 1;
    const bow = jit(rand, clamp(len * 0.02, 0.8, 5) * w) * 1.6;
    c = { x: c.x - ((end.y - start.y) / len) * bow, y: c.y + ((end.x - start.x) / len) * bow };
    s = nudge(start, rand, 0.7 * w);
  }
  return { d: `M${pt(s)}Q${pt(c)} ${pt(end)}`, from: c };
}

/** The body and arrowhead of a line or arrow, in its parent's coordinates. */
export function linePaths(el: LineLook): LinePaths {
  const g = lineGeometry(el);
  const hand = el.strokeStyle === 'hand';
  const rand = hand ? seededRandom(el.seed || 1) : null;
  const w = wobbleOf(el.wobble);
  const line = body(g, rand, w);
  if (el.shape !== 'arrow') return { body: line.d, head: '' };
  const length = Math.hypot(el.width, el.height);
  const [a, b] = arrowHeadPoints(line.from, g.end, headLength(length)).map((p) =>
    nudge(p, rand, 0.8 * w),
  ) as [Point, Point];
  return { body: line.d, head: `M${pt(a)}L${pt(g.end)}L${pt(b)}` };
}
