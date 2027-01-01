// Where a shape's outline and label are: hit tests on the real outline (an ellipse or a diamond
// is not its bounding box), the area a label wraps in, and where a line from the centre leaves
// the outline (for lines attached to shapes, #15). In the shape's parent coordinates, before
// rotation, as `localBox`; no DOM.

import type { Element, ShapeElement } from '../model';
import { type Box, distanceToSegment, localBox, type Point } from '../model/geometry';
import type { Frozen } from '../store';
import { insidePolygon, outlinePolygon } from './outline';
import { type BoxShapeKind, geometryOf } from './paths';

export type BoxShape = Frozen<ShapeElement> & { shape: BoxShapeKind };

/** The shape kinds `setTool` and the shape tools make. */
export const BOX_SHAPES: readonly BoxShapeKind[] = Object.freeze(['rect', 'ellipse', 'diamond']);

/** Whether `kind` is a rectangle, ellipse or diamond. */
export function isBoxShapeKind(kind: unknown): kind is BoxShapeKind {
  return kind === 'rect' || kind === 'ellipse' || kind === 'diamond';
}

/** Rectangles, ellipses and diamonds: shapes that enclose an area and can hold a label. */
export function isBoxShape(el: Frozen<Element> | undefined | null): el is BoxShape {
  return el?.type === 'shape' && isBoxShapeKind(el.shape);
}

/**
 * Where a shape's label wraps: inside the outline with some room. A rectangle keeps 14 px at
 * the sides and 10 at the top and bottom; an ellipse and a diamond keep the box their sides
 * enclose (15% and 24% in from each edge).
 */
export function labelArea(el: BoxShape): Box {
  const b = localBox(el);
  if (el.shape === 'rect') {
    return {
      x: b.x + 14,
      y: b.y + 10,
      width: Math.max(12, b.width - 28),
      height: Math.max(12, b.height - 20),
    };
  }
  const k = el.shape === 'ellipse' ? 0.15 : 0.24;
  return {
    x: b.x + b.width * k,
    y: b.y + b.height * k,
    width: Math.max(12, b.width * (1 - 2 * k)),
    height: Math.max(12, b.height * (1 - 2 * k)),
  };
}

/** The outline as a convex polygon, in the parent's coordinates (an ellipse as 36 points). */
export function shapeOutline(el: BoxShape): Point[] {
  const b = localBox(el);
  return outlinePolygon(geometryOf(el)).map(([x, y]) => ({ x: b.x + x, y: b.y + y }));
}

/**
 * Whether `p` (in the parent's coordinates, rotation undone: see `toLocal`) is inside the shape
 * or within `tolerance` of its outline.
 */
export function hitsShape(el: BoxShape, p: Point, tolerance: number): boolean {
  const b = localBox(el);
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  if (el.shape === 'ellipse') {
    const rx = b.width / 2 + tolerance;
    const ry = b.height / 2 + tolerance;
    return ((p.x - cx) / rx) ** 2 + ((p.y - cy) / ry) ** 2 <= 1;
  }
  if (el.shape === 'rect') {
    return (
      p.x >= b.x - tolerance &&
      p.x <= b.x + b.width + tolerance &&
      p.y >= b.y - tolerance &&
      p.y <= b.y + b.height + tolerance
    );
  }
  const poly = shapeOutline(el);
  if (
    insidePolygon(
      poly.map((q) => [q.x, q.y]),
      p.x,
      p.y,
    )
  ) {
    return true;
  }
  return poly.some(
    (a, i) => distanceToSegment(p, a, poly[(i + 1) % poly.length] as Point) <= tolerance,
  );
}

/** The outlines a line end can stop at: a box shape's own, or a rectangle for every other block. */
export type OutlineKind = BoxShapeKind;

/**
 * Where a ray from the centre of `box` towards `toward` leaves the outline of `kind` drawn in
 * that box, grown by `gap` on every side. The centre itself when `toward` is the centre.
 */
export function outlineExit(box: Box, kind: OutlineKind, toward: Point, gap = 0): Point {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const dx = toward.x - cx;
  const dy = toward.y - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const a = Math.max(0.5, box.width / 2) + gap;
  const h = Math.max(0.5, box.height / 2) + gap;
  const t =
    kind === 'ellipse'
      ? 1 / Math.sqrt((dx * dx) / (a * a) + (dy * dy) / (h * h))
      : kind === 'diamond'
        ? 1 / (Math.abs(dx) / a + Math.abs(dy) / h)
        : 1 / Math.max(Math.abs(dx) / a, Math.abs(dy) / h);
  return { x: cx + dx * t, y: cy + dy * t };
}

/**
 * Which way the outline of `kind` drawn in `box` runs at `p`, a point on it: a side's direction,
 * an ellipse's tangent. A diamond's corner counts as flat.
 */
export function outlineDirection(box: Box, kind: OutlineKind, p: Point): Point {
  const a = Math.max(0.5, box.width / 2);
  const h = Math.max(0.5, box.height / 2);
  const u = (p.x - (box.x + box.width / 2)) / a;
  const v = (p.y - (box.y + box.height / 2)) / h;
  if (kind === 'ellipse') return { x: -v / h, y: u / a };
  if (kind === 'diamond') {
    const side = (n: number) => (Math.abs(n) < 0.01 ? 0 : Math.sign(n));
    return { x: -side(v) / h, y: side(u) / a };
  }
  return Math.abs(u) >= Math.abs(v) ? { x: 0, y: 1 } : { x: 1, y: 0 };
}

/**
 * Where a ray from the shape's centre towards `toward` crosses its outline (grown by `gap`), in
 * the parent's coordinates before rotation. The centre itself when `toward` is the centre.
 */
export function outlinePoint(el: BoxShape, toward: Point, gap = 0): Point {
  return outlineExit(localBox(el), el.shape, toward, gap);
}
