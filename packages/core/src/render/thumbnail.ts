// A page on its own, as a small picture: the Pages panel's thumbnails. The same drawing as the
// canvas and exports, at low detail (detail.ts), with the page's top-left corner at 0, 0. Without a
// DOM; the caller scales it with the `<svg>`'s size.

import { documentScene } from '../lines/sync';
import type { Document, Element } from '../model';
import type { Frozen } from '../store';
import { type RenderContext, renderElement, renderSheet } from './scene';
import { h, type SvgNode } from './svg';

/** The blocks on page `sheetId`, in drawing order (by z). */
export function sheetElements(doc: Frozen<Document>, sheetId: string): Frozen<Element>[] {
  return doc.elements.filter((el) => el.parentId === sheetId).sort((a, b) => a.z - b.z);
}

/**
 * Page `sheetId` and its blocks as an `<svg>` whose view box is the page. Null when there is no
 * such page.
 */
export function renderSheetThumbnail(
  doc: Frozen<Document>,
  sheetId: string,
  ctx: RenderContext,
): SvgNode | null {
  const sheet = doc.sheets.find((s) => s.id === sheetId);
  if (!sheet) return null;
  const context: RenderContext = { detail: 'low', ...ctx, scene: documentScene(doc) };
  const group = renderSheet(sheet, context, { x: 0, y: 0 }, doc.title);
  const content = group.children[group.children.length - 1] as SvgNode;
  for (const el of sheetElements(doc, sheetId)) content.children.push(renderElement(el, context));
  return h(
    'svg',
    {
      viewBox: `0 0 ${sheet.width} ${sheet.height}`,
      preserveAspectRatio: 'xMidYMid meet',
      'aria-hidden': 'true',
      focusable: 'false',
    },
    [group],
  );
}
