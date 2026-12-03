// What a context menu is for: the blocks under the pointer (with the spec's selection rules), an
// empty spot on a page, or the empty canvas. Pure functions of the document, so the rules are
// tested without a DOM.

import type { Document, Element } from '../model';
import { type Box, type Point, unionBox, worldBox } from '../model/geometry';
import type { SpatialIndex } from '../render/spatial';
import { sheetAt, withGroups } from '../selection/commands';
import { elementsById, hitTest, originOf } from '../selection/hit';
import type { Frozen } from '../store';
import { tableCellAt } from '../table/hit';

/** What a context menu acts on. */
export type ContextTarget =
  | {
      kind: 'selection';
      /** The selection the menu acts on, already selected. */
      ids: readonly string[];
      /** The block under the pointer (for the keyboard, the first selected block). */
      element: string;
      /** On a table: the cell under the pointer (for the keyboard, the first cell). */
      cell?: { row: number; col: number };
    }
  | { kind: 'page'; sheet: string }
  | { kind: 'canvas' };

/** What opened a context menu: a right click, a long press on a touch screen, or the keyboard. */
export type ContextSource = 'pointer' | 'touch' | 'keyboard';

/** The `contextmenu` event: the editor asks its UI (or the host) to show a context menu. */
export interface ContextMenuEvent {
  /** Where to show it: screen px from the canvas's top-left corner. */
  screen: Point;
  /** The same spot in world units ("Insert here" puts blocks there). */
  world: Point;
  target: ContextTarget;
  source: ContextSource;
}

/** Screen px around the pointer that still hits a block, as the select tool. */
export const CONTEXT_HIT_PX = 6;

/**
 * The target at world point `at`, and the selection to show it with. A block that is not
 * selected is selected with its group; a block inside the selection keeps the selection; an empty
 * spot clears it.
 */
export function targetAt(
  doc: Frozen<Document>,
  index: SpatialIndex,
  at: Point,
  selected: readonly string[],
): { target: ContextTarget; selection: readonly string[] } {
  const el = hitTest(doc, index, at, CONTEXT_HIT_PX / doc.viewport.zoom);
  if (!el) {
    const sheet = sheetAt(doc, at);
    return {
      target: sheet ? { kind: 'page', sheet: sheet.id } : { kind: 'canvas' },
      selection: [],
    };
  }
  const ids = selected.includes(el.id) ? selected : withGroups(doc.elements, [el.id]);
  const cell = el.type === 'table' ? tableCellAt(el, originOf(doc, el), at) : null;
  return {
    target: { kind: 'selection', ids, element: el.id, ...(cell ? { cell } : {}) },
    selection: ids,
  };
}

/**
 * The target for Shift + F10 or the menu key: the selection when there is one, else what is at
 * world point `centre` (the middle of the screen). Also where the menu goes, in world units: the
 * middle of the selection.
 */
export function keyboardTarget(
  doc: Frozen<Document>,
  selected: readonly string[],
  centre: Point,
): { target: ContextTarget; at: Point } {
  const byId = elementsById(doc);
  const elements = selected
    .map((id) => byId.get(id))
    .filter((el): el is Frozen<Element> => el !== undefined);
  const first = elements[0];
  if (!first) {
    const sheet = sheetAt(doc, centre);
    return { target: sheet ? { kind: 'page', sheet: sheet.id } : { kind: 'canvas' }, at: centre };
  }
  const box = unionBox(elements.map((el) => worldBox(el, originOf(doc, el)))) as Box;
  const cell = first.type === 'table' ? { row: 0, col: 0 } : undefined;
  return {
    target: {
      kind: 'selection',
      ids: elements.map((el) => el.id),
      element: first.id,
      ...(cell ? { cell } : {}),
    },
    at: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  };
}
