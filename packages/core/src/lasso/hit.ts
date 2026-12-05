// What a lasso takes (spec, "Pena, lasso, dan transformasi grup"): pen strokes, highlights, washi
// tape and lines when about 60% of their points are inside the loop, any other block when its
// centre is. The loop is closed from its last point back to its first. Candidates come from the
// spatial index, so only elements near the loop are tested. Pure; world coordinates throughout.

import { linePolyline } from '../lines/route';
import type { Document, Element } from '../model';
import { type Box, centerOf, isLine, type Point, worldBox } from '../model/geometry';
import type { SpatialIndex } from '../render/spatial';
import { withGroups } from '../selection/commands';
import { originOf } from '../selection/hit';
import type { Frozen } from '../store';

/** Share of an ink stroke's or line's points that must be inside the loop. */
export const LASSO_SHARE = 0.6;
/** Points a line or a two-point tape strip is measured at, spread evenly along it. */
const SAMPLES = 16;

/** Whether `p` is inside polygon `poly` (even-odd rule; the last point joins the first). */
export function pointInPolygon(p: Point, poly: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i] as Point;
    const b = poly[j] as Point;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

/** The share (0..1) of `points` inside `poly`. */
export function shareInside(points: readonly Point[], poly: readonly Point[]): number {
  if (points.length === 0) return 0;
  let n = 0;
  for (const p of points) if (pointInPolygon(p, poly)) n++;
  return n / points.length;
}

/** `points` spread evenly by length into `count` points, both ends kept. */
export function resample(points: readonly Point[], count: number): Point[] {
  if (points.length < 2) return [...points];
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    lengths.push((lengths[i - 1] as number) + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = lengths[lengths.length - 1] as number;
  if (total === 0) return [points[0] as Point];
  const out: Point[] = [];
  let seg = 1;
  for (let k = 0; k < count; k++) {
    const d = (total * k) / (count - 1);
    while (seg < points.length - 1 && (lengths[seg] as number) < d) seg++;
    const a = points[seg - 1] as Point;
    const b = points[seg] as Point;
    const l0 = lengths[seg - 1] as number;
    const span = (lengths[seg] as number) - l0;
    const t = span ? (d - l0) / span : 0;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

/**
 * The points the 60% rule counts for `el`, in world coordinates, or null for a block (which a
 * lasso takes by its centre). A pen or highlighter stroke counts its own points; tape and lines,
 * which store only their ends, count points spread along them.
 */
export function measuredPoints(el: Frozen<Element>, origin: Point | undefined): Point[] | null {
  const ox = origin?.x ?? 0;
  const oy = origin?.y ?? 0;
  if (el.type === 'stroke' || el.type === 'highlight' || el.type === 'tape') {
    const pts = (el.points as readonly (readonly number[])[]).map((p) => ({
      x: ox + el.x + (p[0] ?? 0),
      y: oy + el.y + (p[1] ?? 0),
    }));
    return el.type === 'tape' || pts.length < 4 ? resample(pts, SAMPLES) : pts;
  }
  if (isLine(el)) {
    const path = linePolyline(el).map((p) => ({ x: ox + p.x, y: oy + p.y }));
    return resample(path, SAMPLES);
  }
  return null;
}

/** Whether a lasso along `poly` takes `el` (its group aside). */
export function lassoTakes(
  el: Frozen<Element>,
  origin: Point | undefined,
  poly: readonly Point[],
): boolean {
  const points = measuredPoints(el, origin);
  if (points) return shareInside(points, poly) >= LASSO_SHARE;
  return pointInPolygon(centerOf(worldBox(el, origin)), poly);
}

/** The bounding box of `poly`. */
function boundsOf(poly: readonly Point[]): Box {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const p of poly) {
    x1 = Math.min(x1, p.x);
    y1 = Math.min(y1, p.y);
    x2 = Math.max(x2, p.x);
    y2 = Math.max(y2, p.y);
  }
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

/**
 * Ids a lasso along `poly` (world coordinates) selects, with the rest of their groups, in
 * document order. `index` must be in step with `doc`.
 */
export function lassoSelect(
  doc: Frozen<Document>,
  index: SpatialIndex,
  poly: readonly Point[],
): string[] {
  if (poly.length < 3) return [];
  const near = index.search(boundsOf(poly));
  if (near.size === 0) return [];
  const out: string[] = [];
  for (const el of doc.elements) {
    if (near.has(el.id) && lassoTakes(el, originOf(doc, el), poly)) out.push(el.id);
  }
  return withGroups(doc.elements, out);
}
