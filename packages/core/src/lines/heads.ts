// What is drawn at the ends of a line or arrow: nothing, an arrowhead, or a crow's foot (the
// signs for one, many, and one or many in a data model). Which head each end has, and the strokes
// it is made of, in the line's parent coordinates. Pure maths; paths.ts draws them.
//
// An arrow without `endHead` has an arrowhead at its end and a line has none, as in documents from
// before heads could be chosen; `setHeads` keeps to that form wherever it can say the same.

import type { LineHead, ShapeElement } from '../model';
import type { Point } from '../model/geometry';
import type { Frozen } from '../store';
import type { LineKind } from './commands';
import {
  arrivalFrom,
  arrowHeadPoints,
  departureTo,
  ELBOW_RADIUS,
  headLength,
  type LineGeometry,
  linePolyline,
} from './route';

/** The heads an end can have. */
export const LINE_HEADS: readonly LineHead[] = Object.freeze([
  'none',
  'arrow',
  'one',
  'many',
  'one-or-many',
]);

export function isLineHead(head: unknown): head is LineHead {
  return LINE_HEADS.includes(head as LineHead);
}

type Headed = Pick<Frozen<ShapeElement>, 'shape' | 'startHead' | 'endHead'>;

/** The head at each end of `el`. */
export function lineHeads(el: Headed): { start: LineHead; end: LineHead } {
  return {
    start: el.startHead ?? 'none',
    end: el.endHead ?? (el.shape === 'arrow' ? 'arrow' : 'none'),
  };
}

/** Whether `head` is a crow's foot, which reaches the edge of the block its end is attached to. */
export function isCrowsFoot(head: LineHead): boolean {
  return head === 'one' || head === 'many' || head === 'one-or-many';
}

/** `el` as a plain line or an arrow; null when its heads make it neither. */
export function lineKindOf(el: Headed): LineKind | null {
  const { start, end } = lineHeads(el);
  if (end === 'arrow') return 'arrow';
  return start === 'none' && end === 'none' ? 'line' : null;
}

/**
 * Sets what `changes` has of a kind and heads. A kind sets the heads that go with it: a line has
 * none, an arrow an arrowhead at its end. An end set to no head or an arrowhead becomes the kind
 * that has it, so an editor from before heads could be chosen draws it right as well.
 */
export function setHeads(
  el: ShapeElement,
  changes: { shape?: LineKind; startHead?: LineHead; endHead?: LineHead },
): void {
  const { shape, startHead, endHead } = changes;
  if (shape === 'line' || shape === 'arrow') {
    el.shape = shape;
    delete el.endHead;
    if (shape === 'line') delete el.startHead;
  }
  if (isLineHead(startHead)) {
    if (startHead === 'none') delete el.startHead;
    else el.startHead = startHead;
  }
  if (isLineHead(endHead)) {
    if (isCrowsFoot(endHead)) {
      el.endHead = endHead;
    } else {
      el.shape = endHead === 'arrow' ? 'arrow' : 'line';
      delete el.endHead;
    }
  }
}

/** One stroke of a head: two points, or three with the tip in the middle. */
export type HeadStroke = readonly [Point, Point] | readonly [Point, Point, Point];

/** Where along the line a head's parts are, in lengths of the head. */
const ONE_BAR = 0.6;
const MANY_BAR = 1.35;
/** Half of a crow's foot's width, in lengths of the head. */
const HALF_WIDTH = 0.5;
/** The share of the line one head may take, so the heads of a short line stay apart. */
const MOST = 0.45;

/** A drawn path: its points from start to end, and where it leaves for and arrives from. */
export interface HeadPath {
  points: readonly Point[];
  to: Point;
  from: Point;
}

/**
 * The strokes of the heads of `el`, whose path is `g`: the end's, then the start's. `drawn` is the
 * path as it is drawn by hand, when that is not quite `g`.
 */
export function headStrokes(
  el: Headed & Pick<ShapeElement, 'width' | 'height'>,
  g: LineGeometry,
  drawn?: HeadPath,
): HeadStroke[] {
  const heads = lineHeads(el);
  if (heads.start === 'none' && heads.end === 'none') return [];
  const path = drawn ?? { points: linePolyline(g), to: departureTo(g), from: arrivalFrom(g) };
  const size = headLength(Math.hypot(el.width, el.height));
  const out: HeadStroke[] = [];
  if (heads.end !== 'none') {
    out.push(...strokesOf(heads.end, [...path.points].reverse(), path.from, size, room(g, 'end')));
  }
  if (heads.start !== 'none') {
    out.push(...strokesOf(heads.start, path.points, path.to, size, room(g, 'start')));
  }
  return out;
}

// `points` runs from the tip inwards; `from` is where the line comes to the tip from.
function strokesOf(
  head: LineHead,
  points: readonly Point[],
  from: Point,
  size: number,
  room: number,
): HeadStroke[] {
  const tip = points[0] as Point;
  if (head === 'arrow') {
    const [a, b] = arrowHeadPoints(from, tip, size);
    return [[a, tip, b]];
  }
  const length = Math.min(size, room / MANY_BAR);
  const half = length * HALF_WIDTH;
  if (head === 'one') return [bar(points, length * ONE_BAR, half)];
  // The toes end level with the tip, on the block's edge; the foot opens from a point on the line.
  const [a, b] = across(tip, from, half);
  const foot: HeadStroke = [a, along(points, length).point, b];
  return head === 'many' ? [foot] : [foot, bar(points, length * MANY_BAR, half)];
}

function bar(points: readonly Point[], distance: number, half: number): HeadStroke {
  const { point, next } = along(points, distance);
  return across(point, next, half);
}

/** The points `half` to either side of `p`, square to the way to `q`. */
function across(p: Point, q: Point, half: number): [Point, Point] {
  const d = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  const nx = (-(q.y - p.y) / d) * half;
  const ny = ((q.x - p.x) / d) * half;
  return [
    { x: p.x + nx, y: p.y + ny },
    { x: p.x - nx, y: p.y - ny },
  ];
}

/** The point `distance` along `points`, and a point further on in the direction there. */
function along(points: readonly Point[], distance: number): { point: Point; next: Point } {
  let left = distance;
  let last: { point: Point; next: Point } | null = null;
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1] as Point;
    const q = points[i] as Point;
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d === 0) continue;
    const t = Math.min(1, left / d);
    const point = { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
    last = { point, next: { x: point.x + (q.x - p.x), y: point.y + (q.y - p.y) } };
    if (d >= left) return last;
    left -= d;
  }
  const only = points[0] as Point;
  return last ?? { point: only, next: { x: only.x + 1, y: only.y } };
}

/** How much of the line a crow's foot at one end can take: on an elbow, up to where it turns. */
function room(g: LineGeometry, side: 'start' | 'end'): number {
  const share = Math.hypot(g.end.x - g.start.x, g.end.y - g.start.y) * MOST;
  if (g.route !== 'elbow') return share;
  const tip = side === 'end' ? g.end : g.start;
  const turn = side === 'end' ? arrivalFrom(g) : departureTo(g);
  const leg = Math.hypot(turn.x - tip.x, turn.y - tip.y);
  return Math.min(share, leg - Math.min(ELBOW_RADIUS, leg / 2));
}
