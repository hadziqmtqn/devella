// Where a connected block goes (the spec's "Bentuk tersambung"): next to its parent, 110 px to the
// side or 80 px above or below, or, when the parent already has blocks on that side, under (or
// beside) the last of them, 28 px apart. Which blocks can branch, and which blocks are already
// joined to a parent on a side. Pure geometry in world coordinates; no DOM.

import type { Document, Element } from '../model';
import { type Box, centerOf, isLine, rotationOf, worldBox } from '../model/geometry';
import { elementsById, originOf } from '../selection/hit';
import { isBoxShape } from '../shapes/geometry';
import type { Frozen } from '../store';

/** The side of a block a connected block is added on. */
export type ConnectSide = 'right' | 'left' | 'top' | 'bottom';

/** Every side, in the order the + buttons are drawn. */
export const CONNECT_SIDES: readonly ConnectSide[] = Object.freeze([
  'right',
  'left',
  'bottom',
  'top',
]);

/** Space between a parent and its first block on the right or left, px. */
export const SIDE_GAP = 110;
/** Space between a parent and its first block above or below, px. */
export const END_GAP = 80;
/** Space between blocks stacked on the same side of a parent, px. */
export const STACK_GAP = 28;

export function isConnectSide(side: unknown): side is ConnectSide {
  return side === 'right' || side === 'left' || side === 'top' || side === 'bottom';
}

/**
 * Whether `el` can have connected blocks added to it: a rectangle, ellipse, diamond or sticky
 * note that is not locked or turned (the prototype's `canBranch`).
 */
export function canConnect(el: Frozen<Element> | undefined | null): el is Frozen<Element> {
  if (!el || el.locked || rotationOf(el) !== 0) return false;
  return isBoxShape(el) || el.type === 'note';
}

const horizontal = (side: ConnectSide) => side === 'right' || side === 'left';

// Whether a block centred at `c` lies past `parent`'s edge on `side`.
function beyond(parent: Box, c: { x: number; y: number }, side: ConnectSide): boolean {
  if (side === 'right') return c.x > parent.x + parent.width;
  if (side === 'left') return c.x < parent.x;
  if (side === 'bottom') return c.y > parent.y + parent.height;
  return c.y < parent.y;
}

/**
 * World boxes of the blocks joined to `parent` by a line (either end) that lie past its edge on
 * `side`: the children already there.
 */
export function childrenOn(
  doc: Frozen<Document>,
  parent: Frozen<Element>,
  side: ConnectSide,
): Box[] {
  const byId = elementsById(doc);
  const pb = worldBox(parent, originOf(doc, parent));
  const out: Box[] = [];
  for (const line of doc.elements) {
    if (!isLine(line)) continue;
    const a = line.startBinding?.elementId;
    const b = line.endBinding?.elementId;
    const other = a === parent.id ? b : b === parent.id ? a : undefined;
    const kid = other === undefined || other === parent.id ? undefined : byId.get(other);
    if (!kid) continue;
    const box = worldBox(kid, originOf(doc, kid));
    if (beyond(pb, centerOf(box), side)) out.push(box);
  }
  return out;
}

/**
 * Where a new block of `size` goes on `side` of `parent`, as a world box: beside the parent,
 * centred on it, or after the children already on that side, lined up with them.
 */
export function childBox(
  doc: Frozen<Document>,
  parent: Frozen<Element>,
  side: ConnectSide,
  size: { width: number; height: number },
): Box {
  const pb = worldBox(parent, originOf(doc, parent));
  const kids = childrenOn(doc, parent, side);
  const { width, height } = size;
  if (horizontal(side)) {
    if (kids.length === 0) {
      const x = side === 'right' ? pb.x + pb.width + SIDE_GAP : pb.x - SIDE_GAP - width;
      return { x, y: pb.y + pb.height / 2 - height / 2, width, height };
    }
    // Under the lowest child, its outer edge lined up with theirs.
    const x =
      side === 'right'
        ? Math.min(...kids.map((k) => k.x))
        : Math.max(...kids.map((k) => k.x + k.width)) - width;
    return { x, y: Math.max(...kids.map((k) => k.y + k.height)) + STACK_GAP, width, height };
  }
  if (kids.length === 0) {
    const y = side === 'bottom' ? pb.y + pb.height + END_GAP : pb.y - END_GAP - height;
    return { x: pb.x + pb.width / 2 - width / 2, y, width, height };
  }
  // Beside the rightmost child, its outer edge lined up with theirs.
  const y =
    side === 'bottom'
      ? Math.min(...kids.map((k) => k.y))
      : Math.max(...kids.map((k) => k.y + k.height)) - height;
  return { x: Math.max(...kids.map((k) => k.x + k.width)) + STACK_GAP, y, width, height };
}

/** A box of `size` centred on world point `at`: a block dropped there. */
export function boxAt(at: { x: number; y: number }, size: { width: number; height: number }): Box {
  return { x: at.x - size.width / 2, y: at.y - size.height / 2, ...size };
}

/** Where Tab adds a connected block: on the right, or with Shift (`back`) on the left. */
export function tabSide(back: boolean): ConnectSide {
  return back ? 'left' : 'right';
}
