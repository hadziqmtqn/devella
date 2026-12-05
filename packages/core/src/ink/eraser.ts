// What the stroke eraser touches. It takes whole strokes (spec, "Penghapus": "Menghapus coretan per
// goresan"): pen strokes, highlighter strokes and washi tape, never other blocks. The pointer's path
// is tested segment by segment, from where it was to where it is, so a fast swipe cannot jump over
// a thin stroke. Uses the spatial index (spec, "Indeks spasial"), so only ink near the path is
// tested. Pure.

import { distanceToSegment, type Point, segmentsDistance } from '../model/geometry';
import type {
  Document,
  Element,
  HighlightElement,
  StrokeElement,
  TapeElement,
} from '../model/types';
import type { SpatialIndex } from '../render/spatial';
import { elementsById, originOf } from '../selection/hit';
import type { Frozen } from '../store';

/** How far from the pointer the eraser reaches, screen px. */
export const ERASER_PX = 8;

export type InkElement = StrokeElement | HighlightElement | TapeElement;

/** Whether `el` is ink the eraser takes: a pen stroke, a highlighter stroke or washi tape. */
export function isInk(el: Frozen<Element>): el is Frozen<InkElement> {
  return el.type === 'stroke' || el.type === 'highlight' || el.type === 'tape';
}

/**
 * Whether the pointer's path from `from` to `to` (world coordinates) comes within `reach` of the
 * line `el` is drawn along, counting half its width. `origin`: where its sheet is drawn.
 */
export function inkTouches(
  el: Frozen<InkElement>,
  origin: Point | undefined,
  from: Point,
  to: Point,
  reach: number,
): boolean {
  const ox = el.x + (origin?.x ?? 0);
  const oy = el.y + (origin?.y ?? 0);
  const limit = el.size / 2 + reach;
  const points = el.points as readonly (readonly number[])[];
  const pt = (i: number): Point => ({
    x: ox + (points[i]?.[0] ?? 0),
    y: oy + (points[i]?.[1] ?? 0),
  });
  if (points.length === 1) return distanceToSegment(pt(0), from, to) <= limit;
  let a = pt(0);
  for (let i = 1; i < points.length; i++) {
    const b = pt(i);
    if (segmentsDistance(from, to, a, b) <= limit) return true;
    a = b;
  }
  return false;
}

/**
 * Ids of the unlocked ink the pointer's path from `from` to `to` touches, within `reach` world
 * units. `index` must be in step with `doc`.
 */
export function inkUnder(
  doc: Frozen<Document>,
  index: SpatialIndex,
  from: Point,
  to: Point,
  reach: number,
): string[] {
  const x = Math.min(from.x, to.x) - reach;
  const y = Math.min(from.y, to.y) - reach;
  const near = index.search({
    x,
    y,
    width: Math.abs(to.x - from.x) + 2 * reach,
    height: Math.abs(to.y - from.y) + 2 * reach,
  });
  if (near.size === 0) return [];
  const byId = elementsById(doc);
  const hits: string[] = [];
  for (const id of near) {
    const el = byId.get(id);
    if (!el || el.locked || !isInk(el)) continue;
    if (inkTouches(el, originOf(doc, el), from, to, reach)) hits.push(id);
  }
  return hits;
}
