// The small colour bar under the pen and highlighter buttons (the prototype's `updateToolSwatches`):
// the colour they draw with next. The pen's `auto` ink is the UI's label colour, so it follows
// the theme. A pen group showing the eraser has none.

import type { Editor } from '../../api';

/** Puts the bar on `button` for the tool it shows, or takes it off. */
export function showToolSwatch(editor: Editor, button: HTMLElement): void {
  const tool = button.getAttribute('data-tool');
  if (tool !== 'pen' && tool !== 'highlighter') {
    button.removeAttribute('data-swatch');
    button.style.setProperty('--devella-swatch', '');
    return;
  }
  const color = editor.getDrawingDefaults(tool).color;
  const shown = !color || color === 'auto' ? 'var(--dv-label)' : color;
  button.setAttribute('data-swatch', '');
  button.style.setProperty('--devella-swatch', shown);
}
