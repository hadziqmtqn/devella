// The document's outline, without a DOM: the headings (S to XL) of text boxes and sticky notes,
// page by page in page order, each page's blocks top to bottom (see pages/reading.ts). The Pages
// panel's Outline tab lists it.

import type { Document } from '../model';
import { pageOrder } from '../pages/layout';
import { readingOrder } from '../pages/reading';
import { parseRichText } from '../richtext/markdown';
import { blockText, type HeadingLevel } from '../richtext/model';
import type { Frozen } from '../store';

export interface OutlineHeading {
  /** The text box or sticky note the heading is in. */
  elementId: string;
  /** 1 is XL, 2 L, 3 M, 4 S. */
  level: HeadingLevel;
  /** Its words, marks dropped. */
  text: string;
  /** Its paragraph in the block, counted from 0. */
  block: number;
}

export interface OutlinePage {
  /** The page, or null for blocks on the canvas itself. */
  sheetId: string | null;
  /** The page's name; empty for the canvas. */
  name: string;
  headings: OutlineHeading[];
}

/**
 * Every page in page order with its headings (a page without any has none), then, when blocks on
 * the canvas itself have headings, a last entry for them with `sheetId: null`.
 */
export function documentOutline(doc: Frozen<Document>): OutlinePage[] {
  const names = new Map(pageOrder(doc).map((sheet) => [sheet.id, sheet.name]));
  const out: OutlinePage[] = [];
  for (const { sheetId, elements } of readingOrder(doc)) {
    const headings: OutlineHeading[] = [];
    for (const el of elements) {
      if (el.type !== 'text' && el.type !== 'note') continue;
      parseRichText(el.text).forEach((block, i) => {
        const text = blockText(block).trim();
        if (block.kind === 'heading' && text) {
          headings.push({ elementId: el.id, level: block.level ?? 1, text, block: i });
        }
      });
    }
    if (sheetId === null && headings.length === 0) continue;
    out.push({ sheetId, name: sheetId === null ? '' : (names.get(sheetId) ?? ''), headings });
  }
  return out;
}
