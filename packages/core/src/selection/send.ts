// Copy to and Move to: blocks go to another page, or out onto the canvas. A Draft function, so it
// runs inside one store change. From the spec's "Menu konteks": Move to keeps the blocks' place on
// the page they go to, and Copy to the same page sets the copies a little right and down.

import type { Element, Sheet } from '../model';
import { type Box, type Point, unionBox, worldBox } from '../model/geometry';
import { type SheetOrigin, sheetOrigins } from '../pages';
import type { Draft, Frozen } from '../store';
import { detachMovedLines, unlockedIds } from './commands';
import { DUPLICATE_OFFSET, duplicateElements, maxZ } from './duplicate';

/** Where blocks from the canvas, or from several pages, land on a page: from its corner, px. */
export const SEND_MARGIN = 64;
/** Gap between the pages and blocks moved out onto the canvas, px. */
export const SEND_GAP = 80;

/**
 * Copies (`copy`) or moves elements `ids` onto sheet `to`, or onto the canvas (null), with the
 * lines that join two of them. Locked elements don't move (they are copied). On a page, blocks
 * from one other page keep their place, and blocks from the canvas or several pages go near its
 * top-left corner; either way they stay inside the page when they fit. Out onto the canvas, they
 * go right of the pages. Returns the ids of what moved, or of the copies; empty when nothing did.
 */
export function sendElements(
  draft: Draft,
  ids: Iterable<string>,
  to: string | null,
  copy: boolean,
): string[] {
  const doc = draft.document;
  if (to !== null && !draft.sheet(to)) return [];
  const chosen = new Set(
    copy ? [...ids].filter((id) => draft.element(id)) : unlockedIds(draft, ids),
  );
  // A line between two blocks that go goes with them.
  for (const el of doc.elements) {
    if (el.type !== 'shape' || !el.startBinding || !el.endBinding) continue;
    if (chosen.has(el.startBinding.elementId) && chosen.has(el.endBinding.elementId)) {
      chosen.add(el.id);
    }
  }
  if (chosen.size === 0) return [];

  const origins = sheetOrigins(doc);
  const originOf = (parent: string | null): SheetOrigin =>
    (parent === null ? undefined : origins.get(parent)) ?? { x: 0, y: 0 };
  const elements = [...chosen].map((id) => draft.element(id) as Frozen<Element>);
  const from = new Set(elements.map((el) => el.parentId));
  const source = from.size === 1 ? ([...from][0] as string | null) : undefined;
  if (!copy && source === to) return [];

  const box = unionBox(elements.map((el) => worldBox(el, originOf(el.parentId)))) as Box;
  const at = landing(draft, box, source, to, copy, originOf);
  const dx = at.x - box.x;
  const dy = at.y - box.y;

  if (!copy) detachMovedLines(draft, chosen);
  const sent = copy ? duplicateElements(draft, chosen, 0) : [...chosen];
  // Stacked on top of what is there, keeping their order among themselves.
  const stacked = sent.map((id) => draft.element(id) as Frozen<Element>).sort((a, b) => a.z - b.z);
  let z = maxZ(draft.document.elements, to) + 1;
  for (const el of stacked) {
    const o = originOf(el.parentId);
    const next = originOf(to);
    const top = z++;
    draft.updateElement(el.id, (edit) => {
      edit.x += o.x + dx - next.x;
      edit.y += o.y + dy - next.y;
      edit.parentId = to;
      edit.z = top;
    });
  }
  return sent;
}

// Where the top-left corner of `box` (world) goes.
function landing(
  draft: Draft,
  box: Box,
  source: string | null | undefined,
  to: string | null,
  copy: boolean,
  originOf: (parent: string | null) => SheetOrigin,
): Point {
  const doc = draft.document;
  if (to === null) {
    if (source === null) return { x: box.x + DUPLICATE_OFFSET, y: box.y + DUPLICATE_OFFSET };
    let right = box.x + box.width;
    for (const sheet of doc.sheets) right = Math.max(right, originOf(sheet.id).x + sheet.width);
    return { x: right + SEND_GAP, y: box.y };
  }
  const page = draft.sheet(to) as Frozen<Sheet>;
  const o = originOf(to);
  let at: Point;
  if (copy && source === to) at = { x: box.x + DUPLICATE_OFFSET, y: box.y + DUPLICATE_OFFSET };
  else if (typeof source === 'string') {
    const s = originOf(source);
    at = { x: o.x + box.x - s.x, y: o.y + box.y - s.y };
  } else at = { x: o.x + SEND_MARGIN, y: o.y + SEND_MARGIN };
  return {
    x: clamp(at.x, o.x, o.x + Math.max(0, page.width - box.width)),
    y: clamp(at.y, o.y, o.y + Math.max(0, page.height - box.height)),
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
