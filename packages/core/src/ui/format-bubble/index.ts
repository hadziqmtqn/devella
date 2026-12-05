// The format bubble over selected words while typing: entries (what it holds) and format-bubble
// (wiring to the editor, placing). It draws with the quick-settings bubble's bar (ui/bubble).

import { FormatBubble, type FormatBubbleHost } from './format-bubble';

export type { FormatBubbleHost } from './format-bubble';

/** Puts the format bubble in `root` (the built-in UI's layer). Returns a function that removes it. */
export function mountFormatBubble(root: HTMLElement, host: FormatBubbleHost): () => void {
  const bubble = new FormatBubble(root, host);
  return () => bubble.destroy();
}
