// The marks on a drawn block while it is typed in: the editor's textarea shows the text, so the
// drawing hides it (all of it, or one part such as a table cell). And ink the eraser has passed
// over, shown faded until the press ends; and the page reading mode shows. Works on any DOM, no
// selectors.

/** How much of ink the eraser will take still shows while the eraser is down (the prototype's). */
export const FADED_OPACITY = 0.25;

/** Fades an element's node (`on`), or shows it as drawn again. */
export function markFaded(node: SVGElement | undefined, on: boolean): void {
  if (!node) return;
  if (on) node.setAttribute('opacity', String(FADED_OPACITY));
  else node.removeAttribute('opacity');
}

/**
 * Marks a recall cover's node as peeked open (`on`): the stylesheet shows a faint body and rim
 * only (tape/render.ts), or clears the mark.
 */
export function markPeeked(node: SVGElement | undefined, on: boolean): void {
  if (!node || node.hasAttribute('data-peek') === on) return;
  if (on) node.setAttribute('data-peek', '');
  else node.removeAttribute('data-peek');
}

/** Marks a sheet's node as the page reading mode shows (`read`), or clears the mark. */
export function markRead(node: SVGElement, read: boolean): void {
  if (node.hasAttribute('data-read') === read) return;
  if (read) node.setAttribute('data-read', '');
  else node.removeAttribute('data-read');
}

/**
 * Marks an element's node as being typed in (`part`: '' for all its text, or one part's id), or
 * clears the mark (null). A part is hidden with `visibility`; the stylesheet hides whole text.
 */
export function markEditing(node: SVGElement, part: string | null): void {
  for (const hidden of partsOf(node, (el) => el.getAttribute('data-editing-part') !== null)) {
    hidden.removeAttribute('data-editing-part');
    hidden.removeAttribute('visibility');
  }
  if (part === null) {
    node.removeAttribute('data-editing');
    return;
  }
  node.setAttribute('data-editing', part);
  if (part === '') return;
  for (const target of partsOf(node, (el) => el.getAttribute('data-part') === part)) {
    target.setAttribute('data-editing-part', '');
    target.setAttribute('visibility', 'hidden');
  }
}

// The descendants of `node` that `test` picks (no selector engine, so it runs on any DOM).
function partsOf(
  node: globalThis.Element,
  test: (el: globalThis.Element) => boolean,
): globalThis.Element[] {
  const found: globalThis.Element[] = [];
  const walk = (el: globalThis.Element) => {
    for (const child of Array.from(el.children ?? [])) {
      if (test(child)) found.push(child);
      walk(child);
    }
  };
  walk(node);
  return found;
}
