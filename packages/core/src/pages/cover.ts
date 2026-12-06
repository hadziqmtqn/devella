// The cover: a page with the `cover` template that is always the first page. The Pages panel's
// Add cover button makes one while the document has none. Its cloth, pattern and title label are
// drawn by notebook/cover.ts.

import type { Document, Sheet } from '../model';
import type { Draft, Frozen } from '../store';
import { addSheet, reorderSheet } from './commands';
import { pageOrder } from './layout';
import { COVER, type CoverPattern } from './paper';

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

export interface CoverChange {
  color?: string;
  pattern?: CoverPattern;
}

/** Changes a cover's colour or pattern. False when `id` is not a cover or nothing changed. */
export function setSheetCover(draft: Draft, id: string, change: CoverChange): boolean {
  const sheet = draft.sheet(id);
  if (!sheet || !isCover(sheet)) return false;
  const current = sheet.cover ?? COVER;
  const color = change.color ?? current.color;
  const pattern = change.pattern ?? current.pattern;
  if (sheet.cover && color === sheet.cover.color && pattern === sheet.cover.pattern) return false;
  return draft.updateSheet(id, (edit) => {
    edit.cover = { color, pattern };
  });
}
