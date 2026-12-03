// Where a menu goes: inside the canvas, right of and below the pointer, flipped left or up near
// an edge. A submenu opens right of its item, or left when there is no room. Both keep clear of
// what they must not cover or sit under (the watermark). Pure functions.

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Size {
  x: number;
  y: number;
}

/** Room kept between a menu and the canvas's edges, px. */
export const MENU_MARGIN = 8;
/** Gap between the pointer and the menu, so the pointer is not over an item, px. */
export const MENU_GAP = 2;

/** Top-left corner of a `size` menu opened at point `at` in a `bounds` canvas. */
export function placeMenu(
  at: { x: number; y: number },
  size: Size,
  bounds: Size,
): { x: number; y: number } {
  return {
    x: along(at.x, size.width, bounds.width),
    y: along(at.y, size.height, bounds.height),
  };
}

/**
 * Top-left corner of a `size` submenu for item `item` of menu `parent` (both in canvas
 * coordinates): beside the parent, its first item level with `item`, moved up to fit.
 */
export function placeSubmenu(
  parent: Rect,
  item: Rect,
  size: Size,
  bounds: Size,
  inset = 5,
): { x: number; y: number } {
  const right = parent.x + parent.width - 2;
  const left = parent.x - size.width + 2;
  const x =
    right + size.width <= bounds.width - MENU_MARGIN || left < MENU_MARGIN
      ? Math.min(right, bounds.width - MENU_MARGIN - size.width)
      : left;
  const y = clamp(item.y - inset, MENU_MARGIN, bounds.height - MENU_MARGIN - size.height);
  return { x: Math.max(MENU_MARGIN, x), y };
}

/**
 * Moves a menu placed at `rect` off the `keepOut` boxes (all in canvas coordinates): above a box
 * or left of it, whichever moves it less and keeps it inside the canvas's margin. The watermark is drawn over
 * everything and is a link, so a menu under it would lose clicks to it, and covering it is not
 * allowed (NOTICE).
 */
export function keepClear(rect: Rect, keepOut: readonly Rect[]): { x: number; y: number } {
  let { x, y } = rect;
  for (const box of keepOut) {
    if (!overlaps({ ...rect, x, y }, box)) continue;
    const up = box.y - MENU_GAP - rect.height;
    const left = box.x - MENU_GAP - rect.width;
    const canUp = up >= MENU_MARGIN;
    const canLeft = left >= MENU_MARGIN;
    if (canUp && (!canLeft || y - up <= x - left)) y = up;
    else if (canLeft) x = left;
  }
  return { x, y };
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

// One axis: after the point, before it when there is no room after, else pushed in to fit.
function along(at: number, size: number, bounds: number): number {
  const after = at + MENU_GAP;
  if (after + size <= bounds - MENU_MARGIN) return after;
  const before = at - MENU_GAP - size;
  if (before >= MENU_MARGIN) return before;
  return clamp(bounds - MENU_MARGIN - size, MENU_MARGIN, Number.POSITIVE_INFINITY);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
