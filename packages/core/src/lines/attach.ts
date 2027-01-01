// Where an attached line's ends are: on the true edge of the blocks they attach to (turned blocks
// too: the edge is found in the block's own frame), on the side of a table row that faces the
// other end, or where an elbow or S-curve leaves its block along one axis. A port of the
// prototype's `syncBindings`, in world coordinates. Used whenever a change touches a line or its
// blocks (sync.ts) and whenever a line is drawn (render.ts), so the ends follow their blocks.

import type { Binding, Element, ShapeElement } from '../model';
import {
  type Box,
  centerOf,
  isLine,
  localBox,
  type Origin,
  type Point,
  rotationOf,
  toLocal,
  toWorld,
  worldBox,
} from '../model/geometry';
import { isBoxShape, outlineDirection, outlineExit } from '../shapes/geometry';
import type { Frozen } from '../store';
import { tableLayout } from '../table/layout';
import { hasToes, isCrowsFoot, lineHeads } from './heads';
import { type Axis, curveControl } from './route';

/**
 * Space between a block's edge and the end of a line attached to it, px (the prototype's). An end
 * with a crow's foot has none.
 */
export const BIND_GAP = 6;

/** What resolving a line's ends looks up: other elements and where their sheets are drawn. */
export interface LineScene {
  element(id: string): Frozen<Element> | undefined;
  /** Where a sheet is drawn (see `sheetOrigins`); undefined for the canvas (null). */
  origin(parentId: string | null): Origin;
}

/** Blocks a line end can attach to: shapes that are not lines, text, notes, to-dos, tables, images. */
export function canBind(el: Frozen<Element> | undefined | null): el is Frozen<Element> {
  if (!el) return false;
  if (el.type === 'shape') return !isLine(el);
  return (
    el.type === 'text' ||
    el.type === 'note' ||
    el.type === 'todo' ||
    el.type === 'table' ||
    el.type === 'image'
  );
}

/** The row `binding` ties to on `el`, or null: only on a table that is not turned. */
export function boundRow(binding: Binding | undefined, el: Frozen<Element>): number | null {
  const row = binding?.row;
  if (row === undefined || el.type !== 'table' || rotationOf(el) !== 0) return null;
  return Number.isInteger(row) && row >= 0 && row < el.cells.length ? row : null;
}

interface Bound {
  el: Frozen<Element>;
  origin: Origin;
  /** Bounding box as drawn, in world coordinates. */
  box: Box;
  center: Point;
  row: number | null;
  /** Space between its edge and the line's end, px. */
  gap: number;
}

function bound(binding: Binding | undefined, scene: LineScene, gap: number): Bound | null {
  if (!binding) return null;
  const el = scene.element(binding.elementId);
  if (!canBind(el)) return null;
  const origin = scene.origin(el.parentId);
  const box = worldBox(el, origin);
  return { el, origin, box, center: centerOf(box), row: boundRow(binding, el), gap };
}

/**
 * Where a ray from the block's centre towards world point `toward` leaves its outline, `gap` px
 * out: the ellipse or diamond of a shape, the box of anything else. Worked out in the block's own
 * frame and turned back, so a turned block's true edge is used, not its bounding box.
 */
export function edgePoint(
  el: Frozen<Element>,
  origin: Origin,
  toward: Point,
  gap: number = BIND_GAP,
): Point {
  const kind = isBoxShape(el) ? el.shape : 'rect';
  const local = outlineExit(localBox(el), kind, toLocal(el, origin, toward), gap);
  return toWorld(el, origin, local);
}

/** Where a line leaves `b` along `axis`, in direction `dir` (±1): the edge straight out from its centre. */
function axisPoint(b: Bound, axis: Axis, dir: number): Point {
  const toward =
    axis === 'x' ? { x: b.center.x + dir, y: b.center.y } : { x: b.center.x, y: b.center.y + dir };
  return edgePoint(b.el, b.origin, toward, b.gap);
}

/**
 * Where a line tied to `row` of table `b` leaves it: the middle of the row's left or right side,
 * whichever faces world x `towardX`, `gap` px out.
 */
export function rowPoint(b: Bound, row: number, towardX: number): Point {
  const el = b.el;
  if (el.type !== 'table') return b.center;
  const layout = tableLayout(el);
  const ox = b.origin?.x ?? 0;
  const oy = b.origin?.y ?? 0;
  const y = oy + el.y + ((layout.rowY[row] ?? 0) + (layout.rowY[row + 1] ?? 0)) / 2;
  const x1 = ox + el.x;
  const x2 = x1 + layout.width;
  return towardX >= (x1 + x2) / 2 ? { x: x2 + b.gap, y } : { x: x1 - b.gap, y };
}

/** Which way the edge of `b` runs at world point `p` on it, in degrees (0 up to 180). */
function edgeAngle(b: Bound, p: Point): number {
  const kind = isBoxShape(b.el) ? b.el.shape : 'rect';
  const at = toLocal(b.el, b.origin, p);
  const d = outlineDirection(localBox(b.el), kind, at);
  // Turned with the block: the difference of two points along the edge.
  const from = toWorld(b.el, b.origin, at);
  const to = toWorld(b.el, b.origin, { x: at.x + d.x, y: at.y + d.y });
  const degrees = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
  return round((degrees + 360) % 180) % 180;
}

/** A line's ends in world coordinates, and the axis an attached elbow or S-curve leaves along. */
export interface ResolvedEnds {
  start: Point;
  end: Point;
  axis?: Axis;
  /** Which way the edge runs under an end whose head has toes, in degrees. */
  startEdge?: number;
  endEdge?: number;
}

/**
 * Where the ends of `line` are, worked out from the blocks they attach to; null when neither end
 * is attached (to a block that is there and takes lines), so the stored ends stand.
 */
export function resolveEnds(line: Frozen<ShapeElement>, scene: LineScene): ResolvedEnds | null {
  // A crow's foot stands on the block's edge; any other end stays a little off it.
  const heads = lineHeads(line);
  const A = bound(line.startBinding, scene, isCrowsFoot(heads.start) ? 0 : BIND_GAP);
  const B = bound(line.endBinding, scene, isCrowsFoot(heads.end) ? 0 : BIND_GAP);
  if (!A && !B) return null;
  const o = scene.origin(line.parentId);
  let s: Point = { x: (o?.x ?? 0) + line.x, y: (o?.y ?? 0) + line.y };
  let t: Point = { x: s.x + line.width, y: s.y + line.height };
  let axis: Axis | undefined;
  const sideways = line.route === 'elbow' || line.route === 'smooth';

  if (sideways) {
    // Leave and arrive along the axis with the wider gap between the blocks, from facing sides.
    const pa = A?.center ?? s;
    const pb = B?.center ?? t;
    const gx = Math.abs(pb.x - pa.x) - ((A?.box.width ?? 0) + (B?.box.width ?? 0)) / 2;
    const gy = Math.abs(pb.y - pa.y) - ((A?.box.height ?? 0) + (B?.box.height ?? 0)) / 2;
    axis = gx >= gy ? 'x' : 'y';
    const dir = Math.sign(axis === 'x' ? pb.x - pa.x : pb.y - pa.y) || 1;
    if (A) s = axisPoint(A, axis, dir);
    if (B) t = axisPoint(B, axis, -dir);
  } else {
    // Each end on its block's edge, aimed at the other block's centre (or the free end).
    const towardB = B?.center ?? t;
    const towardA = A?.center ?? s;
    if (A) s = edgePoint(A.el, A.origin, towardB, A.gap);
    if (B) t = edgePoint(B.el, B.origin, towardA, B.gap);
    if (line.route === 'curve' && line.bend) {
      // Aim both ends at the control point, so the curve leaves each block cleanly.
      const c = curveControl(s, t, line.bend);
      if (A) s = edgePoint(A.el, A.origin, c, A.gap);
      if (B) t = edgePoint(B.el, B.origin, c, B.gap);
    }
  }

  const rowA = A?.row ?? null;
  const rowB = B?.row ?? null;
  if (rowA !== null || rowB !== null) {
    // Tied rows: leave from the side of the row that faces the other end, horizontally. Against
    // another tied row the other table's middle decides, so the two sides face each other.
    const refB = (B?.center ?? t).x;
    const refA = (A?.center ?? s).x;
    if (A && rowA !== null) s = rowPoint(A, rowA, refB);
    if (B && rowB !== null) t = rowPoint(B, rowB, refA);
    // A block at the other end faces the row: aimed at it, or for an elbow or S-curve, which
    // now runs along x, on its side towards the row.
    if (A && rowA === null && B && rowB !== null) s = facing(A, t, sideways);
    if (B && rowB === null && A && rowA !== null) t = facing(B, s, sideways);
    if (sideways) axis = 'x';
  }
  return {
    start: s,
    end: t,
    axis,
    startEdge: A && hasToes(heads.start) ? edgeAngle(A, s) : undefined,
    endEdge: B && hasToes(heads.end) ? edgeAngle(B, t) : undefined,
  };
}

// Where a line from `b` towards `p` (a tied row's end) leaves it.
function facing(b: Bound, p: Point, sideways: boolean): Point {
  return sideways
    ? axisPoint(b, 'x', Math.sign(p.x - b.center.x) || 1)
    : edgePoint(b.el, b.origin, p, b.gap);
}

const round = (n: number) => Math.round(n * 100) / 100;

/** The stored fields an attached line should have: its ends in its parent's coordinates. */
export interface LinePlacement {
  x: number;
  y: number;
  width: number;
  height: number;
  axis?: Axis;
  startEdge?: number;
  endEdge?: number;
}

/**
 * Where `line` should be, from the blocks it attaches to (rounded to 0.01 px); null when no end
 * is attached, so its stored ends stand.
 */
export function placeLine(line: Frozen<ShapeElement>, scene: LineScene): LinePlacement | null {
  const ends = resolveEnds(line, scene);
  if (!ends) return null;
  const o = scene.origin(line.parentId);
  const x = round(ends.start.x - (o?.x ?? 0));
  const y = round(ends.start.y - (o?.y ?? 0));
  const place: LinePlacement = {
    x,
    y,
    width: round(ends.end.x - (o?.x ?? 0) - x),
    height: round(ends.end.y - (o?.y ?? 0) - y),
  };
  if (ends.axis) place.axis = ends.axis;
  if (ends.startEdge !== undefined) place.startEdge = ends.startEdge;
  if (ends.endEdge !== undefined) place.endEdge = ends.endEdge;
  return place;
}

/** Whether `line` already stands where `place` says. */
export function isPlaced(line: Frozen<ShapeElement>, place: LinePlacement): boolean {
  return (
    line.x === place.x &&
    line.y === place.y &&
    line.width === place.width &&
    line.height === place.height &&
    line.axis === place.axis &&
    line.startEdge === place.startEdge &&
    line.endEdge === place.endEdge
  );
}

/** `line` where its blocks put it: the same object when it already stands there. */
export function placedLine(line: Frozen<ShapeElement>, scene: LineScene): Frozen<ShapeElement> {
  const place = placeLine(line, scene);
  if (!place || isPlaced(line, place)) return line;
  const { axis: _axis, startEdge: _start, endEdge: _end, ...rest } = line;
  return { ...rest, ...place } as Frozen<ShapeElement>;
}
