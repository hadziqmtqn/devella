// Copying elements: a duplicate a little right and down (Ctrl/Cmd + D), or on another page in the
// same place (a page duplicated, blocks copied to a page), or elements from the clipboard. A Draft
// function, so it runs inside one store change. No page layout is needed, so pages can use it too.

import type { Element } from '../model';
import { newId } from '../model/create';
import { isLine } from '../model/geometry';
import type { Draft, Frozen } from '../store';

/** How far a duplicate lands from its original, right and down. */
export const DUPLICATE_OFFSET = 16;

/** The highest `z` among the elements in `parentId` (a sheet, or null for the canvas); 0 if none. */
export function maxZ(elements: readonly Frozen<Element>[], parentId: string | null): number {
  let z = 0;
  for (const el of elements) if (el.parentId === parentId) z = Math.max(z, el.z);
  return z;
}

/** Where a copy goes: its sheet (null: the canvas) and its x, y there. */
export interface CopyPlace {
  parentId: string | null;
  x: number;
  y: number;
}

/**
 * Copies `originals`, from the document or from elsewhere (the clipboard), to where `place` says, on
 * top of everything on their sheet. Copies get new ids; a copied line stays attached only to
 * blocks copied with it, and a copied group is a new group. Returns the new ids, in the order of
 * `originals`.
 */
export function insertCopies(
  draft: Draft,
  originals: readonly Frozen<Element>[],
  place: (el: Frozen<Element>) => CopyPlace,
): string[] {
  if (originals.length === 0) return [];
  const newIds = new Map(originals.map((el) => [el.id, newId('el')]));
  const groups = new Map<string, string>();
  // Per sheet, copies keep their stacking order and go above everything already there; ties in
  // document order (for elements from elsewhere, in the order given).
  const elements = draft.document.elements;
  const index = new Map(elements.map((el, i) => [el.id, i]));
  originals.forEach((el, i) => {
    if (!index.has(el.id)) index.set(el.id, i);
  });
  const places = new Map(originals.map((el) => [el.id, place(el)]));
  const stacked = [...originals].sort(
    (a, b) => a.z - b.z || (index.get(a.id) ?? 0) - (index.get(b.id) ?? 0),
  );
  const nextZ = new Map<string | null, number>();
  const zOf = new Map<string, number>();
  for (const el of stacked) {
    const parent = (places.get(el.id) as CopyPlace).parentId;
    const z = nextZ.get(parent) ?? maxZ(elements, parent) + 1;
    zOf.set(el.id, z);
    nextZ.set(parent, z + 1);
  }

  const copies = originals.map((el) => {
    const copy = structuredClone(el) as Element;
    const at = places.get(el.id) as CopyPlace;
    copy.id = newIds.get(el.id) as string;
    copy.parentId = at.parentId;
    copy.x = at.x;
    copy.y = at.y;
    copy.z = zOf.get(el.id) as number;
    if (copy.groupId !== undefined) {
      const group = groups.get(copy.groupId) ?? newId('g');
      groups.set(copy.groupId, group);
      copy.groupId = group;
    }
    if (copy.type === 'shape') {
      for (const end of ['startBinding', 'endBinding'] as const) {
        const binding = copy[end];
        if (!binding) continue;
        const target = newIds.get(binding.elementId);
        if (target) copy[end] = { ...binding, elementId: target };
        else delete copy[end];
      }
    }
    return copy;
  });
  // Blocks first: a line can only be added once the blocks it attaches to exist.
  for (const copy of copies) if (!isLine(copy)) draft.addElement(copy);
  for (const copy of copies) if (isLine(copy)) draft.addElement(copy);
  return copies.map((copy) => copy.id);
}

/**
 * Copies elements, `offset` px right and down, on top of everything in their sheet (see
 * `insertCopies`). With `parentId`, the copies go on that sheet (null: the canvas) instead, at the
 * same coordinates, which count from the sheet's corner: the same place on another page. Returns
 * the new ids, in the order of `ids`.
 */
export function duplicateElements(
  draft: Draft,
  ids: Iterable<string>,
  offset: number = DUPLICATE_OFFSET,
  parentId?: string | null,
): string[] {
  const originals: Frozen<Element>[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    const el = draft.element(id);
    if (el && !seen.has(id)) {
      seen.add(id);
      originals.push(el);
    }
  }
  return insertCopies(draft, originals, (el) => ({
    parentId: parentId === undefined ? el.parentId : parentId,
    x: el.x + offset,
    y: el.y + offset,
  }));
}
