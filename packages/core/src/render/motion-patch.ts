// Natural letters stand upright while the view moves and turn once it settles (motion.ts). The
// switch edits the drawn nodes in place and never replaces them: WebKit ties a trackpad pinch or
// scroll to the node under the pointer, and taking that node out of the DOM ends the gesture.
// Over a natural sticky note, every pinch broke into 50-130 ms pieces that barely zoomed (#113).
//
// A turned line's `<tspan>` carries `rotate` (one angle per letter); an upright one keeps the same
// angles in `data-rotate` (richtext/render.ts draws it so while moving), so either way round the
// switch needs nothing but the node.

/** Where an upright line keeps its letters' angles. */
export const UPRIGHT_ROTATE = 'data-rotate';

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
