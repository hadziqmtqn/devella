// Which block a line end at a point attaches to, and to which of its rows: the topmost block the
// point is inside, or else the smallest one within a few px of it (as the prototype's
// `bindTargetAt`). Tested in each block's own frame, so a turned block takes ends on itself, not
// on its bounding box. Alt skips all of this (the tools and handles check it).

import type { Binding, Document, Element } from '../model';
import { contains, localBox, type Point, toLocal } from '../model/geometry';
import type { SpatialIndex } from '../render/spatial';
import { drawRanks, elementsById, originOf } from '../selection/hit';
import type { Frozen } from '../store';
import { tableRowAt } from '../table/hit';
import { canBind } from './attach';

/** Screen px around a block where a line end still attaches to it. */
export const BIND_PX = 10;

/**
 * The block a line end at world point `at` attaches to, or null. `margin` is in world units;
 * blocks in `skip` (the line's other block) are passed over. `index` must be in step with `doc`.
 */
export function bindTargetAt(
  doc: Frozen<Document>,
  index: SpatialIndex,
  at: Point,
  margin: number,
  skip: ReadonlySet<string> = new Set(),
): Frozen<Element> | null {
  const near = index.search({
    x: at.x - margin,
    y: at.y - margin,
    width: 2 * margin,
    height: 2 * margin,
  });
  if (near.size === 0) return null;
  const byId = elementsById(doc);
  const ranks = drawRanks(doc);
  const candidates = [...near]
    .map((id) => byId.get(id))
    .filter((el): el is Frozen<Element> => canBind(el) && !skip.has((el as Frozen<Element>).id))
    .sort((a, b) => (ranks.get(b.id) ?? 0) - (ranks.get(a.id) ?? 0));
  let best: Frozen<Element> | null = null;
  let area = Infinity;
  for (const el of candidates) {
    const box = localBox(el);
    const p = toLocal(el, originOf(doc, el), at);
    if (contains(box, p.x, p.y)) return el;
    if (contains(box, p.x, p.y, margin) && box.width * box.height < area) {
      best = el;
      area = box.width * box.height;
    }
  }
  return best;
}

/** What an end at world point `at` stores when it attaches to `el`: the block, and a table's row. */
export function bindingAt(doc: Frozen<Document>, el: Frozen<Element>, at: Point): Binding {
  const row = el.type === 'table' ? tableRowAt(el, originOf(doc, el), at) : null;
  return row === null ? { elementId: el.id } : { elementId: el.id, row };
}

/** The overlay's hint for an end attaching to `binding` (none when it attaches to nothing). */
export function bindHint(
  binding: Binding | null | undefined,
): { id: string; row?: number } | undefined {
  if (!binding) return undefined;
  return binding.row === undefined
    ? { id: binding.elementId }
    : { id: binding.elementId, row: binding.row };
}
