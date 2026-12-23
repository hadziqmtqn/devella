// The toolbar shrinks in steps as the editor gets narrower (spec, Antarmuka editor): "compact"
// (the corner bars go to icons; the toolbar itself is unchanged), "grouped" (the highlighter
// joins the pen's button), then "mobile": the toolbar stays in the top row, between the brand
// bar (only its Pages button left) and the actions bar (only ⋯ left), and scrolls sideways when
// it does not fit there (top-bars.ts; the prototype's mobile mode, 11 Dec). The editor's own
// width decides, not the window's, so an editor embedded in a narrow column shrinks too.

import { edgesOf, readBounds } from '../bounds';

export type ToolbarSize = 'full' | 'compact' | 'grouped' | 'mobile';

/**
 * Narrowest editor width, px, for each size. Below `grouped` the corner bars shrink to one or two
 * buttons: under 780 px the grouped toolbar no longer fits between the brand bar's wordmark and
 * the actions bar's three icons (top-bars.ts; it needs about 770 since the Hand joined, #226).
 */
export const TOOLBAR_STEPS = { full: 1100, compact: 900, grouped: 780 } as const;

/** The toolbar's size in an editor `width` px wide. */
export function toolbarSize(width: number): ToolbarSize {
  if (!(width > 0)) return 'full'; // not laid out yet
  if (width >= TOOLBAR_STEPS.full) return 'full';
  if (width >= TOOLBAR_STEPS.compact) return 'compact';
  if (width >= TOOLBAR_STEPS.grouped) return 'grouped';
  return 'mobile';
}

/** Whether a toolbar of `size` folds the highlighter into the pen's button. */
export function isGrouped(size: ToolbarSize): boolean {
  return size === 'grouped' || size === 'mobile';
}

/**
 * Watches the width the UI's `root` has for its parts (less its side insets) and calls `changed`
 * with the size, now and whenever it changes.
 * Returns a function that stops.
 */
export function watchSize(root: HTMLElement, changed: (size: ToolbarSize) => void): () => void {
  let size: ToolbarSize | null = null;
  const measure = () => {
    const { left, right } = edgesOf(readBounds(root));
    const next = toolbarSize(right - left);
    if (next === size) return;
    size = next;
    changed(next);
  };
  measure();
  const Observer = root.ownerDocument.defaultView?.ResizeObserver;
  if (!Observer) return () => {};
  const observer = new Observer(measure);
  observer.observe(root);
  return () => observer.disconnect();
}
