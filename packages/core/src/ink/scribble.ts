// Scribbling out (spec, "Coret untuk menghapus"): a pen zig-zag that turns back on itself at least
// six times, drawn over other ink, erases the ink it covers and is not kept. Only pen strokes,
// highlighter strokes and washi tape are taken. The thresholds are the prototype's: the path is
// first simplified (2.5 screen px), steps under 2 screen px don't count as a turn, and the path
// must be at least 1.8 times its bounding box's diagonal, so a long wave is not a scribble. Ink
// counts as covered when two points along the scribble, 4 screen px apart, come within 4 screen
// px of it. Pure.

import type { Point } from '../model/geometry';
import type { Document } from '../model/types';
import type { SpatialIndex } from '../render/spatial';
import { elementsById, originOf } from '../selection/hit';
import type { Frozen } from '../store';
import { inkTouches, isInk } from './eraser';
import { simplify } from './simplify';

/** Turns back along either axis a scribble needs. */
export const SCRIBBLE_TURNS = 6;
/** A scribble's path is at least this many times its bounding box's diagonal. */
export const SCRIBBLE_LENGTH = 1.8;
/** Screen px: the simplify tolerance before turns are counted, ... */
export const SCRIBBLE_SIMPLIFY_PX = 2.5;
/** ... the smallest step along an axis that counts, ... */
export const SCRIBBLE_STEP_PX = 2;
/** ... how far apart the points tested along the scribble are, and how close they must come. */
export const SCRIBBLE_REACH_PX = 4;
/** Points along the scribble that must touch a stroke for it to be erased. */
export const SCRIBBLE_HITS = 2;

type Tuple = readonly number[];

/** Whether `points` (world `[x, y, …]`), drawn at `zoom`, zig-zag like a scribble. */
export function isScribble(points: readonly Tuple[], zoom: number): boolean {
  if (points.length < 10) return false;
  const P = simplify(points, SCRIBBLE_SIMPLIFY_PX / zoom);
  const min = SCRIBBLE_STEP_PX / zoom;
  const turns = [0, 0];
  const last = [0, 0];
  let length = 0;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i++) {
    const x = P[i]?.[0] ?? 0;
    const y = P[i]?.[1] ?? 0;
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
    if (i === 0) continue;
    const d = [x - (P[i - 1]?.[0] ?? 0), y - (P[i - 1]?.[1] ?? 0)] as const;
    length += Math.hypot(d[0], d[1]);
    for (const axis of [0, 1] as const) {
      if (Math.abs(d[axis]) < min) continue;
      const sign = Math.sign(d[axis]);
      if (last[axis] !== 0 && sign !== last[axis]) turns[axis] = (turns[axis] ?? 0) + 1;
      last[axis] = sign;
    }
  }
  if (Math.max(turns[0] ?? 0, turns[1] ?? 0) < SCRIBBLE_TURNS) return false;
  return length >= SCRIBBLE_LENGTH * Math.hypot(x1 - x0, y1 - y0);
}

/** `points` walked in steps of at most `step`, as world points. */
function walk(points: readonly Tuple[], step: number): Point[] {
  const out: Point[] = [];
  for (let i = 1; i < points.length; i++) {
    const ax = points[i - 1]?.[0] ?? 0;
    const ay = points[i - 1]?.[1] ?? 0;
    const bx = points[i]?.[0] ?? 0;
    const by = points[i]?.[1] ?? 0;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < n; k++)
      out.push({ x: ax + ((bx - ax) * k) / n, y: ay + ((by - ay) * k) / n });
  }
  const end = points.at(-1);
  if (end) out.push({ x: end[0] ?? 0, y: end[1] ?? 0 });
  return out;
}

/**
 * Ids of the unlocked ink a scribble along `points` (world `[x, y, …]`, drawn at `zoom`) covers,
 * or an empty list when it is no scribble or covers nothing. `index` must be in step with `doc`.
 */
export function scribbledInk(
  doc: Frozen<Document>,
  index: SpatialIndex,
  points: readonly Tuple[],
  zoom: number,
): string[] {
  if (!isScribble(points, zoom)) return [];
  const reach = SCRIBBLE_REACH_PX / zoom;
  const samples = walk(points, reach);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const s of samples) {
    x0 = Math.min(x0, s.x);
    y0 = Math.min(y0, s.y);
    x1 = Math.max(x1, s.x);
    y1 = Math.max(y1, s.y);
  }
  const near = index.search({
    x: x0 - reach,
    y: y0 - reach,
    width: x1 - x0 + 2 * reach,
    height: y1 - y0 + 2 * reach,
  });
  if (near.size === 0) return [];
  const byId = elementsById(doc);
  const hits: string[] = [];
  for (const id of near) {
    const el = byId.get(id);
    if (!el || el.locked || !isInk(el)) continue;
    const origin = originOf(doc, el);
    let n = 0;
    for (const s of samples) {
      if (inkTouches(el, origin, s, s, reach) && ++n >= SCRIBBLE_HITS) break;
    }
    if (n >= SCRIBBLE_HITS) hits.push(id);
  }
  return hits;
}
