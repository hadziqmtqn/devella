// The tool strip: model (what each tool's strip holds), recent (recent custom colours) and strip
// (wiring to the editor). It is drawn by the bubble's bar and shares its style.

import { Strip, type StripHost } from './strip';

/** Puts the tool strip in `root` (the built-in UI's layer). Returns a function that removes it. */
export function mountStrip(root: HTMLElement, host: StripHost): () => void {
  const strip = new Strip(root, host);
  return () => strip.destroy();
}
