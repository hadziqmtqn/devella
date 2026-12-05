// Group and ungroup (Gabungkan and Pisahkan). Elements with the same `groupId` are selected and
// moved together. Groups do not nest: grouping elements from several groups makes one new group.
// Draft functions, so each runs inside one store change: one undo step. No schema change: the
// `groupId` field has been in the document since schema 1.

import type { Document } from '../model';
import { newId } from '../model/create';
import { withGroups } from '../selection/commands';
import type { Draft, Frozen } from '../store';

/** Ids of existing elements among `ids`, with the rest of their groups. */
function members(doc: Frozen<Document>, ids: Iterable<string>): string[] {
  const known = new Set(doc.elements.map((el) => el.id));
  return withGroups(
    doc.elements,
    [...ids].filter((id) => known.has(id)),
  );
}

/** Whether elements `ids` would make a new group: two or more, not already one group. */
export function canGroup(doc: Frozen<Document>, ids: Iterable<string>): boolean {
  const all = new Set(members(doc, ids));
  if (all.size < 2) return false;
  const groups = new Set(doc.elements.filter((el) => all.has(el.id)).map((el) => el.groupId));
  return groups.size > 1 || groups.has(undefined);
}

/** Whether any of elements `ids` is in a group. */
export function canUngroup(doc: Frozen<Document>, ids: Iterable<string>): boolean {
  const chosen = new Set(ids);
  return doc.elements.some((el) => chosen.has(el.id) && el.groupId !== undefined);
}

/**
 * Puts elements `ids`, with the rest of any group they are in, into one new group. Returns its id,
 * or null when there are fewer than two elements or they already are one group.
 */
export function groupElements(draft: Draft, ids: Iterable<string>): string | null {
  const chosen = [...ids];
  if (!canGroup(draft.document, chosen)) return null;
  const group = newId('g');
  for (const id of members(draft.document, chosen)) {
    draft.updateElement(id, (el) => {
      el.groupId = group;
    });
  }
  return group;
}

/** Takes elements `ids` and the rest of their groups out of those groups. Returns the ids freed. */
export function ungroupElements(draft: Draft, ids: Iterable<string>): string[] {
  const freed: string[] = [];
  for (const id of members(draft.document, ids)) {
    if (draft.element(id)?.groupId === undefined) continue;
    draft.updateElement(id, (el) => {
      delete el.groupId;
    });
    freed.push(id);
  }
  return freed;
}
