// Keeping the scene's DOM in step with the document cheaply: nodes are moved only when out of
// place, and a change that only pans or zooms is told apart from one that edits.

import type { Document } from '../model';
import type { Frozen } from '../store';

// Makes `nodes`, in this order, the children of `container`, moving only nodes that are out of
// place. Children not in `nodes` (deleted, or culled) are taken out first: left in, the ones
// before the kept nodes (a strip that scrolled away) would make every kept node look out of place
// and move.
export function arrange(container: SVGElement, nodes: readonly SVGElement[]): void {
  const keep = new Set<Node>(nodes);
  let child = container.firstChild;
  while (child) {
    const next = child.nextSibling;
    if (!keep.has(child)) container.removeChild(child);
    child = next;
  }
  let cursor = container.firstChild;
  for (const node of nodes) {
    if (node === cursor) cursor = cursor.nextSibling;
    else container.insertBefore(node, cursor);
  }
}

/** True when `b` differs from `a` in nothing but the viewport (a pan or zoom). */
export function onlyViewport(a: Frozen<Document>, b: Frozen<Document>): boolean {
  for (const key of Object.keys(b) as (keyof Document)[]) {
    if (key !== 'viewport' && a[key] !== b[key]) return false;
  }
  return true;
}
