// Making connected blocks and their connectors: Draft functions, so each runs inside one store
// change (one undo step). The connector is a line from the line module (#15): an S-curve with no
// arrowhead whose ends attach to both blocks, so the store's line sync puts its ends on their
// edges. It takes its parent's stroke and sits under both blocks.

import { canBind } from '../lines/attach';
import { addLine, DEFAULT_LINE, type LineDefaults } from '../lines/commands';
import { newId } from '../model/create';
import { type Box, centerOf, localBox, type Point, worldBox } from '../model/geometry';
import type { Element } from '../model/types';
import { sheetOrigins } from '../pages';
import { maxZ, sheetAt } from '../selection/commands';
import { originOf } from '../selection/hit';
import { newSeed } from '../shapes/commands';
import type { Draft, Frozen } from '../store';
import { boxAt, type ConnectSide, canConnect, childBox } from './placement';

/** How a connector from `parent` looks: its stroke colour and sloppiness, an S-curve, no head. */
export function connectorLook(parent: Frozen<Element>): LineDefaults {
  const shape = parent.type === 'shape' ? parent : null;
  return {
    ...DEFAULT_LINE,
    stroke: shape?.stroke ?? 'auto',
    strokeStyle: shape?.strokeStyle ?? 'neat',
    wobble: shape?.wobble ?? DEFAULT_LINE.wobble,
    strokeDash: 'solid',
    route: 'smooth',
  };
}

/**
 * A copy of `parent` with nothing typed in it: the same kind, colours, style and size, a new id
 * (and seed), not locked, turned or grouped. A shape keeps its label's style with no words.
 */
function blankCopy(parent: Frozen<Element>): Element {
  const copy = structuredClone(parent) as Element;
  copy.id = newId('el');
  copy.locked = false;
  copy.rotation = 0;
  delete copy.groupId;
  if (copy.type === 'shape') {
    copy.seed = newSeed();
    if (copy.label) copy.label.text = '';
  } else if (copy.type === 'note') {
    copy.text = '';
  }
  return copy;
}

const round = (n: number) => Math.round(n * 100) / 100;

// Moves `el` so its box lands on world box `box`, on the sheet under the box's centre (or the
// canvas), on top of what is there.
function placeAt(draft: Draft, el: Element, box: Box): void {
  const doc = draft.document;
  const own = localBox(el);
  const sheet = sheetAt(doc, centerOf(box));
  const o = sheet ? (sheetOrigins(doc).get(sheet.id) ?? sheet) : { x: 0, y: 0 };
  el.parentId = sheet?.id ?? null;
  el.x = round(el.x + box.x - o.x - own.x);
  el.y = round(el.y + box.y - o.y - own.y);
  el.z = maxZ(doc.elements, el.parentId) + 1;
}

/** What `addConnected` made. */
export interface Connected {
  /** The new block. */
  block: string;
  /** The connector from the parent to it. */
  line: string;
}

/**
 * Adds a block like `parentId` on its `side` (or centred on world point `at`, where it was
 * dropped), joined to it by a connector. Null when the parent can't have connected blocks (see
 * `canConnect`).
 */
export function addConnected(
  draft: Draft,
  parentId: string,
  side: ConnectSide,
  at?: Point | null,
): Connected | null {
  const parent = draft.element(parentId);
  if (!canConnect(parent)) return null;
  const child = blankCopy(parent);
  const own = localBox(child);
  const size = { width: own.width, height: own.height };
  const box = at ? boxAt(at, size) : childBox(draft.document, parent, side, size);
  placeAt(draft, child, box);
  draft.addElement(child);
  const line = connectBlocks(draft, parentId, child.id);
  return line ? { block: child.id, line } : null;
}

/**
 * Joins block `fromId` to block `toId` with a connector in `fromId`'s look, under both blocks
 * (on `fromId`'s sheet). Returns its id, or null when either is not a block that takes lines or
 * they are the same block.
 */
export function connectBlocks(draft: Draft, fromId: string, toId: string): string | null {
  const from = draft.element(fromId);
  const to = draft.element(toId);
  if (fromId === toId || !canBind(from) || !canBind(to)) return null;
  const doc = draft.document;
  const id = addLine(
    draft,
    'line',
    centerOf(worldBox(from, originOf(doc, from))),
    centerOf(worldBox(to, originOf(doc, to))),
    connectorLook(from),
    { startBinding: { elementId: fromId }, endBinding: { elementId: toId } },
  );
  // Below the lower of the two blocks that share its sheet. The ends are worked out again from
  // the blocks after the change, in that sheet's coordinates.
  const zs = [from, to].filter((el) => el.parentId === from.parentId).map((el) => el.z);
  draft.updateElement(id, (edit) => {
    edit.parentId = from.parentId;
    edit.z = Math.min(...zs) - 1;
  });
  return id;
}
