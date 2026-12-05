// Where the bubble goes (the prototype's `renderEBubble`): centred above the selection, clear of
// its handles and + buttons; below it when there is no room above; otherwise inside it near its
// top. Always within the editor, and beside an open side panel (Pages at the left, settings at
// the right) rather than over it. Hidden when
// the selection is off screen. Pure.

import { type Box, intersects } from '../../model/geometry';

/** Room between the selection and the bubble, px: clear of the handles and the + buttons. */
export const BUBBLE_GAP = 38;
/** Room kept from the editor's edges, px. */
export const EDGE = 8;

export interface BubblePlacement {
  /** The selection on screen, px from the editor's top-left corner. */
  box: Box;
  /** The bubble's size. */
  size: { width: number; height: number };
  /** The editor's size. */
  host: { width: number; height: number };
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
  let y = box.y - size.height - gap;
  if (y < top) y = bottom + gap;
  if (y + size.height > host.height - EDGE) {
    y = Math.min(Math.max(box.y + EDGE, top), host.height - size.height - EDGE);
  }
  const centre = box.x + box.width / 2;
  let x = Math.min(Math.max(centre - size.width / 2, EDGE), host.width - size.width - EDGE);
  if (panel && intersects({ x, y, width: size.width, height: size.height }, panel)) {
    x = Math.min(panel.x + panel.width + EDGE, host.width - size.width - EDGE);
  }
  if (rightPanel && intersects({ x, y, width: size.width, height: size.height }, rightPanel)) {
    x = rightPanel.x - size.width - EDGE;
  }
  return { x: Math.round(Math.max(EDGE, x)), y: Math.round(y) };
}
