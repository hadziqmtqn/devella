// The shapes freehand ink is drawn as. A pen stroke is a filled outline from perfect-freehand
// (spec, "Rendering dan input": it turns points into a path shaped like a pen stroke), thinner
// where the pressure was low and tapered at both ends. A highlighter stroke is a wide line with
// flat ends along its smoothed points. Points are relative to the element, so a moved stroke
// keeps its path: paths are kept per geometry (spec, "Performa": cache path). Pure.

import { getStroke } from 'perfect-freehand';
import { num } from '../render/svg';
import { PathCache } from '../sketch/cache';

type Tuple = readonly number[];

/**
 * How pen strokes are shaped, as the prototype draws them: a stroke is as wide as its size at
 * full pressure and about half as wide at the lowest (its width goes with 0.4 + 0.6 * pressure).
 * perfect-freehand's width is `size * (1 - thinning + 2 * thinning * pressure)`, so a thinning of
 * 3/7 with its size at 0.7 of the stroke's gives that. The line follows the pointer a little
 * behind, which evens out mouse jitter, and both ends taper over three times the stroke's size.
 * Pressure comes stored with each point, never simulated here, so a stroke draws the same in the
 * editor and in an export.
 */
export const PEN_SHAPE: Readonly<{
  thinning: number;
  /** perfect-freehand's size, as a share of the stroke's. */
  scale: number;
  smoothing: number;
  streamline: number;
  /** Each end tapers over this many times the stroke's size. */
  taper: number;
}> = Object.freeze({
  thinning: 3 / 7,
  scale: 0.7,
  smoothing: 0.5,
  streamline: 0.5,
  taper: 3,
});

/** The outline polygon of a pen stroke of `size` through `points` (`[x, y, pressure]`). */
export function penOutline(
  points: readonly Tuple[],
  size: number,
  last = true,
): [number, number][] {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax = 0, ay = 0] = points[i - 1] as Tuple;
    const [bx = 0, by = 0] = points[i] as Tuple;
    length += Math.hypot(bx - ax, by - ay);
  }
  // A click, or a stroke shorter than the pen is wide: a round dot, as the prototype draws it.
  if (length < size / 2) return dot(points[0] ?? [0, 0, START_DOT], size);
  // Short strokes taper over a third of their length each end, so their middle keeps its width.
  const taper = Math.min(size * PEN_SHAPE.taper, length / 3);
  return getStroke(points as number[][], {
    size: size * PEN_SHAPE.scale,
    thinning: PEN_SHAPE.thinning,
    smoothing: PEN_SHAPE.smoothing,
    streamline: PEN_SHAPE.streamline,
    simulatePressure: false,
    start: { cap: true, taper },
    end: { cap: true, taper },
    last,
  });
}

const START_DOT = 0.6;
const DOT_CORNERS = 16;

// A dot as wide as the pen at the point's pressure, as a polygon.
function dot(point: Tuple, size: number): [number, number][] {
  const [x = 0, y = 0, pressure = START_DOT] = point;
  const r = (size * (0.4 + 0.6 * pressure)) / 2;
  return Array.from({ length: DOT_CORNERS }, (_, i): [number, number] => {
    const a = (i / DOT_CORNERS) * Math.PI * 2;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r];
  });
}

/** A closed polygon as a path, its corners rounded with quadratic curves through the midpoints. */
export function polygonPath(polygon: readonly (readonly [number, number])[]): string {
  const n = polygon.length;
  if (n === 0) return '';
  const [x0, y0] = polygon[0] as readonly [number, number];
  let d = `M${num(x0)} ${num(y0)}Q`;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = polygon[i] as readonly [number, number];
    const [bx, by] = polygon[(i + 1) % n] as readonly [number, number];
    d += `${num(ax)} ${num(ay)} ${num((ax + bx) / 2)} ${num((ay + by) / 2)} `;
  }
  return `${d.trimEnd()}Z`;
}

/** An open line through `points`, smoothed with quadratic curves through the midpoints. */
export function smoothLine(points: readonly Tuple[]): string {
  const n = points.length;
  if (n === 0) return '';
  const x = (i: number) => points[i]?.[0] ?? 0;
  const y = (i: number) => points[i]?.[1] ?? 0;
  // A single point still shows: a line a hair long, drawn with the line's width.
  if (n === 1) return `M${num(x(0))} ${num(y(0))}l0.01 0`;
  let d = `M${num(x(0))} ${num(y(0))}`;
  for (let i = 1; i < n - 1; i++) {
    d += `Q${num(x(i))} ${num(y(i))} ${num((x(i) + x(i + 1)) / 2)} ${num((y(i) + y(i + 1)) / 2)}`;
  }
  return `${d}L${num(x(n - 1))} ${num(y(n - 1))}`;
}

// A cheap fingerprint of a point list, so the cache key stays short for long strokes.
function fingerprint(points: readonly Tuple[]): string {
  let h = 2166136261;
  for (const p of points) {
    for (const v of p) h = Math.imul(h ^ Math.round(v * 100), 16777619);
  }
  return `${points.length}:${(h >>> 0).toString(36)}`;
}

const penPaths = new PathCache<string>();
const markPaths = new PathCache<string>();

/** The filled path of a finished pen stroke, kept per geometry. */
export function penPath(points: readonly Tuple[], size: number): string {
  return penPaths.get(`${num(size)}|${fingerprint(points)}`, () =>
    polygonPath(penOutline(points, size)),
  );
}

/** The centre line of a highlighter stroke, kept per geometry. */
export function markPath(points: readonly Tuple[]): string {
  return markPaths.get(fingerprint(points), () => smoothLine(points));
}
