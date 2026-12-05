// What a block being typed in is drawn on, read back from where the scene drew it, so the typing
// surface matches it: its palette (loose on a dark canvas, the scene marks its layer
// `data-tone="dark"` and colours are derived tones) and its automatic ink, from the stylesheet
// (paper, canvas colour or theme) through `--devella-ink`.

import { AS_CHOSEN, DARK_CANVAS, type Palette } from '../color';
import { INK } from '../render/text';

/** The palette and automatic ink of block `id` as drawn in `svg` (inside `container`). */
export function drawnOn(
  svg: SVGSVGElement,
  container: HTMLElement,
  id: string,
): { palette: Palette; ink: () => string } {
  const node = svg.querySelector?.(`[data-id="${CSS.escape(id)}"]`);
  const layer = node?.closest?.('[data-layer="loose"]');
  const palette = layer?.getAttribute('data-tone') === 'dark' ? DARK_CANVAS : AS_CHOSEN;
  const ink = () => {
    const win = container.ownerDocument.defaultView;
    const value = node && win?.getComputedStyle(node).getPropertyValue('--devella-ink').trim();
    return value || INK.dark;
  };
  return { palette, ink };
}
