// Stacking order: bring elements to the front or forward, send them backward or to the back,
// within their own sheet (or the canvas). A Draft function, so it runs inside one store change.

import type { Element } from '../model';
import { type Box, intersects, worldBox } from '../model/geometry';
import { sheetOrigins } from '../pages';
import type { Draft, Frozen } from '../store';

/**
 * `front` and `back` go above or below everything on their sheet; `forward` and `backward` go one
 * step, past the nearest element above or below that overlaps them.
 */
export type ArrangeOrder = 'front' | 'forward' | 'backward' | 'back';

const ORDERS: readonly unknown[] = ['front', 'forward', 'backward', 'back'];

/** Whether `order` is an `ArrangeOrder`. */
export function isArrangeOrder(order: unknown): order is ArrangeOrder {
  return ORDERS.includes(order);
}

/**
 * Restacks elements `ids` on each of their sheets; `front` and `back` keep their order among
 * themselves. Returns whether anything moved. A sheet whose order changes has its elements
 * numbered again from 0, bottom first.
 */
export function arrangeElements(draft: Draft, ids: Iterable<string>, order: ArrangeOrder): boolean {
  const doc = draft.document;
  const chosen = new Set([...ids].filter((id) => draft.element(id)));
  if (chosen.size === 0) return false;
  const parents = new Set([...chosen].map((id) => (draft.element(id) as Frozen<Element>).parentId));
  const position = new Map(doc.elements.map((el, i) => [el.id, i]));
  const origins = sheetOrigins(doc);
  let changed = false;
  for (const parent of parents) {
    // As drawn, bottom first: by z, ties in list order.
    const stack = doc.elements
      .filter((el) => el.parentId === parent)
      .sort((a, b) => a.z - b.z || (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0));
    const origin = parent === null ? undefined : origins.get(parent);
    const boxes = new Map(stack.map((el) => [el.id, worldBox(el, origin)]));
    const next = restack(stack, chosen, order, boxes);
    if (next.every((el, i) => el === stack[i])) continue;
    changed = true;
    next.forEach((el, z) => {
      if (el.z === z) return;
      draft.updateElement(el.id, (edit) => {
        edit.z = z;
      });
    });
  }
  return changed;
}

function restack(
  stack: Frozen<Element>[],
  chosen: ReadonlySet<string>,
  order: ArrangeOrder,
  boxes: ReadonlyMap<string, Box>,
): Frozen<Element>[] {
  const picked = (el: Frozen<Element>) => chosen.has(el.id);
  if (order === 'front') return [...stack.filter((el) => !picked(el)), ...stack.filter(picked)];
  if (order === 'back') return [...stack.filter(picked), ...stack.filter((el) => !picked(el))];
  const out = [...stack];
  const overlaps = (a: Frozen<Element>, b: Frozen<Element>) =>
    intersects(boxes.get(a.id) as Box, boxes.get(b.id) as Box);
  if (order === 'forward') {
    // Top down, so a chosen element never jumps over one moved before it.
    for (let i = out.length - 2; i >= 0; i--) {
      const el = out[i] as Frozen<Element>;
      if (!picked(el)) continue;
      let j = i + 1;
      while (
        j < out.length &&
        (picked(out[j] as Frozen<Element>) || !overlaps(el, out[j] as Frozen<Element>))
      )
        j++;
      if (j === out.length) continue;
      out.splice(i, 1);
      out.splice(j, 0, el);
    }
  } else {
    for (let i = 1; i < out.length; i++) {
      const el = out[i] as Frozen<Element>;
      if (!picked(el)) continue;
      let j = i - 1;
      while (
        j >= 0 &&
        (picked(out[j] as Frozen<Element>) || !overlaps(el, out[j] as Frozen<Element>))
      )
        j--;
      if (j < 0) continue;
      out.splice(i, 1);
      out.splice(j, 0, el);
    }
  }
  return out;
}
