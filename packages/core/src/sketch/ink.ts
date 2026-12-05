// Ink: how hand-drawn outlines are drawn (spec, "Bentuk dan warna": sketchnote ink). A hand-drawn
// line is a filled pen stroke rather than a line of even width: thin where the pen lands and lifts,
// fuller in between, its width breathing a little along the way. Box sides are drawn one by one,
// each bowing a little and running past its corners; round outlines are drawn in one go around,
// overlapping where they close; and every outline gets a light second pass over part of it.
//
// Every stroke is a closed polygon wound the same way (clockwise on screen), so where strokes
// overlap, in one path or across paths, the ink stays solid under the default nonzero fill rule.
//
// Shapes, lines, arrows and tables all draw their hand-drawn ink with these functions. All the
// randomness comes from the `rand` they are given (the element's seed), in a fixed order, so an
// element draws the same ink every time and in every export. No DOM: it runs in Node and workers.

import { num } from '../render/svg';
import { jit, type Rand } from './random';
import { catmullPoints, type P, quadPoints, resample, slicePoly } from './sample';

/** Ink points are laid this many px apart along a stroke. */
export const INK_STEP = 4;
/** A pen stroke at its fullest is this many times as wide as the even stroke it stands for. */
export const INK_SCALE = 1.2;

/** How a pen stroke swells and thins along its length. */
export interface InkShape {
  /** Share of the length over which the stroke swells from its thin start (default 0.1). */
  taperIn?: number;
  /** Share of the length over which it thins out again at its end (default 0.16). */
  taperOut?: number;
  /** Width at the very ends, as a share of the full width (default 0.3). */
  thin?: number;
  /** How much the width breathes along the stroke, ± this share (default 0.14). */
  wobble?: number;
}

/** The strokes each part of a drawing uses (the prototype's presets). */
export const INK_SHAPES: Readonly<{
  /** One side of a box, or a table's frame. */
  side: InkShape;
  /** An ellipse or rounded box, drawn in one go around. */
  loop: InkShape;
  /** The light second pass. */
  retrace: InkShape;
  /** A line's or arrow's shaft. */
  line: InkShape;
  /** An arrowhead. */
  head: InkShape;
  /** A table's row and column rules. */
  rule: InkShape;
}> = Object.freeze({
  side: Object.freeze({}),
  loop: Object.freeze({ taperIn: 0.04, taperOut: 0.06, thin: 0.25 }),
  retrace: Object.freeze({ taperIn: 0.25, taperOut: 0.3, thin: 0.15 }),
  line: Object.freeze({ taperIn: 0.05, taperOut: 0.08, thin: 0.35 }),
  head: Object.freeze({ taperIn: 0.2, taperOut: 0.25, thin: 0.3 }),
  rule: Object.freeze({ thin: 0.35 }),
});

/**
 * One pen stroke along a polyline, as a closed polygon in SVG path data (empty when the line is
 * shorter than a point). `width` is the stroke's width at its fullest.
 */
export function inkStroke(
  points: readonly P[],
  width: number,
  rand: Rand,
  shape: InkShape = INK_SHAPES.side,
): string {
  // TEMP #92 diagnostic hooks.
  const step = (globalThis as { __inkStep?: number }).__inkStep ?? INK_STEP;
  const path = resample(points, step);
  const n = path.length;
  if (n < 2) return '';
  const phase = rand() * Math.PI * 2;
  const wobble = shape.wobble ?? 0.14;
  const taperIn = shape.taperIn || 0.1;
  const taperOut = shape.taperOut || 0.16;
  const thin = shape.thin ?? 0.3;
  // The left edge forward, then the right edge back: one outline around the stroke.
  const m = 2 * n;
  const xs = new Float64Array(m);
  const ys = new Float64Array(m);
  let pdx = 1;
  let pdy = 0;
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)] as P;
    const b = path[Math.min(n - 1, i + 1)] as P;
    let dx = b[0] - a[0];
    let dy = b[1] - a[1];
    const dl = Math.hypot(dx, dy);
    if (dl < 1e-6) {
      dx = pdx;
      dy = pdy;
    } else {
      dx /= dl;
      dy /= dl;
      pdx = dx;
      pdy = dy;
    }
    const t = i / (n - 1);
    const swell = Math.sin((Math.min(1, t / taperIn, (1 - t) / taperOut) * Math.PI) / 2);
    const half = Math.max(
      0.3,
      (width / 2) *
        (thin + (1 - thin) * swell) *
        (1 + wobble * Math.sin(phase + i * 0.31 * (step / INK_STEP))),
    );
    const p = path[i] as P;
    xs[i] = p[0] - dy * half;
    ys[i] = p[1] + dx * half;
    xs[m - 1 - i] = p[0] + dy * half;
    ys[m - 1 - i] = p[1] - dx * half;
  }
  let area = 0;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    area += (xs[i] as number) * (ys[j] as number) - (xs[j] as number) * (ys[i] as number);
  }
  // Wound clockwise on screen (positive area with y down), whichever way the line runs.
  let d = '';
  for (let k = 0; k < m; k++) {
    const i = area < 0 ? m - 1 - k : k;
    d += `${k ? 'L' : 'M'}${num(xs[i] as number)} ${num(ys[i] as number)}`;
  }
  return `${d}Z`;
}

/**
 * How far a side drawn `length` px long runs on past its start and its end corner: 1–5 and
 * 1.5–6.5 px, at most 6% of the side.
 */
export function overshoot(length: number, rand: Rand): [number, number] {
  return [Math.min(length * 0.06, 1 + rand() * 4), Math.min(length * 0.06, 1.5 + rand() * 5)];
}

/**
 * Each side of a polygon as its own stroke, bowing a little and running past the corners. `a` is
 * how far the hand wanders, px.
 */
export function inkSides(corners: readonly P[], rand: Rand, a: number, width: number): string {
  let d = '';
  for (let i = 0; i < corners.length; i++) {
    const p = corners[i] as P;
    const q = corners[(i + 1) % corners.length] as P;
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const ux = (q[0] - p[0]) / length;
    const uy = (q[1] - p[1]) / length;
    const [o1, o2] = overshoot(length, rand);
    const bow = jit(rand, a * 1.4);
    const s: P = [p[0] - ux * o1 + jit(rand, a * 0.4), p[1] - uy * o1 + jit(rand, a * 0.4)];
    const e: P = [q[0] + ux * o2 + jit(rand, a * 0.4), q[1] + uy * o2 + jit(rand, a * 0.4)];
    const c: P = [(s[0] + e[0]) / 2 - uy * bow, (s[1] + e[1]) / 2 + ux * bow];
    d += inkStroke(quadPoints(s, c, e, Math.max(6, Math.ceil(length / 12))), width, rand);
  }
  return d;
}

/**
 * Where the second pass over a closed outline starts and how much of it it covers, as shares of
 * the outline's length: anywhere, and between `span[0]` and `span[1]` of it.
 */
export function retraceSpan(rand: Rand, span: readonly [number, number]): [number, number] {
  const start = rand();
  return [start, span[0] + rand() * (span[1] - span[0])];
}

/**
 * A light second pass over part of a closed outline (`loop` ends where it starts), a hair off the
 * first. `span`: the shortest and longest share of the outline it covers.
 */
export function inkRetrace(
  loop: readonly P[],
  rand: Rand,
  a: number,
  width: number,
  span: readonly [number, number],
): string {
  const [t0, length] = retraceSpan(rand, span);
  const part =
    t0 + length <= 1
      ? slicePoly(loop, t0, t0 + length)
      : slicePoly(loop, t0, 1).concat(slicePoly(loop, 0, t0 + length - 1).slice(1));
  const dx = jit(rand, a * 0.6 + 0.4);
  const dy = jit(rand, a * 0.6 + 0.4);
  if (part.length < 2) return '';
  const moved = part.map((p): P => [p[0] + dx, p[1] + dy]);
  return inkStroke(moved, width, rand, INK_SHAPES.retrace);
}

/** Share of the full width the second pass is drawn with. */
const RETRACE_WIDTH = 0.55;

/**
 * A box with corners (a rectangle, a diamond): each side its own stroke, then a second pass over a
 * quarter to nearly half of it.
 */
export function polygonInk(corners: readonly P[], rand: Rand, a: number, width: number): string {
  const loop = [...corners, corners[0] as P];
  const sides = inkSides(corners, rand, a, width);
  if ((globalThis as { __inkNoRetrace?: boolean }).__inkNoRetrace) return sides;
  return sides + inkRetrace(loop, rand, a, width * RETRACE_WIDTH, [0.25, 0.45]);
}

/**
 * An ellipse or rounded box through `points` (which already run a little past their start): one
 * stroke around, then a second pass over a third to half of it.
 */
export function loopInk(points: readonly P[], rand: Rand, a: number, width: number): string {
  const loop = catmullPoints(points, 6);
  const main = inkStroke(loop, width, rand, INK_SHAPES.loop);
  if ((globalThis as { __inkNoRetrace?: boolean }).__inkNoRetrace) return main;
  return main + inkRetrace(loop, rand, a, width * RETRACE_WIDTH, [0.3, 0.55]);
}

/** A line's or arrow's shaft along `points`. */
export function lineInk(points: readonly P[], rand: Rand, width: number): string {
  return inkStroke(points, width, rand, INK_SHAPES.line);
}

// The point off the middle of p → q, by `k` of its length to the left.
const bowPoint = (p: P, q: P, k: number): P => [
  (p[0] + q[0]) / 2 - (q[1] - p[1]) * k,
  (p[1] + q[1]) / 2 + (q[0] - p[0]) * k,
];

/**
 * An arrowhead as one stroke: from the barb end `a` in to the `tip` and back out to `b`, each
 * barb curving a little.
 */
export function headInk(a: P, tip: P, b: P, rand: Rand, width: number): string {
  const points = quadPoints(a, bowPoint(a, tip, 0.12), tip, 8).concat(
    quadPoints(tip, bowPoint(tip, b, 0.12), b, 8).slice(1),
  );
  return inkStroke(points, width, rand, INK_SHAPES.head);
}
