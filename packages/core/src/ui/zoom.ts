// The zoom bar, bottom-left: the zoom, and the reading mode's book button beside it
// (ui/reading/). Its other buttons come with later issues.

import type { Editor } from '../api';
import type { Translate } from '../i18n';

export const ZOOM_STYLE = `
.devella-zoom {
  position: absolute; left: 12px; bottom: 12px; height: 40px; box-sizing: border-box;
  display: flex; align-items: center; padding: 3px; border-radius: 12px;
  background: var(--dv-surface); border: 0.5px solid var(--dv-line); box-shadow: var(--dv-shadow);
  color: var(--dv-label); user-select: none; -webkit-user-select: none;
  font: 500 12px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}
.devella-zoom-label {
  min-width: 50px; height: 34px; display: grid; place-items: center; padding: 0 4px;
  box-sizing: border-box; font-variant-numeric: tabular-nums;
}
`;

/** Puts the zoom bar in `root`. Returns the bar and a function that removes it. */
export function mountZoom(
  root: HTMLElement,
  editor: Editor,
  t: Translate,
): { bar: HTMLElement; destroy(): void } {
  const doc = root.ownerDocument;
  const bar = doc.createElement('div');
  bar.className = 'devella-zoom';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', t('zoom.label'));
  const label = doc.createElement('span');
  label.className = 'devella-zoom-label';
  label.setAttribute('data-zoom', '');
  bar.append(label);
  root.append(bar);

  let shown = '';
  const show = (zoom: number) => {
    const text = t('zoom.percent', { percent: Math.round(zoom * 100) });
    if (text === shown) return;
    shown = text;
    label.textContent = text;
  };
  show(editor.getViewport().zoom);
  const off = editor.on('viewport', (viewport) => show(viewport.zoom));
  return {
    bar,
    destroy() {
      off();
      bar.remove();
    },
  };
}
