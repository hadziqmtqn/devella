// What an export covers (spec, Ekspor, impor, dan lisensi): this page, all pages, the selected
// blocks or the whole canvas, resolved to one or more frames in world coordinates and the
// elements drawn in each. Without a DOM.

import type { Document, Element, Sheet } from '../model';
import { type Box, unionBox, worldBox } from '../model/geometry';
import { pageOrder, sheetBox, sheetOrigins } from '../pages';
import type { Frozen } from '../store';

export type ExportScope = 'page' | 'pages' | 'selection' | 'canvas';

/** Space around the selected blocks and around the whole canvas, px (the prototype's). */
export const EXPORT_PADDING: Readonly<Record<'selection' | 'canvas', number>> = Object.freeze({
  selection: 24,
  canvas: 48,
});

export interface ScopeRequest {
  scope: ExportScope;
  /** For `page`: the page. Default: `visible`'s most visible page, else the first. */
  sheet?: string;
  /** For `selection`: the blocks. */
  ids?: readonly string[];
}

/** One picture of an export: a PDF page, or one image (one entry of a ZIP). */
export interface ExportFrame {
  /** The area drawn, in world coordinates. */
  box: Box;
  /** A page frame (`page`, `pages`): the page drawn, paper and all, with its blocks. */
  sheet?: Frozen<Sheet>;
  /** A selection frame: the blocks drawn. */
  elements?: Frozen<Element>[];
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
 * The scope an export starts with: the selection when there is one, else this page (the one most
 * in view, or the first), else the whole canvas.
 */
export function defaultScope(
  doc: Frozen<Document>,
  selection: readonly string[],
  visible?: Box | null,
): { scope: ExportScope; sheet?: string } {
  if (selectedElements(doc, selection).length > 0) return { scope: 'selection' };
  const sheet = mostVisibleSheet(doc, visible) ?? pageOrder(doc)[0];
  if (sheet) return { scope: 'page', sheet: sheet.id };
  return { scope: 'canvas' };
}

/** Whether `scope` has anything to export in `doc`. */
export function scopeAvailable(
  doc: Frozen<Document>,
  scope: ExportScope,
  selection: readonly string[],
): boolean {
  if (scope === 'selection') return selectedElements(doc, selection).length > 0;
  if (scope === 'canvas') return doc.sheets.length > 0 || doc.elements.length > 0;
  return doc.sheets.length > 0;
}

/**
 * The frames `request` covers, in order: one per page for `pages`, one otherwise. Empty when
 * there is nothing to export (no pages, nothing selected, an empty canvas).
 */
export function resolveScope(doc: Frozen<Document>, request: ScopeRequest): ExportFrame[] {
  switch (request.scope) {
    case 'page': {
      const sheet =
        (request.sheet && doc.sheets.find((s) => s.id === request.sheet)) || pageOrder(doc)[0];
      return sheet ? [pageFrame(doc, sheet)] : [];
    }
    case 'pages':
      return pageOrder(doc).map((sheet) => pageFrame(doc, sheet));
    case 'selection': {
      const elements = selectedElements(doc, request.ids ?? []);
      const box = elementsBox(doc, elements);
      return box ? [{ box: grow(box, EXPORT_PADDING.selection), elements }] : [];
    }
    case 'canvas': {
      // Blocks on a page are clipped to it: the pages and the loose blocks make the extent.
      const boxes: Box[] = doc.sheets.map((sheet) => sheetBox(doc, sheet));
      for (const el of doc.elements) {
        if (el.parentId === null) boxes.push(worldBox(el, undefined));
      }
      const box = unionBox(boxes);
      return box ? [{ box: grow(box, EXPORT_PADDING.canvas) }] : [];
    }
  }
}

function pageFrame(doc: Frozen<Document>, sheet: Frozen<Sheet>): ExportFrame {
  return { box: sheetBox(doc, sheet), sheet };
}

/** The elements of `ids` that are in `doc`, in drawing order (by z). */
export function selectedElements(doc: Frozen<Document>, ids: readonly string[]): Frozen<Element>[] {
  if (ids.length === 0) return [];
  const wanted = new Set(ids);
  return doc.elements.filter((el) => wanted.has(el.id)).sort((a, b) => a.z - b.z);
}

/** Where `elements` are drawn, together, in world coordinates. */
export function elementsBox(doc: Frozen<Document>, elements: Frozen<Element>[]): Box | null {
  const origins = sheetOrigins(doc);
  return unionBox(
    elements.map((el) => worldBox(el, el.parentId === null ? undefined : origins.get(el.parentId))),
  );
}

/**
 * `box` grown by `by` on every side, its edges then moved out to whole px. A picture is a whole
 * number of pixels: a frame with a fractional size would be stretched to fit, and every line in
 * it would land between pixels where the screen draws it on them.
 */
const grow = (box: Box, by: number): Box => {
  const x = Math.floor(box.x - by);
  const y = Math.floor(box.y - by);
  return {
    x,
    y,
    width: Math.ceil(box.x + box.width + by) - x,
    height: Math.ceil(box.y + box.height + by) - y,
  };
};
