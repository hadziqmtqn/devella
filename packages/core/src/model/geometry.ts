// Where elements are: boxes, rotation and points. One home for the geometry that hit testing,
// selection, snapping, culling and the placeholder renderer share. Runs without a DOM.

import { imageBox } from '../image/layout';
import { lineBox } from '../lines/box';
import type { Frozen } from '../store/freeze';
import { tableBox } from '../table/layout';
import { noteBox, textBox } from '../text/blocks';
import { todoBox } from '../todo/layout';
import type { Element, ElementType, ShapeElement } from './types';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Bounding box of `box` turned `degrees` around its centre. */
export function rotatedBounds(box: Box, degrees: number): Box {
  if (!degrees) return box;
  const a = (degrees * Math.PI) / 180;
  const cos = Math.abs(Math.cos(a));
  const sin = Math.abs(Math.sin(a));
  const width = box.width * cos + box.height * sin;
  const height = box.width * sin + box.height * cos;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}

export function contains(box: Box, x: number, y: number, margin = 0): boolean {
  return (
    x >= box.x - margin &&
    x <= box.x + box.width + margin &&
    y >= box.y - margin &&
    y <= box.y + box.height + margin
  );
}

/** Whether two boxes overlap or touch. */
export function intersects(a: Box, b: Box): boolean {
  return (
    a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height
  );
}

/** Whether `inner` lies wholly inside `outer`. */
export function coversBox(outer: Box, inner: Box): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

/** `box` grown by `dx` on the left and right and `dy` above and below. */
export function growBox(box: Box, dx: number, dy: number): Box {
  return { x: box.x - dx, y: box.y - dy, width: box.width + 2 * dx, height: box.height + 2 * dy };
}

/** The smallest box around all of `boxes`, or null for none. */
export function unionBox(boxes: Iterable<Box>): Box | null {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const b of boxes) {
    x1 = Math.min(x1, b.x);
    y1 = Math.min(y1, b.y);
    x2 = Math.max(x2, b.x + b.width);
    y2 = Math.max(y2, b.y + b.height);
  }
  return x1 === Infinity ? null : { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

export function centerOf(box: Box): Point {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** `p` turned `degrees` (clockwise on screen, as SVG's `rotate`) around `c`. */
export function rotatePoint(p: Point, c: Point, degrees: number): Point {
  if (!degrees) return p;
  const a = (degrees * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

/** An angle in degrees brought into −180..180, where the document keeps `rotation`. */
export function normalizeAngle(degrees: number): number {
  const v = ((((degrees + 180) % 360) + 360) % 360) - 180;
  const rounded = Math.round(v * 100) / 100;
  return Math.abs(rounded) < 0.01 ? 0 : rounded;
}

/** Lines and arrows: shapes that run from one end to the other instead of filling a box. */
export function isLine(el: Frozen<Element>): el is Frozen<ShapeElement> {
  return el.type === 'shape' && (el.shape === 'line' || el.shape === 'arrow');
}

// Blocks turn around their centre; lines, ink, highlights and tape store their own geometry.
const ROTATABLE = new Set<ElementType>(['text', 'note', 'todo', 'table', 'sticker', 'image']);

/** Whether `el` can be turned around its centre (its type keeps a `rotation`). */
export function canRotate(el: Frozen<Element>): boolean {
  if (el.type === 'shape') return !isLine(el);
  return ROTATABLE.has(el.type);
}

/** The angle `el` is drawn at: its `rotation`, or 0 for types that do not turn. */
export function rotationOf(el: Frozen<Element>): number {
  return canRotate(el) ? el.rotation || 0 : 0;
}

/** Whether `el` turns around its centre by `el.rotation`. */
export function rotates(el: Frozen<Element>): boolean {
  return rotationOf(el) !== 0;
}

type Measure<T extends Element> = (element: Frozen<T>) => Box;

/**
 * Measured boxes per element type, before rotation and in the parent's coordinates. Block
 * renderers that measure their content (text wraps, a table's rows) add an entry; a type
 * without one uses `roughBox`.
 */
export const elementBoxes: { [K in ElementType]?: Measure<Extract<Element, { type: K }>> } = {
  text: textBox,
  note: noteBox,
  todo: todoBox,
  table: tableBox,
  image: imageBox,
};

/**
 * The laid-out size of a block that measures its content (text, notes, to-do lists, tables), for
 * `loadDocument`'s `measure` option: v1 lines attach to blocks by it. Null for other types.
 */
export function measureBlock(el: Element): { width: number; height: number } | null {
  const measure = elementBoxes[el.type] as Measure<Element> | undefined;
  if (!measure) return null;
  const box = measure(el as Frozen<Element>);
  return { width: box.width, height: box.height };
}

/**
 * A rough box for an element before rotation, from its stored fields alone: what the
 * placeholder draws. Real renderers measure text; this only has to be close.
 */
export function roughBox(el: Frozen<Element>): Box {
  switch (el.type) {
    case 'text': {
      const lines = el.text.split('\n').length;
      return {
        x: el.x,
        y: el.y,
        width: el.width,
        height: lines * el.style.fontSize * el.style.lineHeight,
      };
    }
    case 'note':
      return { x: el.x, y: el.y, width: el.width, height: el.minHeight };
    case 'todo': {
      const line = el.style.fontSize * el.style.lineHeight;
      return { x: el.x, y: el.y, width: el.width, height: (el.items.length + 1) * line + 24 };
    }
    case 'table': {
      const row = el.style.fontSize * el.style.lineHeight + 12;
      const width = el.colWidths.reduce((sum, w) => sum + w, 0);
      return { x: el.x, y: el.y, width, height: el.cells.length * row };
    }
    case 'shape':
      return {
        x: Math.min(el.x, el.x + el.width),
        y: Math.min(el.y, el.y + el.height),
        width: Math.abs(el.width),
        height: Math.abs(el.height),
      };
    case 'sticker':
    case 'image':
      return { x: el.x, y: el.y, width: el.width, height: el.height };
    default: {
      // Points are relative to the element's x, y.
      const xs = el.points.map((p) => p[0]);
      const ys = el.points.map((p) => p[1]);
      const pad = el.size / 2;
      const x1 = Math.min(...xs) - pad;
      const y1 = Math.min(...ys) - pad;
      return {
        x: el.x + x1,
        y: el.y + y1,
        width: Math.max(...xs) + pad - x1,
        height: Math.max(...ys) + pad - y1,
      };
    }
  }
}

/** An element's box before rotation, in its parent's coordinates (the sheet's, or the canvas'). */
export function localBox(el: Frozen<Element>): Box {
  // A line's box takes in its curve, arrowhead and label. (Not in `elementBoxes`: other shapes
  // are not measured, and the view redraws measured types when text is measured again.)
  if (isLine(el)) return lineBox(el);
  const measure = elementBoxes[el.type] as Measure<Element> | undefined;
  return measure ? measure(el) : roughBox(el);
}

/** Where an element's parent is drawn: a sheet's drawn corner (`sheetOrigins`), or 0, 0. */
export type Origin = Point | undefined;

/**
 * Where `el` sits in world coordinates: its bounding box after rotation, moved to where its sheet
 * is drawn. Used for culling, box selection, snapping and export.
 */
export function worldBox(el: Frozen<Element>, origin: Origin): Box {
  const box = rotatedBounds(localBox(el), rotationOf(el));
  return { ...box, x: box.x + (origin?.x ?? 0), y: box.y + (origin?.y ?? 0) };
}

/**
 * A world point in `el`'s own frame: its parent's coordinates with the element's rotation
 * undone, so a turned block can be tested against its unrotated box.
 */
export function toLocal(el: Frozen<Element>, origin: Origin, world: Point): Point {
  const p = { x: world.x - (origin?.x ?? 0), y: world.y - (origin?.y ?? 0) };
  const r = rotationOf(el);
  return r ? rotatePoint(p, centerOf(localBox(el)), -r) : p;
}

/** A point in `el`'s own frame (see `toLocal`) back in world coordinates. */
export function toWorld(el: Frozen<Element>, origin: Origin, local: Point): Point {
  const r = rotationOf(el);
  const p = r ? rotatePoint(local, centerOf(localBox(el)), r) : local;
  return { x: p.x + (origin?.x ?? 0), y: p.y + (origin?.y ?? 0) };
}

/** The four corners of `el`'s box grown by `pad`, as drawn: turned, in world coordinates. */
export function cornersOf(el: Frozen<Element>, origin: Origin, pad = 0): Point[] {
  const b = localBox(el);
  const x1 = b.x - pad;
  const y1 = b.y - pad;
  const x2 = b.x + b.width + pad;
  const y2 = b.y + b.height + pad;
  return [
    { x: x1, y: y1 },
    { x: x2, y: y1 },
    { x: x2, y: y2 },
    { x: x1, y: y2 },
  ].map((p) => toWorld(el, origin, p));
}

/** Distance from `p` to the segment from `a` to `b`. */
export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

const turn = (o: Point, p: Point, q: Point) =>
  (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
const opposite = (u: number, v: number) => (u > 0 && v < 0) || (u < 0 && v > 0);

/** Distance between the segment from `a` to `b` and the one from `c` to `d`; 0 where they cross. */
export function segmentsDistance(a: Point, b: Point, c: Point, d: Point): number {
  if (opposite(turn(a, b, c), turn(a, b, d)) && opposite(turn(c, d, a), turn(c, d, b))) return 0;
  return Math.min(
    distanceToSegment(a, c, d),
    distanceToSegment(b, c, d),
    distanceToSegment(c, a, b),
    distanceToSegment(d, a, b),
  );
}
