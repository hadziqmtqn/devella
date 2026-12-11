// The toolbar shrinks in steps as the editor gets narrower (spec, Antarmuka editor): "compact"
// (the corner bars go to icons; the toolbar itself is unchanged), "grouped" (the highlighter
// joins the pen's button), then "bottom" (the toolbar moves to the bottom edge and scrolls
// sideways; its menus open upwards). The editor's own width decides, not the window's, so an
// editor embedded in a narrow column shrinks too.

export type ToolbarSize = 'full' | 'compact' | 'grouped' | 'bottom';

/**
 * Narrowest editor width, px, for each size. Below `grouped` the toolbar is at the bottom: under
 * 700 px it no longer fits between the brand bar's wordmark and the actions bar (top-bars.ts).
 */
export const TOOLBAR_STEPS = { full: 1100, compact: 900, grouped: 700 } as const;

/** The toolbar's size in an editor `width` px wide. */
export function toolbarSize(width: number): ToolbarSize {
  if (!(width > 0)) return 'full'; // not laid out yet
  if (width >= TOOLBAR_STEPS.full) return 'full';
  if (width >= TOOLBAR_STEPS.compact) return 'compact';
  if (width >= TOOLBAR_STEPS.grouped) return 'grouped';
  return 'bottom';
}

/** Whether a toolbar of `size` folds the highlighter into the pen's button. */
export function isGrouped(size: ToolbarSize): boolean {
  return size === 'grouped' || size === 'bottom';
}

/**
 * Watches `target`'s width and calls `changed` with the size, now and whenever it changes.
 * Returns a function that stops.
 */
export function watchSize(target: HTMLElement, changed: (size: ToolbarSize) => void): () => void {
  let size: ToolbarSize | null = null;
  const measure = () => {
    const next = toolbarSize(target.getBoundingClientRect?.().width ?? 0);
    if (next === size) return;
    size = next;
    changed(next);
  };
  measure();
  const Observer = target.ownerDocument.defaultView?.ResizeObserver;
  if (!Observer) return () => {};
  const observer = new Observer(measure);
  observer.observe(target);
  return () => observer.disconnect();
}
