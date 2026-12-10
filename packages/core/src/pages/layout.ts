// Where each page sits: page order, and each sheet's top-left corner in free and notebook layout.

import type { Document, Sheet } from '../model';
import type { Box } from '../model/geometry';
import type { Frozen } from '../store';

export type LayoutMode = Document['layout']['mode'];

/** Gap between pages placed side by side in free layout, as in the prototype. */
export const FREE_LAYOUT_GAP = 90;

/** Pages in page order: by `order`, ties kept in list order. */
export function pageOrder(doc: Frozen<Document>): Frozen<Sheet>[] {
  return doc.sheets
    .map((sheet, i) => ({ sheet, i }))
    .sort((a, b) => a.sheet.order - b.sheet.order || a.i - b.i)
    .map(({ sheet }) => sheet);
}

export interface SheetOrigin {
  x: number;
  y: number;
}

const origins = new WeakMap<object, { layout: unknown; map: Map<string, SheetOrigin> }>();

/**
 * Where each sheet's top-left corner is drawn. Free layout uses the sheet's own `x`, `y`.
 * Notebook layout stacks pages top to bottom in page order, `layout.notebookGap` apart, centred
 * on one column; `x`, `y` are kept for when the document goes back to free layout.
 */
export function sheetOrigins(doc: Frozen<Document>): ReadonlyMap<string, SheetOrigin> {
  const cached = origins.get(doc.sheets);
  if (cached && cached.layout === doc.layout) return cached.map;
  const map = new Map<string, SheetOrigin>();
  if (doc.layout.mode === 'notebook') {
    const pages = pageOrder(doc);
    const column = Math.max(0, ...pages.map((s) => s.width));
    let y = 0;
    for (const sheet of pages) {
      map.set(sheet.id, { x: (column - sheet.width) / 2, y });
      y += sheet.height + doc.layout.notebookGap;
    }
  } else {
    for (const sheet of doc.sheets) map.set(sheet.id, { x: sheet.x, y: sheet.y });
  }
  origins.set(doc.sheets, { layout: doc.layout, map });
  return map;
}

/** The right edge of the row `sheet` is in: pages whose height overlaps it. */
export function rowRight(doc: Frozen<Document>, sheet: Frozen<Sheet>): number {
  let right = sheet.x + sheet.width;
  for (const other of doc.sheets) {
    if (other.y < sheet.y + sheet.height && other.y + other.height > sheet.y) {
      right = Math.max(right, other.x + other.width);
    }
  }
  return right;
}

/** Where page `sheet` is drawn, as a world box: its drawn corner and its size. */
export function sheetBox(
  doc: Frozen<Document>,
  sheet: Frozen<Sheet>,
): { x: number; y: number; width: number; height: number } {
  const at = sheetOrigins(doc).get(sheet.id) ?? sheet;
  return { x: at.x, y: at.y, width: sheet.width, height: sheet.height };
}

/** The page that takes up most of `visible` (a world box), or undefined when none shows. */
export function mostVisibleSheet(
  doc: Frozen<Document>,
  visible: Box | null | undefined,
): Frozen<Sheet> | undefined {
  if (!visible) return undefined;
  let best: Frozen<Sheet> | undefined;
  let bestArea = 0;
  for (const sheet of pageOrder(doc)) {
    const b = sheetBox(doc, sheet);
    const w = Math.min(b.x + b.width, visible.x + visible.width) - Math.max(b.x, visible.x);
    const h = Math.min(b.y + b.height, visible.y + visible.height) - Math.max(b.y, visible.y);
    const area = w > 0 && h > 0 ? w * h : 0;
    if (area > bestArea) {
      best = sheet;
      bestArea = area;
    }
  }
  return best;
}

/**
 * The page nearest `point` (world): distance 0 inside one, else to its nearest edge; the first in
 * page order on a tie. Undefined without pages.
 */
export function nearestSheet(
  doc: Frozen<Document>,
  point: { x: number; y: number },
): Frozen<Sheet> | undefined {
  let best: Frozen<Sheet> | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const sheet of pageOrder(doc)) {
    const b = sheetBox(doc, sheet);
    const dx = Math.max(b.x - point.x, 0, point.x - (b.x + b.width));
    const dy = Math.max(b.y - point.y, 0, point.y - (b.y + b.height));
    const distance = Math.hypot(dx, dy);
    if (distance < bestDistance) {
      best = sheet;
      bestDistance = distance;
    }
  }
  return best;
}
