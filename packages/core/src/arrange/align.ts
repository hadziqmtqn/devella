// Align and distribute, from the spec's "Menu konteks" (Ratakan and Samakan jarak, with more than
// one block). Draft functions, so each runs inside one store change: one undo step.

import type { Document } from '../model';
import { type Box, unionBox } from '../model/geometry';
import { sheetBox } from '../pages';
import { moveElements } from '../selection/commands';
import type { Draft, Frozen } from '../store';
import { type Unit, unitsOf } from './units';

export type AlignEdge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export type DistributeAxis = 'horizontal' | 'vertical';

const EDGES: readonly unknown[] = ['left', 'center', 'right', 'top', 'middle', 'bottom'];
const AXES: readonly unknown[] = ['horizontal', 'vertical'];

export function isAlignEdge(value: unknown): value is AlignEdge {
  return EDGES.includes(value);
}

export function isDistributeAxis(value: unknown): value is DistributeAxis {
  return AXES.includes(value);
}

/**
 * How many things elements `ids` are to align or distribute: a group counts once, and a line
 * attached to a block not at all. Align needs 2, distribute 3.
 */
export function alignCount(doc: Frozen<Document>, ids: Iterable<string>): number {
  return unitsOf(doc, ids).length;
}

// Where `box`'s edge (or middle) is along the edge's axis.
function edgeOf(box: Box, edge: AlignEdge): number {
  switch (edge) {
    case 'left':
      return box.x;
    case 'center':
      return box.x + box.width / 2;
    case 'right':
      return box.x + box.width;
    case 'top':
      return box.y;
    case 'middle':
      return box.y + box.height / 2;
    default:
      return box.y + box.height;
  }
}

const horizontal = (edge: AlignEdge) => edge === 'left' || edge === 'center' || edge === 'right';

function move(draft: Draft, unit: Unit, dx: number, dy: number): boolean {
  if (unit.fixed || (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9)) return false;
  return moveElements(draft, unit.ids, dx, dy).length > 0;
}

// The page a lone unit sits on, in world coordinates (the prototype's "Align on the page"); none
// when it is loose on the canvas.
function pageOf(doc: Frozen<Document>, unit: Unit): Box | null {
  const byId = new Map(doc.elements.map((el) => [el.id, el]));
  for (const id of unit.ids) {
    const parent = byId.get(id)?.parentId;
    const sheet = parent ? doc.sheets.find((s) => s.id === parent) : undefined;
    if (sheet) return sheetBox(doc, sheet);
  }
  return null;
}

/**
 * Lines up elements `ids` on one edge, or the middle, of the box around them all; a single block
 * or group on a page, on that edge of the page. Groups move as one; locked elements stay. Returns
 * whether anything moved.
 */
export function alignElements(draft: Draft, ids: Iterable<string>, edge: AlignEdge): boolean {
  const units = unitsOf(draft.document, ids);
  const frame =
    units.length === 1
      ? pageOf(draft.document, units[0] as Unit)
      : unionBox(units.map((u) => u.box));
  if (!frame || units.length === 0) return false;
  const target = edgeOf(frame, edge);
  let moved = false;
  for (const unit of units) {
    const d = target - edgeOf(unit.box, edge);
    if (horizontal(edge) ? move(draft, unit, d, 0) : move(draft, unit, 0, d)) moved = true;
  }
  return moved;
}

/**
 * Spaces elements `ids` evenly along an axis: the first and last stay, and the ones between move so
 * the gaps between neighbours are equal. When they are too wide to leave gaps, their centres are
 * spaced evenly instead. Groups move as one; locked elements stay. Needs three units or more.
 * Returns whether anything moved.
 */
export function distributeElements(
  draft: Draft,
  ids: Iterable<string>,
  axis: DistributeAxis,
): boolean {
  const units = unitsOf(draft.document, ids);
  if (units.length < 3) return false;
  const x = axis === 'horizontal';
  const start = (b: Box) => (x ? b.x : b.y);
  const size = (b: Box) => (x ? b.width : b.height);
  const centre = (b: Box) => start(b) + size(b) / 2;
  const sorted = [...units].sort(
    (a, b) => centre(a.box) - centre(b.box) || start(a.box) - start(b.box),
  );
  const first = sorted[0] as Unit;
  const last = sorted[sorted.length - 1] as Unit;
  const span = start(last.box) + size(last.box) - start(first.box);
  const total = sorted.reduce((sum, u) => sum + size(u.box), 0);
  const gap = (span - total) / (sorted.length - 1);
  let moved = false;
  if (gap >= 0) {
    let at = start(first.box) + size(first.box) + gap;
    for (const unit of sorted.slice(1, -1)) {
      const d = at - start(unit.box);
      if (x ? move(draft, unit, d, 0) : move(draft, unit, 0, d)) moved = true;
      at += size(unit.box) + gap;
    }
  } else {
    const from = centre(first.box);
    const step = (centre(last.box) - from) / (sorted.length - 1);
    sorted.slice(1, -1).forEach((unit, i) => {
      const d = from + step * (i + 1) - centre(unit.box);
      if (x ? move(draft, unit, d, 0) : move(draft, unit, 0, d)) moved = true;
    });
  }
  return moved;
}
