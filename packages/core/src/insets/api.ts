import { type ResolvedUiInsets, resolveInsets, type UiInsets } from './insets';

export interface InsetCommands {
  /** The room the built-in UI and the watermark keep clear at each edge (safe areas not counted). */
  getUiInsets(): ResolvedUiInsets;
  /**
   * Sets the room the built-in UI and the watermark keep clear at each edge, for example when a
   * host's bar shows, hides or changes size. Replaces the insets set before: an edge left out is 0.
   * Reading mode fits its page in the room they leave. The canvas keeps filling the editor, and
   * exports do not change.
   */
  setUiInsets(insets: UiInsets): void;
}

/** The commands, and `apply` called with the insets each time they are set. */
export function createInsetCommands(
  start: UiInsets | undefined,
  apply: (insets: ResolvedUiInsets) => void,
): InsetCommands {
  let current = resolveInsets(start);
  return {
    getUiInsets: () => ({ ...current }),
    setUiInsets(insets) {
      current = resolveInsets(insets);
      apply(current);
    },
  };
}
