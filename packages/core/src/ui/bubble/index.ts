// The quick-settings bubble: model (bar entries), contents (which settings each kind of block
// gets), bar (drawing entries and the open row, shared with the tool strip), place (where it
// goes), icons, style, and bubble (wiring to the editor).

import { Bubble, type BubbleHost } from './bubble';

export { BAR_STYLE } from './style';

/** Puts the bubble in `root` (the built-in UI's layer). Returns a function that removes it. */
export function mountBubble(root: HTMLElement, host: BubbleHost): () => void {
  const bubble = new Bubble(root, host);
  return () => bubble.destroy();
}
