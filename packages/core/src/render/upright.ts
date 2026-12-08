// Natural letters at low detail (detail.ts): zoomed out below 45%, natural handwriting keeps its
// wavy baseline but stands its letters upright. Turned letters are repainted one by one, and with
// hundreds of natural blocks on screen a pan frame took WebKit ~57 ms instead of ~23 (#113); at
// that size a 3° lean can hardly be seen. Exports always draw full detail, so turned letters.
//
// The switch edits the drawn nodes in place and never replaces them: WebKit ties a trackpad pinch
// or scroll to the node under the pointer, and taking that node out of the DOM ends the gesture.
// A turned line's `<tspan>` carries `rotate` (one angle per letter); an upright one keeps the same
// angles in `data-rotate` (richtext/render.ts draws it so), so either way round the switch needs
// nothing but the node.

import type { Element as Block } from '../model';
import type { Frozen } from '../store';
import type { Detail } from './detail';

/** Where an upright line keeps its letters' angles. */
export const UPRIGHT_ROTATE = 'data-rotate';

/** Whether `el` draws natural letters upright at `detail` (absent: full, as in exports). */
export function lettersUpright(el: Frozen<Block>, detail: Detail | undefined): boolean {
  return detail === 'low' && writesNaturally(el);
}

/** Whether `el`'s text is natural handwriting: a block's style, or a shape's label. */
export function writesNaturally(el: Frozen<Block>): boolean {
  if (el.type === 'shape') return el.label?.style.natural === true;
  return 'style' in el && el.style.natural === true;
}

/** Natural letters for block `el` at `detail`, or none when it writes uniformly. */
export function naturalOf(
  el: Frozen<Block>,
  detail: Detail | undefined,
): { seed: string; upright: boolean } | undefined {
  return writesNaturally(el) ? { seed: el.id, upright: lettersUpright(el, detail) } : undefined;
}

/** Stands the natural letters inside `node` upright, or turns them again. */
export function setUpright(node: Element, upright: boolean): void {
  const [from, to] = upright ? ['rotate', UPRIGHT_ROTATE] : [UPRIGHT_ROTATE, 'rotate'];
  for (const tspan of tspansWith(node, from)) {
    const angles = tspan.getAttribute(from);
    if (angles === null) continue;
    tspan.setAttribute(to, angles);
    tspan.removeAttribute(from);
  }
}

// The `<tspan>`s under `node` with attribute `name`.
function tspansWith(node: Element, name: string): Element[] {
  const found: Element[] = [];
  const walk = (el: Element) => {
    for (const child of Array.from(el.children)) {
      if (child.tagName.toLowerCase() === 'tspan' && child.hasAttribute(name)) found.push(child);
      walk(child);
    }
  };
  walk(node);
  return found;
}
