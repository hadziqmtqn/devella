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

/** Whether `head` has toes, which lie along that edge. */
export function hasToes(head: LineHead): boolean {
  return head === 'many' || head === 'one-or-many';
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
/** How far an arrowhead reaches along the line, in lengths of its sides. */
const ARROW_REACH = 0.9;
/** The least length of a crow's foot next to an elbow's turn, px: an arrowhead's. */
const LEAST = 9;
/** The flattest a foot's toes lie to its line, degrees: flatter, it would close up. */
const FLATTEST = 30;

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
  el: Headed & Pick<ShapeElement, 'width' | 'height' | 'startEdge' | 'endEdge'>,
  g: LineGeometry,
  drawn?: HeadPath,
): HeadStroke[] {
  const heads = lineHeads(el);
  if (heads.start === 'none' && heads.end === 'none') return [];
  const path = drawn ?? { points: linePolyline(g), to: departureTo(g), from: arrivalFrom(g) };
  const length = Math.hypot(el.width, el.height);
  const size = headLength(length);
  // What one head may take of the line; an arrowhead on its own takes what it needs.
  const share = length * MOST;
  const both = heads.start !== 'none' && heads.end !== 'none';
  const strokes = (head: LineHead, points: readonly Point[], from: Point, edge?: number) => {
    if (head === 'none') return [];
    if (head === 'arrow') return [arrowhead(points, from, both ? share : Infinity, size)];
    const corners = g.route === 'elbow' ? g.points : null;
    const clear = corners
      ? straightRun(points === path.points ? corners : reversed(corners))
      : null;
    return crowsFoot(head, points, from, size, share, clear, edge);
  };
  return [
    ...strokes(heads.end, reversed(path.points), path.from, el.endEdge),
    ...strokes(heads.start, path.points, path.to, el.startEdge),
  ];
}

const reversed = (points: readonly Point[]) => [...points].reverse();

// In these, `points` runs from the tip inwards; `from` is where the line comes to the tip from.

function arrowhead(points: readonly Point[], from: Point, most: number, size: number): HeadStroke {
  const tip = points[0] as Point;
  const [a, b] = arrowHeadPoints(from, tip, Math.min(size, most / ARROW_REACH));
  return [a, tip, b];
}

/**
 * A crow's foot, at most `size` long and within `share` of the line. On an elbow it also keeps to
 * the `clear` part before the first turn; where that is too short to read it, it is drawn straight
 * on past the turn, as an arrowhead is.
 */
function crowsFoot(
  head: LineHead,
  points: readonly Point[],
  from: Point,
  size: number,
  share: number,
  clear: number | null,
  edge: number | undefined,
): HeadStroke[] {
  const tip = points[0] as Point;
  const most = share / MANY_BAR;
  const length = Math.min(size, most, Math.max(LEAST, (clear ?? Infinity) / MANY_BAR));
  const past = clear !== null && length * MANY_BAR > clear;
  const way = past ? [tip, ahead(tip, from, length * 2)] : points;
  const half = length * HALF_WIDTH;
  if (head === 'one') return [bar(way, length * ONE_BAR, half)];
  // The toes are level with the tip, on the block's edge; the foot opens from a point on the line.
  const [a, b] = toes(tip, from, half, edge);
  const foot: HeadStroke = [a, along(way, length).point, b];
  return head === 'many' ? [foot] : [foot, bar(way, length * MANY_BAR, half)];
}

/** The outer toes: square to the line, or along the edge (`edge` degrees) the tip stands on. */
function toes(tip: Point, from: Point, half: number, edge: number | undefined): [Point, Point] {
  const square = across(tip, from, half);
  if (edge === undefined) return square;
  const [a] = square;
  const level = Math.atan2(a.y - tip.y, a.x - tip.x);
  // How far the edge is turned from square, within a quarter turn either way.
  const turn = (edge * Math.PI) / 180 - level;
  const off = turn - Math.round(turn / Math.PI) * Math.PI;
  const most = ((90 - FLATTEST) * Math.PI) / 180;
  const angle = level + Math.max(-most, Math.min(most, off));
  const x = Math.cos(angle) * half;
  const y = Math.sin(angle) * half;
  return [
    { x: tip.x + x, y: tip.y + y },
    { x: tip.x - x, y: tip.y - y },
  ];
}

/** The point `distance` from `p` towards `q`. */
function ahead(p: Point, q: Point, distance: number): Point {
  const d = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  return { x: p.x + ((q.x - p.x) / d) * distance, y: p.y + ((q.y - p.y) / d) * distance };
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

/**
 * How far an elbow with these corners runs straight from its first point, up to where its first
 * turn begins to round. Corners it goes straight through do not count, nor legs under 1 px.
 */
function straightRun(corners: readonly Point[]): number {
  let run = 0;
  let last = 0;
  let way: Point | null = null;
  let p = corners[0] as Point;
  for (const q of corners.slice(1)) {
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < 1) continue;
    const next = { x: (q.x - p.x) / d, y: (q.y - p.y) / d };
    if (way && way.x * next.x + way.y * next.y < 0.999) {
      return run - Math.min(ELBOW_RADIUS, last / 2, d / 2);
    }
    run += d;
    last = d;
    way = next;
    p = q;
  }
  return run;
}
