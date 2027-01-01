// Where a line or arrow runs between its two ends: straight, a curve pulled sideways by its bend,
// an elbow with right-angle turns, or an S-curve (smooth) that leaves and arrives flat. Pure maths
// in the line's parent coordinates, as the prototype's `lineGeom`; no DOM.

import type { LineRoute, ShapeElement } from '../model';
import type { Point } from '../model/geometry';

export type Axis = 'x' | 'y';

/** What a line's path depends on: its ends (from x, y to x + width, y + height) and route. */
export type LineShape = Pick<ShapeElement, 'x' | 'y' | 'width' | 'height'> &
  Partial<Pick<ShapeElement, 'route' | 'bend' | 'axis'>>;

interface Ends {
  start: Point;
  end: Point;
  /** Where the bend handle sits: on the path, half-way. */
  handle: Point;
}

export type LineGeometry =
  | (Ends & { route: 'straight' })
  /** A quadratic curve through `control`. */
  | (Ends & { route: 'curve'; control: Point })
  /** Corner points, both ends included. */
  | (Ends & { route: 'elbow'; points: Point[]; horizontal: boolean })
  /** A cubic curve through two control points. */
  | (Ends & { route: 'smooth'; controls: [Point, Point]; horizontal: boolean });

/** The routes a line can take. */
export const LINE_ROUTES: readonly LineRoute[] = Object.freeze([
  'straight',
  'curve',
  'elbow',
  'smooth',
]);

export function isLineRoute(route: unknown): route is LineRoute {
  return route === 'straight' || route === 'curve' || route === 'elbow' || route === 'smooth';
}

/** Whether an elbow or S-curve leaves along x: its `axis`, or else the longer direction. */
function leavesAlongX(el: LineShape): boolean {
  return el.axis ? el.axis === 'x' : Math.abs(el.width) >= Math.abs(el.height);
}

/**
 * Control points of an S-curve: 60% of the way along the main axis (at least 14 px), so it leaves
 * and arrives flat with a soft S between.
 */
export function smoothControls(a: Point, b: Point, horizontal: boolean): [Point, Point] {
  const d = horizontal ? b.x - a.x : b.y - a.y;
  const k = Math.sign(d || 1) * Math.max(Math.abs(d) * 0.6, 14);
  return horizontal
    ? [
        { x: a.x + k, y: a.y },
        { x: b.x - k, y: b.y },
      ]
    : [
        { x: a.x, y: a.y + k },
        { x: b.x, y: b.y - k },
      ];
}

/** The unit normal of the line from `a` to `b` (to its left on screen), for bends. */
export function normalOf(a: Point, b: Point): Point {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
}

/** Where a curve's control point is: `bend` × 2 off the middle, along the normal. */
export function curveControl(a: Point, b: Point, bend: number): Point {
  const n = normalOf(a, b);
  return { x: (a.x + b.x) / 2 + n.x * bend * 2, y: (a.y + b.y) / 2 + n.y * bend * 2 };
}

/** The path a line takes, in its parent's coordinates. */
export function lineGeometry(el: LineShape): LineGeometry {
  const start = { x: el.x, y: el.y };
  const end = { x: el.x + el.width, y: el.y + el.height };
  const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const bend = el.bend || 0;
  switch (el.route) {
    case 'curve': {
      const n = normalOf(start, end);
      return {
        route: 'curve',
        start,
        end,
        control: curveControl(start, end, bend),
        handle: { x: mid.x + n.x * bend, y: mid.y + n.y * bend },
      };
    }
    case 'smooth': {
      const horizontal = leavesAlongX(el);
      return {
        route: 'smooth',
        start,
        end,
        controls: smoothControls(start, end, horizontal),
        horizontal,
        handle: mid,
      };
    }
    case 'elbow': {
      const horizontal = leavesAlongX(el);
      const points = horizontal
        ? [start, { x: mid.x + bend, y: start.y }, { x: mid.x + bend, y: end.y }, end]
        : [start, { x: start.x, y: mid.y + bend }, { x: end.x, y: mid.y + bend }, end];
      const handle = horizontal ? { x: mid.x + bend, y: mid.y } : { x: mid.x, y: mid.y + bend };
      return { route: 'elbow', start, end, points, horizontal, handle };
    }
    default:
      return { route: 'straight', start, end, handle: mid };
  }
}

/** The path as a polyline: curves sampled finely enough for hit tests and the label's place. */
export function linePolyline(el: LineShape | LineGeometry): Point[] {
  const g = 'route' in el && 'start' in el ? el : lineGeometry(el);
  const { start: a, end: b } = g;
  switch (g.route) {
    case 'elbow':
      return g.points;
    case 'smooth': {
      const [c1, c2] = g.controls;
      const out: Point[] = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const u = 1 - t;
        const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t] as const;
        out.push({
          x: k[0] * a.x + k[1] * c1.x + k[2] * c2.x + k[3] * b.x,
          y: k[0] * a.y + k[1] * c1.y + k[2] * c2.y + k[3] * b.y,
        });
      }
      return out;
    }
    case 'curve': {
      const c = g.control;
      const out: Point[] = [];
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const u = 1 - t;
        out.push({
          x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
          y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
        });
      }
      return out;
    }
    default:
      return [a, b];
  }
}

/** The point half-way along a polyline (by length). */
export function halfway(points: readonly Point[]): Point {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += dist(points[i - 1], points[i]);
  let left = total / 2;
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1] as Point;
    const q = points[i] as Point;
    const d = dist(p, q);
    if (d >= left && d > 0) {
      const t = left / d;
      return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
    }
    left -= d;
  }
  return points[0] ?? { x: 0, y: 0 };
}

/** Where a line's label sits: half-way along the drawn path, for every route. */
export function lineMidpoint(el: LineShape): Point {
  return halfway(linePolyline(el));
}

/**
 * The bend a drag of the bend handle to `p` (parent coordinates) gives, from the line as the drag
 * started. A curve's bend is how far `p` is off the line along its normal; an elbow's is how far
 * its middle segment moves. Under `snap` it is 0; a straight line becomes a curve once it bends.
 */
export function bendFor(
  el: LineShape,
  p: Point,
  snap: number,
): { route: LineRoute; bend: number } | null {
  const route = el.route ?? 'straight';
  if (route === 'smooth') return null; // an S-curve has no bend handle
  const mid = { x: el.x + el.width / 2, y: el.y + el.height / 2 };
  if (route === 'elbow') {
    const along = leavesAlongX(el) ? p.x - mid.x : p.y - mid.y;
    return { route, bend: Math.abs(along) < snap ? 0 : along };
  }
  const n = normalOf({ x: el.x, y: el.y }, { x: el.x + el.width, y: el.y + el.height });
  let bend = (p.x - mid.x) * n.x + (p.y - mid.y) * n.y;
  if (Math.abs(bend) < snap) bend = 0;
  return { route: bend === 0 && route === 'straight' ? 'straight' : 'curve', bend };
}

/** The bend a curve gets while it is being drawn: a fifth of its length. */
export function drawingBend(width: number, height: number): number {
  return Math.hypot(width, height) * 0.2;
}

function dist(a: Point | undefined, b: Point | undefined): number {
  return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
}

/** Radius of an elbow's corners, px. */
export const ELBOW_RADIUS = 18;

/** Length of an arrowhead's sides: a quarter of the line, 9–20 px. */
export function headLength(lineLength: number): number {
  return Math.min(20, Math.max(9, lineLength * 0.25));
}

/** The point the path arrives at its end from: the direction an arrowhead points along. */
export function arrivalFrom(g: LineGeometry): Point {
  switch (g.route) {
    case 'curve':
      return g.control;
    case 'smooth':
      return g.controls[1];
    case 'elbow': {
      // The last corner that is not on the end itself.
      for (let k = g.points.length - 2; k > 0; k--) {
        const p = g.points[k] as Point;
        if (Math.hypot(g.end.x - p.x, g.end.y - p.y) >= 1) return p;
      }
      return g.start;
    }
    default:
      return g.start;
  }
}

/** The point the path leaves its start towards: `arrivalFrom` for the other end. */
export function departureTo(g: LineGeometry): Point {
  switch (g.route) {
    case 'curve':
      return g.control;
    case 'smooth':
      return g.controls[0];
    case 'elbow': {
      // The first corner that is not on the start itself.
      for (let k = 1; k < g.points.length - 1; k++) {
        const p = g.points[k] as Point;
        if (Math.hypot(g.start.x - p.x, g.start.y - p.y) >= 1) return p;
      }
      return g.end;
    }
    default:
      return g.end;
  }
}

/** The two outer points of an arrowhead at `tip`, coming from `from`: sides 0.5 rad off the line. */
export function arrowHeadPoints(from: Point, tip: Point, length: number): [Point, Point] {
  const d = Math.hypot(tip.x - from.x, tip.y - from.y) || 1;
  const tx = (tip.x - from.x) / d;
  const ty = (tip.y - from.y) / d;
  const c = Math.cos(0.5);
  const s = Math.sin(0.5);
  return [
    { x: tip.x - length * (tx * c - ty * s), y: tip.y - length * (tx * s + ty * c) },
    { x: tip.x - length * (tx * c + ty * s), y: tip.y - length * (-tx * s + ty * c) },
  ];
}
