// What a held pen stroke looks like (spec, "Coretan jadi bentuk"): a straight line, or a closed
// loop that is closest to an ellipse, a rectangle or a diamond. A loop's points are compared with
// each model (the mean distance to the ellipse through its bounding box, to the box's nearest
// edge, and to the diamond on the box's edge midpoints), and the model with the smallest mean
// wins when it is under its threshold. Thresholds are the prototype's, in world units. Anything
// else is no shape: the stroke stays ink. Pure: points in, verdict out.

import { distanceToSegment, type Point } from '../model/geometry';
import type { BoxShapeKind } from '../shapes/paths';

/** A shape a stroke was recognised as, in world coordinates. */
export type RecognisedShape =
  | { kind: 'line'; from: Point; to: Point }
  | { kind: BoxShapeKind; x: number; y: number; width: number; height: number };

/** Fewest points a stroke needs to be recognised at all. */
export const MIN_POINTS = 6;
/** Smallest stroke, world px across, that can become a shape: a tiny mark stays ink. */
export const MIN_SIZE = 16;
/** A stroke whose ends are further apart than this share of its size is a line candidate. */
export const LINE_CHORD = 0.75;
/** How far a line's points may stray from start-to-end: this share of its length, ... */
export const LINE_BEND = 0.07;
/** ... or this many world px for short lines. */
export const LINE_BEND_MIN = 5;
/** A loop's ends must be closer than this share of its size, ... */
export const CLOSED_GAP = 0.3;
/** ... and its path at least this many times its size, to count as closed. */
export const CLOSED_LENGTH = 2.2;
/** A loop thinner than this share of its size is a squashed line, not a shape. */
export const MIN_ASPECT = 0.15;
/** Mean error under which the best model is taken. */
export const RECT_ERROR = 0.12;
export const ELLIPSE_ERROR = 0.14;
export const DIAMOND_ERROR = 0.12;
/** An ellipse whose sides differ by less than this share of its size becomes a circle. */
export const ROUND = 0.15;

type Tuple = readonly number[];

/** The shape `points` (world `[x, y, …]`) were drawn as, or null when they match none. */
export function recogniseShape(points: readonly Tuple[]): RecognisedShape | null {
  if (points.length < MIN_POINTS) return null;
  const P = points.map((p) => ({ x: p[0] ?? 0, y: p[1] ?? 0 }));
  let [x0, y0, x1, y1, length] = [Infinity, Infinity, -Infinity, -Infinity, 0];
  for (let i = 0; i < P.length; i++) {
    const q = P[i] as Point;
    x0 = Math.min(x0, q.x);
    y0 = Math.min(y0, q.y);
    x1 = Math.max(x1, q.x);
    y1 = Math.max(y1, q.y);
    if (i > 0) {
      const prev = P[i - 1] as Point;
      length += Math.hypot(q.x - prev.x, q.y - prev.y);
    }
  }
  const w = x1 - x0;
  const h = y1 - y0;
  const size = Math.max(w, h);
  if (size < MIN_SIZE) return null;
  const a = P[0] as Point;
  const b = P[P.length - 1] as Point;
  const chord = Math.hypot(b.x - a.x, b.y - a.y);

  if (chord > size * LINE_CHORD) {
    let bend = 0;
    for (const q of P) bend = Math.max(bend, distanceToSegment(q, a, b));
    return bend < Math.max(LINE_BEND_MIN, chord * LINE_BEND)
      ? { kind: 'line', from: a, to: b }
      : null;
  }
  if (chord > size * CLOSED_GAP || length < size * CLOSED_LENGTH) return null;
  const m = Math.min(w, h);
  if (m < size * MIN_ASPECT) return null;

  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const rx = w / 2;
  const ry = h / 2;
  let ellipse = 0;
  let diamond = 0;
  let rect = 0;
  for (const { x, y } of P) {
    const dx = (x - cx) / rx;
    const dy = (y - cy) / ry;
    ellipse += Math.abs(Math.hypot(dx, dy) - 1);
    diamond += Math.abs(Math.abs(dx) + Math.abs(dy) - 1);
    rect +=
      Math.min(Math.abs(x - x0), Math.abs(x - x1), Math.abs(y - y0), Math.abs(y - y1)) / (m / 2);
  }
  ellipse /= P.length;
  diamond /= P.length;
  rect /= P.length;

  let kind: BoxShapeKind | null = null;
  if (rect < ellipse && rect < diamond && rect < RECT_ERROR) kind = 'rect';
  else if (ellipse <= diamond && ellipse < ELLIPSE_ERROR) kind = 'ellipse';
  else if (diamond < DIAMOND_ERROR) kind = 'diamond';
  if (!kind) return null;
  if (kind === 'ellipse' && Math.abs(w - h) < size * ROUND) {
    const d = (w + h) / 2;
    return { kind, x: cx - d / 2, y: cy - d / 2, width: d, height: d };
  }
  return { kind, x: x0, y: y0, width: w, height: h };
}
