// The + buttons of a selected block that can have connected blocks: one off the middle of each
// side, at the same screen size and distance at any zoom. Where they are, and which one a point is
// on. In world coordinates; no DOM.

import type { Document, Element } from '../model';
import { type Origin, type Point, worldBox } from '../model/geometry';
import { elementsById, originOf } from '../selection/hit';
import type { Frozen } from '../store';
import { CONNECT_SIDES, type ConnectSide, canConnect } from './placement';

/** Screen px from a block's edge to the middle of its + button. */
export const PLUS_OFFSET = 24;
/** Screen px: the radius of a + button. */
export const PLUS_RADIUS = 8;

/** A + button: the side it adds on, and its middle in world coordinates. */
export interface PlusAt {
  side: ConnectSide;
  at: Point;
}

/** The + buttons of `el` at zoom `zoom`; none when it can't have connected blocks. */
export function plusPoints(el: Frozen<Element>, origin: Origin, zoom: number): PlusAt[] {
  if (!canConnect(el)) return [];
  const b = worldBox(el, origin);
  const d = PLUS_OFFSET / zoom;
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const at: Record<ConnectSide, Point> = {
    right: { x: b.x + b.width + d, y: cy },
    left: { x: b.x - d, y: cy },
    bottom: { x: cx, y: b.y + b.height + d },
    top: { x: cx, y: b.y - d },
  };
  return CONNECT_SIDES.map((side) => ({ side, at: at[side] }));
}

/** The side of the + button of `el` at world point `p`, or null. */
export function plusAt(
  el: Frozen<Element>,
  origin: Origin,
  zoom: number,
  p: Point,
): ConnectSide | null {
  const reach = (PLUS_RADIUS + 1) / zoom;
  for (const { side, at } of plusPoints(el, origin, zoom)) {
    if (Math.hypot(p.x - at.x, p.y - at.y) <= reach) return side;
  }
  return null;
}

/**
 * The + button under world point `p` of the one selected block (`ids`), with that block; null
 * when there is none.
 */
export function plusUnder(
  doc: Frozen<Document>,
  ids: readonly string[],
  p: Point,
): { element: Frozen<Element>; side: ConnectSide } | null {
  if (ids.length !== 1) return null;
  const element = elementsById(doc).get(ids[0] as string);
  if (!element) return null;
  const side = plusAt(element, originOf(doc, element), doc.viewport.zoom, p);
  return side ? { element, side } : null;
}
