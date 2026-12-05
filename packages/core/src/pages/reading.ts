// Reading order: the order find and the outline list blocks in. Page by page in page order, then
// the blocks loose on the canvas; on each, top to bottom, then left to right.

import type { Document, Element } from '../model';
import type { Frozen } from '../store';
import { pageOrder } from './layout';

export interface ReadingGroup {
  /** The page, or null for blocks on the canvas itself. */
  sheetId: string | null;
  elements: Frozen<Element>[];
}

const byPosition = (a: Frozen<Element>, b: Frozen<Element>) => a.y - b.y || a.x - b.x;

/**
 * Every page in page order with its blocks top to bottom, then left to right; the canvas's own
 * blocks last, as a group with `sheetId: null` (only when there are some).
 */
export function readingOrder(doc: Frozen<Document>): ReadingGroup[] {
  const pages = pageOrder(doc);
  const bySheet = new Map<string, Frozen<Element>[]>(pages.map((s) => [s.id, []]));
  const loose: Frozen<Element>[] = [];
  for (const el of doc.elements) {
    const list = el.parentId === null ? undefined : bySheet.get(el.parentId);
    (list ?? loose).push(el);
  }
  const groups: ReadingGroup[] = pages.map((sheet) => ({
    sheetId: sheet.id,
    elements: (bySheet.get(sheet.id) ?? []).sort(byPosition),
  }));
  if (loose.length) groups.push({ sheetId: null, elements: loose.sort(byPosition) });
  return groups;
}
