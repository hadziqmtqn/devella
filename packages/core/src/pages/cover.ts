// The cover: a page with the `cover` template that is always the first page. The Pages panel's
// Add cover button makes one while the document has none. Its cloth, pattern and title label are
// drawn by #33; until then it shows as a page in the cover's colour.

import type { Document, Sheet } from '../model';
import type { Draft, Frozen } from '../store';
import { addSheet, reorderSheet } from './commands';
import { pageOrder } from './layout';

/** Whether `sheet` is a cover. */
export function isCover(sheet: Frozen<Sheet>): boolean {
  return sheet.paper.template === 'cover';
}

/** The document's cover, if it has one. */
export function coverOf(doc: Frozen<Document>): Frozen<Sheet> | undefined {
  return doc.sheets.find(isCover);
}

/**
 * Adds a cover named `name` as the first page, the size of the current first page (A4 when that
 * one has a custom size). Returns its id, or null when the document has a cover already.
 */
export function addCover(draft: Draft, name: string): string | null {
  const doc = draft.document;
  if (coverOf(doc)) return null;
  const first = pageOrder(doc)[0];
  const id = addSheet(draft, { name, template: 'cover', like: first?.id });
  reorderSheet(draft, id, 0);
  return id;
}
