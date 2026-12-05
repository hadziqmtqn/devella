// What align and distribute move: units. A group counts as one unit, any other element as one on
// its own. A line attached to a block is no unit: it follows its blocks. Boxes are in world
// coordinates, so blocks on different pages line up as drawn.

import type { Document, Element } from '../model';
import { type Box, isLine, unionBox, worldBox } from '../model/geometry';
import { sheetOrigins } from '../pages';
import { withGroups } from '../selection/commands';
import type { Frozen } from '../store';

export interface Unit {
  ids: string[];
  box: Box;
  /** Holds a locked element: it stays where it is, but still counts for the selection's box. */
  fixed: boolean;
}

const attached = (el: Frozen<Element>) =>
  isLine(el) && (el.startBinding !== undefined || el.endBinding !== undefined);

/** The units among elements `ids` and their groups. */
export function unitsOf(doc: Frozen<Document>, ids: Iterable<string>): Unit[] {
  const origins = sheetOrigins(doc);
  const byId = new Map(doc.elements.map((el) => [el.id, el]));
  const chosen = withGroups(
    doc.elements,
    [...ids].filter((id) => byId.has(id)),
  );
  const byKey = new Map<string, Frozen<Element>[]>();
  for (const id of chosen) {
    const el = byId.get(id) as Frozen<Element>;
    if (attached(el)) continue;
    const key = el.groupId === undefined ? `el:${el.id}` : `g:${el.groupId}`;
    const list = byKey.get(key) ?? [];
    list.push(el);
    byKey.set(key, list);
  }
  return [...byKey.values()].map((els) => ({
    ids: els.map((el) => el.id),
    box: unionBox(
      els.map((el) => worldBox(el, el.parentId === null ? undefined : origins.get(el.parentId))),
    ) as Box,
    fixed: els.some((el) => el.locked),
  }));
}
