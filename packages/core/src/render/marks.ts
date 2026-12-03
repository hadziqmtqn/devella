// The marks on a drawn block while it is typed in: the editor's textarea shows the text, so the
// drawing hides it (all of it, or one part such as a table cell). Works on any DOM, no selectors.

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
