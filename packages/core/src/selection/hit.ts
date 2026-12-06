// Which element is under the pointer, and which a selection box takes. Candidates come from the
// spatial index the view keeps for culling; the exact test runs in each block's unrotated frame.

import { hitsLine, LINE_REACH } from '../lines/hit';
import type { Document, Element } from '../model';
import {
  type Box,
  contains,
  distanceToSegment,
  isLine,
  localBox,
  type Point,
  toLocal,
  worldBox,
} from '../model/geometry';
import { type SheetOrigin, sheetOrigins } from '../pages';
import { sceneOrder } from '../render/scene';
import type { SpatialIndex } from '../render/spatial';
import { hitsShape, isBoxShape } from '../shapes/geometry';
import type { Frozen } from '../store';

const byIdCache = new WeakMap<object, Map<string, Frozen<Element>>>();

/** The document's elements by id, built once per elements list. */
export function elementsById(doc: Frozen<Document>): ReadonlyMap<string, Frozen<Element>> {
  let map = byIdCache.get(doc.elements);
  if (!map) {
    map = new Map(doc.elements.map((el) => [el.id, el]));
    byIdCache.set(doc.elements, map);
  }
  return map;
}

const rankCache = new WeakMap<object, { sheets: unknown; ranks: Map<string, number> }>();

/** Each element's place in drawing order: higher is drawn later, on top. */
export function drawRanks(doc: Frozen<Document>): ReadonlyMap<string, number> {
  const cached = rankCache.get(doc.elements);
  if (cached && cached.sheets === doc.sheets) return cached.ranks;
  const order = sceneOrder(doc);
  const ranks = new Map<string, number>();
  for (const { elements } of order.sheets) for (const el of elements) ranks.set(el.id, ranks.size);
  for (const el of order.loose) ranks.set(el.id, ranks.size);
  rankCache.set(doc.elements, { sheets: doc.sheets, ranks });
  return ranks;
}

/** Where `el`'s sheet is drawn, or undefined on the canvas (or when its sheet is gone). */
export function originOf(doc: Frozen<Document>, el: Frozen<Element>): SheetOrigin | undefined {
  return el.parentId === null ? undefined : sheetOrigins(doc).get(el.parentId);
}

function nearPolyline(
  points: readonly (readonly number[])[],
  at: Point,
  offset: Point,
  reach: number,
): boolean {
  const pt = (i: number) => ({
    x: offset.x + (points[i]?.[0] ?? 0),
    y: offset.y + (points[i]?.[1] ?? 0),
  });
  if (points.length === 1) return Math.hypot(at.x - pt(0).x, at.y - pt(0).y) <= reach;
  for (let i = 0; i < points.length - 1; i++) {
    if (distanceToSegment(at, pt(i), pt(i + 1)) <= reach) return true;
  }
  return false;
}

/** Whether world point `at` is on `el`, within `tolerance` world units. */
export function hitsElement(
  el: Frozen<Element>,
  origin: SheetOrigin | undefined,
  at: Point,
  tolerance: number,
): boolean {
  const p = toLocal(el, origin, at);
  if (isLine(el)) return hitsLine(el, p, tolerance);
  if (!contains(localBox(el), p.x, p.y, tolerance)) return false;
  // An ellipse or diamond is not its bounding box.
  if (isBoxShape(el)) return hitsShape(el, p, tolerance);
  if (el.type === 'stroke' || el.type === 'highlight' || el.type === 'tape') {
    return nearPolyline(el.points, p, el, el.size / 2 + tolerance);
  }
  return true;
}

/** The topmost element under world point `at`, or null. `index` must be in step with `doc`. */
export function hitTest(
  doc: Frozen<Document>,
  index: SpatialIndex,
  at: Point,
  tolerance: number,
): Frozen<Element> | null {
  for (const el of candidatesAt(doc, index, at, tolerance)) {
    if (hitsElement(el, originOf(doc, el), at, tolerance)) return el;
  }
  return null;
}

/** Every element under world point `at`, topmost first. `index` must be in step with `doc`. */
export function elementsAt(
  doc: Frozen<Document>,
  index: SpatialIndex,
  at: Point,
  tolerance: number,
): Frozen<Element>[] {
  return candidatesAt(doc, index, at, tolerance).filter((el) =>
    hitsElement(el, originOf(doc, el), at, tolerance),
  );
}

// The elements whose bounds come near `at`, topmost first.
function candidatesAt(
  doc: Frozen<Document>,
  index: SpatialIndex,
  at: Point,
  tolerance: number,
): Frozen<Element>[] {
  const reach = tolerance + LINE_REACH;
  const near = index.search({
    x: at.x - reach,
    y: at.y - reach,
    width: 2 * reach,
    height: 2 * reach,
  });
  if (near.size === 0) return [];
  const byId = elementsById(doc);
  const ranks = drawRanks(doc);
  return [...near]
    .map((id) => byId.get(id))
    .filter((el): el is Frozen<Element> => el !== undefined)
    .sort((a, b) => (ranks.get(b.id) ?? 0) - (ranks.get(a.id) ?? 0));
}

/**
 * Ids of elements a selection box takes: those whose world box (the bounding box of a turned
 * block) overlaps `box`, as the prototype's marquee. In document order.
 */
export function elementsInBox(doc: Frozen<Document>, index: SpatialIndex, box: Box): string[] {
  const near = index.search(box);
  if (near.size === 0) return [];
  const out: string[] = [];
  for (const el of doc.elements) {
    if (!near.has(el.id)) continue;
    const b = worldBox(el, originOf(doc, el));
    if (
      b.x < box.x + box.width &&
      b.x + b.width > box.x &&
      b.y < box.y + box.height &&
      b.y + b.height > box.y
    ) {
      out.push(el.id);
    }
  }
  return out;
}
