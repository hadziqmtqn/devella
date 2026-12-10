// The page indicator, bottom-left above the zoom bar (the prototype's, 10 Dec): "2 / 5" for the page
// nearest the middle of the screen, whatever is selected. Its title is the page's name; a press
// opens or closes the Pages panel. Hidden with fewer than two pages, and while reading (as the
// rest of the UI). Only the public editor API: `getCurrentSheet`, `getDocument`, the `draw` event.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';

export const PAGE_INDICATOR_STYLE = `
.devella-page-ind {
  position: absolute; left: 12px; bottom: 60px; height: 30px; box-sizing: border-box;
  padding: 0 12px; border-radius: 10px; margin: 0;
  background: var(--dv-surface); border: 0.5px solid var(--dv-line); box-shadow: var(--dv-shadow);
  color: var(--dv-label); font: 500 12px/1 inherit; font-family: inherit;
  font-variant-numeric: tabular-nums; cursor: default; user-select: none; -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.devella-page-ind[hidden] { display: none; }
.devella-page-ind:hover { background: var(--dv-fill); }
.devella-page-ind:focus-visible { outline: 2px solid var(--dv-sel); outline-offset: 2px; }
.devella-ui:has(.devella-toolbar[data-size='bottom']) .devella-page-ind { bottom: 118px; }
`;

/** Puts the indicator in `root`; `toggle` opens or closes the Pages panel. Returns its cleanup. */
export function mountPageIndicator(
  root: HTMLElement,
  editor: Editor,
  t: Translate,
  toggle: () => void,
): () => void {
  const button = root.ownerDocument.createElement('button');
  button.type = 'button';
  button.className = 'devella-page-ind';
  button.setAttribute('aria-label', t('pages.indicator.label'));
  button.hidden = true;
  button.addEventListener('click', toggle);
  root.append(button);

  let shown = '';
  const update = () => {
    const sheets = [...editor.getDocument().sheets].sort((a, b) => a.order - b.order);
    const id = sheets.length > 1 ? editor.getCurrentSheet() : null;
    const at = id ? sheets.findIndex((s) => s.id === id) : -1;
    const sheet = sheets[at];
    const key = sheet ? `${at}/${sheets.length}/${sheet.name}` : '';
    if (key === shown) return;
    shown = key;
    button.hidden = !sheet;
    if (!sheet) return;
    button.textContent = t('pages.indicator.text', { current: at + 1, total: sheets.length });
    button.title = sheet.name;
  };
  update();
  const off = editor.on('draw', update);
  return () => {
    off();
    button.remove();
  };
}
