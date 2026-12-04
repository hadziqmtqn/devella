// A line or arrow as SVG path data, without a DOM, in the line's parent coordinates. Neat lines
// are exact; hand-drawn ones bow and wobble a little, from a generator seeded with the line's
// `seed` and scaled by its `wobble`, so they look the same every time they are drawn. Elbows turn
// with rounded corners (radius 18). The body and the arrowhead are separate paths, so a dashed
// arrow keeps a whole head.
//
// Hand-drawn, a line is drawn in ink (sketch/ink.ts): its shaft one pen stroke along the same
// path, an arrowhead one stroke in to the tip and back out. Dashed and dotted lines keep the plain
// strokes. Hand-drawn paths are cached by everything they depend on.

import type { ShapeElement } from '../model';
import type { Point } from '../model/geometry';
import { num } from '../render/svg';
import { INK_WIDTH, wobbleOf } from '../shapes/paths';
import { clamp } from '../shapes/sketch';
import {
  cubicPoints,
  headInk,
  jit,
  lineInk,
  type P,
  PathCache,
  quadPoints,
  type Rand,
  seededRandom,
} from '../sketch';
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
  /**
   * Hand-drawn: the line and its arrowhead in ink, closed polygons to fill, drawn in place of
   * `body` and `head` unless the line is dashed or dotted. Empty for neat lines.
   */
  ink: string;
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

/** `roundedPolyline` as points: each rounded corner sampled at 6 steps. */
export function roundedPoints(points: readonly Point[], r: number): P[] {
  const first = points[0] as Point;
  const out: P[] = [[first.x, first.y]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    const c = points[i + 1] as Point;
    const l1 = Math.hypot(b.x - a.x, b.y - a.y);
    const l2 = Math.hypot(c.x - b.x, c.y - b.y);
    const rr = Math.min(r, l1 / 2, l2 / 2);
    if (rr < 0.5) {
      out.push([b.x, b.y]);
      continue;
    }
    const enter: P = [b.x + ((a.x - b.x) / l1) * rr, b.y + ((a.y - b.y) / l1) * rr];
    const leave: P = [b.x + ((c.x - b.x) / l2) * rr, b.y + ((c.y - b.y) / l2) * rr];
    out.push(...quadPoints(enter, [b.x, b.y], leave, 6));
  }
  const last = points[points.length - 1] as Point;
  out.push([last.x, last.y]);
  return out;
}

const nudge = (p: Point, rand: Rand | null, a: number): Point =>
  rand ? { x: p.x + jit(rand, a), y: p.y + jit(rand, a) } : p;

const xy = (p: Point): P => [p.x, p.y];

interface Body {
  d: string;
  /** Where the path arrives at its end from. */
  from: Point;
  /** Hand-drawn: points along the path, for its ink. */
  shaft: P[] | null;
}

// `length`: the distance between the ends, which sets how finely a curve is sampled for ink.
function body(g: LineGeometry, rand: Rand | null, w: number, length: number): Body {
  const { start, end } = g;
  if (g.route === 'elbow') {
    const points = g.points.map((p, i) =>
      i === 0 || i === g.points.length - 1 ? p : nudge(p, rand, 0.9 * w),
    );
    return {
      d: roundedPolyline(points, ELBOW_RADIUS),
      from: arrivalFrom({ ...g, points }),
      shaft: rand ? roundedPoints(points, ELBOW_RADIUS) : null,
    };
  }
  if (g.route === 'smooth') {
    const c1 = nudge(g.controls[0], rand, 1.2 * w);
    const c2 = nudge(g.controls[1], rand, 1.2 * w);
    const steps = Math.max(12, Math.ceil(length / 10));
    return {
      d: `M${pt(start)}C${pt(c1)} ${pt(c2)} ${pt(end)}`,
      from: c2,
      shaft: rand ? cubicPoints(xy(start), xy(c1), xy(c2), xy(end), steps) : null,
    };
  }
  if (g.route === 'straight' && !rand) {
    return { d: `M${pt(start)}L${pt(end)}`, from: start, shaft: null };
  }
  // A straight line drawn by hand bows a little: a quadratic through a point just off its middle.
  let c = g.route === 'curve' ? g.control : { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  let s = start;
  if (rand) {
    const len = Math.hypot(end.x - start.x, end.y - start.y) || 1;
    const bow = jit(rand, clamp(len * 0.02, 0.8, 5) * w) * 1.6;
    c = { x: c.x - ((end.y - start.y) / len) * bow, y: c.y + ((end.x - start.x) / len) * bow };
    s = nudge(start, rand, 0.7 * w);
  }
  const steps = Math.max(8, Math.ceil(length / 10));
  return {
    d: `M${pt(s)}Q${pt(c)} ${pt(end)}`,
    from: c,
    shaft: rand ? quadPoints(xy(s), xy(c), xy(end), steps) : null,
  };
}

function computeLinePaths(el: LineLook): LinePaths {
  const g = lineGeometry(el);
  const hand = el.strokeStyle === 'hand';
  const rand = hand ? seededRandom(el.seed || 1) : null;
  const w = wobbleOf(el.wobble);
  const length = Math.hypot(el.width, el.height) || 1;
  const line = body(g, rand, w, length);
  let head = '';
  let ends: [Point, Point] | null = null;
  if (el.shape === 'arrow') {
    ends = arrowHeadPoints(line.from, g.end, headLength(length)).map((p) =>
      nudge(p, rand, 0.8 * w),
    ) as [Point, Point];
    head = `M${pt(ends[0])}L${pt(g.end)}L${pt(ends[1])}`;
  }
  if (!rand || !line.shaft) return { body: line.d, head, ink: '' };
  // Drawn after the plain paths, from the same generator: the shaft, then the head.
  let ink = lineInk(line.shaft, rand, INK_WIDTH);
  if (ends) ink += headInk(xy(ends[0]), xy(g.end), xy(ends[1]), rand, INK_WIDTH);
  return { body: line.d, head, ink };
}

const handCache = new PathCache<LinePaths>();

/**
 * The body and arrowhead of a line or arrow, in its parent's coordinates, and its ink when it is
 * hand-drawn. Hand-drawn paths are cached by everything they depend on.
 */
export function linePaths(el: LineLook): LinePaths {
  if (el.strokeStyle !== 'hand') return computeLinePaths(el);
  const key = [
    el.shape,
    el.x,
    el.y,
    el.width,
    el.height,
    el.route ?? '',
    el.bend ?? '',
    el.axis ?? '',
    el.seed,
    wobbleOf(el.wobble),
  ].join('|');
  return handCache.get(key, () => computeLinePaths(el));
}

/** Drops every cached line path (tests). */
export function clearLineCache(): void {
  handCache.clear();
}
