// What can be done to selected elements: move, duplicate, delete, lock, and moving a block to the
// sheet it was dropped on. Each works on a Draft, so it runs inside one store change (one undo
// step) and without a DOM.

import { bakeLine } from '../lines/sync';
import type { Document, Element, Sheet } from '../model';
import { newId } from '../model';
import { centerOf, contains, isLine, type Point, worldBox } from '../model/geometry';
import { pageOrder, sheetOrigins } from '../pages';
import type { Draft, Frozen } from '../store';

/** How far a duplicate lands from its original, right and down. */
export const DUPLICATE_OFFSET = 16;

/** Existing elements among `ids` that are not locked, without repeats. */
export function unlockedIds(draft: Draft, ids: Iterable<string>): string[] {
  const out = new Set<string>();
  for (const id of ids) {
    const el = draft.element(id);
    if (el && !el.locked) out.add(id);
  }
  return [...out];
}

/**
 * Lines among `ids` let go of blocks that are not in `ids`: a line dragged on its own no longer
 * connects them. Lines moved together with their blocks stay attached. A line that lets go keeps
 * the ends its blocks gave it.
 */
export function detachMovedLines(draft: Draft, ids: ReadonlySet<string>): void {
  for (const id of ids) {
    const el = draft.element(id);
    if (el?.type !== 'shape') continue;
    const start = el.startBinding && !ids.has(el.startBinding.elementId);
    const end = el.endBinding && !ids.has(el.endBinding.elementId);
    if (!start && !end) continue;
    bakeLine(draft, id);
    draft.updateElement(id, (edit) => {
      if (edit.type !== 'shape') return;
      if (start) delete edit.startBinding;
      if (end) delete edit.endBinding;
    });
  }
}

/** Moves elements by `dx`, `dy`. Locked ones stay. Returns the ids that moved. */
export function moveElements(
  draft: Draft,
  ids: Iterable<string>,
  dx: number,
  dy: number,
): string[] {
  const moving = unlockedIds(draft, ids);
  if (moving.length === 0 || (dx === 0 && dy === 0)) return [];
  detachMovedLines(draft, new Set(moving));
  for (const id of moving) {
    draft.updateElement(id, (el) => {
      el.x += dx;
      el.y += dy;
    });
  }
  return moving;
}

/**
 * Puts each element on the sheet under its centre, or on the canvas when there is none, keeping
 * where it is on screen: `parentId` changes and its coordinates move to the new sheet's frame. An
 * element that changes sheet goes on top of the ones already there.
 */
export function reparent(draft: Draft, ids: Iterable<string>): void {
  const doc = draft.document;
  const origins = sheetOrigins(doc);
  for (const id of ids) {
    const el = draft.element(id);
    if (!el) continue;
    const from = el.parentId === null ? undefined : origins.get(el.parentId);
    const to = sheetAt(doc, centerOf(worldBox(el, from)))?.id ?? null;
    const current = from === undefined ? null : el.parentId;
    if (to === current) continue;
    const next = to === null ? undefined : origins.get(to);
    const top = maxZ(draft.document.elements, to) + 1;
    draft.updateElement(id, (edit) => {
      edit.parentId = to;
      edit.x += (from?.x ?? 0) - (next?.x ?? 0);
      edit.y += (from?.y ?? 0) - (next?.y ?? 0);
      edit.z = top;
    });
  }
}

/** The topmost sheet under world point `p`, as drawn; undefined over the bare canvas. */
export function sheetAt(doc: Frozen<Document>, p: Point): Frozen<Sheet> | undefined {
  const origins = sheetOrigins(doc);
  // Later sheets are drawn over earlier ones; in notebook layout pages do not overlap.
  const sheets = doc.layout.mode === 'notebook' ? pageOrder(doc) : doc.sheets;
  for (let i = sheets.length - 1; i >= 0; i--) {
    const sheet = sheets[i] as Frozen<Sheet>;
    const at = origins.get(sheet.id) ?? sheet;
    if (contains({ ...at, width: sheet.width, height: sheet.height }, p.x, p.y)) return sheet;
  }
  return undefined;
}

/** The highest `z` among the elements in `parentId` (a sheet, or null for the canvas); 0 if none. */
export function maxZ(elements: readonly Frozen<Element>[], parentId: string | null): number {
  let z = 0;
  for (const el of elements) if (el.parentId === parentId) z = Math.max(z, el.z);
  return z;
}

/**
 * Copies elements, `offset` px right and down, on top of everything in their sheet. Copies get
 * new ids; a copied line stays attached only to blocks copied with it, and a copied group is a
 * new group. Returns the new ids, in the order of `ids`.
 */
export function duplicateElements(
  draft: Draft,
  ids: Iterable<string>,
  offset: number = DUPLICATE_OFFSET,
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
  if (originals.length === 0) return [];

  const newIds = new Map(originals.map((el) => [el.id, newId('el')]));
  const groups = new Map<string, string>();
  // Per sheet, copies keep their stacking order and go above everything already there.
  const elements = draft.document.elements;
  const index = new Map(elements.map((el, i) => [el.id, i]));
  const stacked = [...originals].sort(
    (a, b) => a.z - b.z || (index.get(a.id) ?? 0) - (index.get(b.id) ?? 0),
  );
  const nextZ = new Map<string | null, number>();
  const zOf = new Map<string, number>();
  for (const el of stacked) {
    const z = nextZ.get(el.parentId) ?? maxZ(elements, el.parentId) + 1;
    zOf.set(el.id, z);
    nextZ.set(el.parentId, z + 1);
  }

  const copies = originals.map((el) => {
    const copy = structuredClone(el) as Element;
    copy.id = newIds.get(el.id) as string;
    copy.x += offset;
    copy.y += offset;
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
 * Deletes elements and the lines attached to them. Locked elements are kept: unlock them first.
 * Returns the ids removed, lines included.
 */
export function deleteElements(draft: Draft, ids: Iterable<string>): string[] {
  return draft.removeElements(unlockedIds(draft, ids));
}

/** Locks or unlocks elements. Returns whether any changed. */
export function setLocked(draft: Draft, ids: Iterable<string>, locked: boolean): boolean {
  let changed = false;
  for (const id of new Set(ids)) {
    const el = draft.element(id);
    if (!el || el.locked === locked) continue;
    draft.updateElement(id, (edit) => {
      edit.locked = locked;
    });
    changed = true;
  }
  return changed;
}

/** Ids plus every element sharing a group with one of them. */
export function withGroups(elements: readonly Frozen<Element>[], ids: Iterable<string>): string[] {
  const out = new Set(ids);
  const groups = new Set<string>();
  for (const el of elements) if (el.groupId !== undefined && out.has(el.id)) groups.add(el.groupId);
  if (groups.size === 0) return [...out];
  for (const el of elements) if (el.groupId !== undefined && groups.has(el.groupId)) out.add(el.id);
  return [...out];
}
