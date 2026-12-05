// Pasting clipboard elements into the document. A Draft function, so a paste is one store change
// (one undo step). The copies all go on one sheet: the page under the middle of where they land,
// or the canvas when there is none, so blocks copied on one page paste onto another.

import type { Element } from '../model';
import { type Box, centerOf, type Point, unionBox, worldBox } from '../model/geometry';
import { sheetOrigins } from '../pages';
import { sheetAt } from '../selection/commands';
import { insertCopies } from '../selection/duplicate';
import type { Draft } from '../store';
import type { ClipboardPayload } from './payload';

/** The box around the payload's elements, in world coordinates. */
export function payloadBox(payload: ClipboardPayload): Box | null {
  return unionBox(payload.elements.map((el) => worldBox(el, undefined)));
}

/**
 * Adds copies of the payload's elements with the top-left corner of their box at world point
 * `at`, on top of everything on their sheet, and the assets their images use. Copies get new ids
 * and new groups; lines stay attached to the blocks pasted with them. Returns the new ids.
 */
export function pasteElements(draft: Draft, payload: ClipboardPayload, at: Point): string[] {
  const box = payloadBox(payload);
  if (!box) return [];
  const dx = at.x - box.x;
  const dy = at.y - box.y;
  const middle = centerOf({ ...box, x: at.x, y: at.y });
  const sheet = sheetAt(draft.document, middle)?.id ?? null;
  const origin = sheet === null ? undefined : sheetOrigins(draft.document).get(sheet);
  for (const asset of Object.values(payload.assets)) {
    if (!draft.document.assets[asset.id]) draft.setAsset(asset);
  }
  return insertCopies(draft, payload.elements as readonly Element[], (el) => ({
    parentId: sheet,
    x: el.x + dx - (origin?.x ?? 0),
    y: el.y + dy - (origin?.y ?? 0),
  }));
}
