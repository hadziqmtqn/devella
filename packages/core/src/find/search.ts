// Finding words in the document, without a DOM: in text boxes and sticky notes (their words, with
// the Markdown markers dropped, so `**bold**` is found by "bold"), to-do list titles and items,
// table cells and shape and line labels. Case is ignored. Matches come in reading order (see
// pages/reading.ts); within a block in the order its parts are read.

import type { Document, Element } from '../model';
import { readingOrder } from '../pages/reading';
import { parseRichText } from '../richtext/markdown';
import { blockText } from '../richtext/model';
import type { Frozen } from '../store';

/** Where in a block a match is. */
export type FindPart =
  /** A text box's or sticky note's paragraph (line), counted from 0. */
  | { kind: 'text'; block: number }
  /** A to-do list's title. */
  | { kind: 'title' }
  /** A to-do list's item. */
  | { kind: 'item'; index: number }
  /** A table cell. */
  | { kind: 'cell'; row: number; col: number }
  /** A shape's or line's label. */
  | { kind: 'label' };

/** One occurrence of the words looked for. */
export interface FindMatch {
  elementId: string;
  /** The page the block is on, or null on the canvas. */
  sheetId: string | null;
  part: FindPart;
  /** Where the words start in the part's text, and how long they are there. */
  start: number;
  length: number;
}

/** A part of a block that can be searched, with its plain words. */
export interface SearchablePart {
  part: FindPart;
  text: string;
}

/** The parts of `el` find looks in, in reading order. Blocks without words have none. */
export function searchableParts(el: Frozen<Element>): SearchablePart[] {
  switch (el.type) {
    case 'text':
    case 'note':
      return parseRichText(el.text).map((block, i) => ({
        part: { kind: 'text', block: i },
        text: blockText(block),
      }));
    case 'todo':
      return [
        { part: { kind: 'title' }, text: el.title },
        ...el.items.map(
          (item, index): SearchablePart => ({
            part: { kind: 'item', index },
            text: item.text,
          }),
        ),
      ];
    case 'table':
      return el.cells.flatMap((row, r) =>
        row.map((text, col): SearchablePart => ({ part: { kind: 'cell', row: r, col }, text })),
      );
    case 'shape':
      return el.label ? [{ part: { kind: 'label' }, text: el.label.text }] : [];
    default:
      return [];
  }
}

/** A pattern that finds `query` anywhere, any case; null for a query of only spaces. */
export function queryPattern(query: string): RegExp | null {
  if (!query.trim()) return null;
  return new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
}

/** Every occurrence of `query` in the document, in reading order. Empty for an empty query. */
export function findInDocument(doc: Frozen<Document>, query: string): FindMatch[] {
  const pattern = queryPattern(query);
  if (!pattern) return [];
  const matches: FindMatch[] = [];
  for (const { sheetId, elements } of readingOrder(doc)) {
    for (const el of elements) {
      for (const { part, text } of searchableParts(el)) {
        pattern.lastIndex = 0;
        for (const m of text.matchAll(pattern)) {
          matches.push({
            elementId: el.id,
            sheetId,
            part,
            start: m.index,
            length: m[0].length,
          });
        }
      }
    }
  }
  return matches;
}
