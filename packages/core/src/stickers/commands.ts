// Stickers in the document: Draft functions, so each runs inside one store change (one undo
// step). A built-in sticker is a `sticker` element; one of the user's own is a copy of blocks and
// ink they saved (api.ts), pasted back as a new group.

import { pasteElements, payloadBox } from '../clipboard/paste';
import type { ClipboardPayload } from '../clipboard/payload';
import { groupElements } from '../groups/commands';
import { newId } from '../model/create';
import type { Point } from '../model/geometry';
import type { StickerElement } from '../model/types';
import { sheetOrigins } from '../pages';
import { sheetAt } from '../selection/commands';
import { maxZ } from '../selection/duplicate';
import type { Draft } from '../store';

/** The size a built-in sticker is placed at, px. */
export const STICKER_SIZE = 100;

/**
 * Adds built-in sticker `name` centred on world point `at`, on the page under it or on the
 * canvas, above everything there. Returns its id.
 */
export function addSticker(draft: Draft, name: string, at: Point): string {
  const doc = draft.document;
  const sheet = sheetAt(doc, at);
  const o = sheet ? (sheetOrigins(doc).get(sheet.id) ?? sheet) : { x: 0, y: 0 };
  const parentId = sheet?.id ?? null;
  const el: StickerElement = {
    id: newId('el'),
    type: 'sticker',
    name,
    parentId,
    x: at.x - o.x - STICKER_SIZE / 2,
    y: at.y - o.y - STICKER_SIZE / 2,
    rotation: 0,
    z: maxZ(doc.elements, parentId) + 1,
    locked: false,
    width: STICKER_SIZE,
    height: STICKER_SIZE,
  };
  draft.addElement(el);
  return el.id;
}

/**
 * Pastes one of the user's own stickers centred on world point `at`: copies with new ids, made
 * one group when there are several. Returns the new ids.
 */
export function placeSavedSticker(draft: Draft, payload: ClipboardPayload, at: Point): string[] {
  const box = payloadBox(payload);
  if (!box) return [];
  const ids = pasteElements(draft, payload, {
    x: at.x - box.width / 2,
    y: at.y - box.height / 2,
  });
  if (ids.length > 1) groupElements(draft, ids);
  return ids;
}
