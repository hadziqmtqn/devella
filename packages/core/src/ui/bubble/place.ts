// Where the bubble goes (the prototype's `renderEBubble`): centred above the selection, clear of
// its handles and + buttons; below it when there is no room above; otherwise inside it near its
// top. Always within the editor, and beside an open side panel (Pages at the left, settings at
// the right) rather than over it. Hidden when the selection is off screen. And where a chip's
// sub-bubble goes, against the placed bubble. Pure.

import { type Box, intersects } from '../../model/geometry';
import { type Bounds, edgesOf } from '../bounds';

/** Room between the selection and the bubble, px: clear of the handles and the + buttons. */
export const BUBBLE_GAP = 38;
/** Room kept from the editor's edges, px. */
export const EDGE = 8;

export interface BubblePlacement {
  /** The selection on screen, px from the editor's top-left corner. */
  box: Box;
  /** The bubble's size. */
  size: { width: number; height: number };
  /** The editor's size, and the insets kept clear at its edges. */
  host: Bounds;
  /** The bubble stays below this line (under the toolbar when it is at the top). */
  top: number;
  /** A panel open at the editor's left (Pages): the bubble moves right of it. */
  panel?: Box | null;
  /** Room between the box and the bubble, px. Default `BUBBLE_GAP`. */
  gap?: number;
  /** A panel open at the editor's right (settings): the bubble moves left of it. */
  rightPanel?: Box | null;
}

/** The bubble's top-left corner, or null when the selection is off screen. */
export function placeBubble({
  box,
  size,
  host,
  top,
  panel,
  gap = BUBBLE_GAP,
  rightPanel,
}: BubblePlacement): { x: number; y: number } | null {
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  if (right < 0 || bottom < 0 || box.x > host.width || box.y > host.height) return null;
  const edges = edgesOf(host);
  const maxX = edges.right - size.width - EDGE;
  let y = box.y - size.height - gap;
  if (y < top) y = bottom + gap;
  if (y + size.height > edges.bottom - EDGE) {
    y = Math.min(Math.max(box.y + EDGE, top), edges.bottom - size.height - EDGE);
  }
  const centre = box.x + box.width / 2;
  let x = Math.min(Math.max(centre - size.width / 2, edges.left + EDGE), maxX);
  if (panel && intersects({ x, y, width: size.width, height: size.height }, panel)) {
    x = Math.min(panel.x + panel.width + EDGE, maxX);
  }
  if (rightPanel && intersects({ x, y, width: size.width, height: size.height }, rightPanel)) {
    x = rightPanel.x - size.width - EDGE;
  }
  return { x: Math.round(Math.max(edges.left + EDGE, x)), y: Math.round(y) };
}

/** Room between the bubble and a sub-bubble, px. */
export const SUB_GAP = 10;
/** The sub-bubble's arrow stays this far from its corners, px. */
export const ARROW_INSET = 16;

export interface SubPlacement {
  /** The parent bubble (its main row only), px from the editor's top-left corner. */
  parent: Box;
  /** The chip the sub-bubble belongs to: its left edge and width, px. */
  chip: { x: number; width: number };
  /** The sub-bubble's size. */
  size: { width: number; height: number };
  /** The editor's size, and the insets kept clear at its edges. */
  host: Bounds;
}

export interface SubAt {
  x: number;
  y: number;
  /** Above the parent (no room below): the arrow points down. */
  up: boolean;
  /** Where the arrow's tip is, px from the sub-bubble's left edge. */
  arrow: number;
}

/**
 * Where a chip's sub-bubble goes (the prototype's `placeSub`): under the parent bubble, centred on
 * the chip and kept within the editor; above the parent when there is no room below. Its arrow
 * points at the chip's centre. Pure: the parent's own place never depends on it.
 */
export function placeSub({ parent, chip, size, host }: SubPlacement): SubAt {
  const edges = edgesOf(host);
  const minX = edges.left + EDGE;
  const centre = chip.x + chip.width / 2;
  const x = Math.min(
    Math.max(centre - size.width / 2, minX),
    Math.max(minX, edges.right - size.width - EDGE),
  );
  let y = parent.y + parent.height + SUB_GAP;
  let up = false;
  if (y + size.height > edges.bottom - EDGE) {
    y = parent.y - size.height - SUB_GAP;
    up = true;
  }
  const arrow = Math.min(
    Math.max(centre - x, ARROW_INSET),
    Math.max(ARROW_INSET, size.width - ARROW_INSET),
  );
  return { x: Math.round(x), y: Math.round(y), up, arrow: Math.round(arrow) };
}
