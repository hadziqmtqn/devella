// The zoom bar, bottom-left (the prototype's `.zoom`): Zoom out, the zoom (a press: 100%), Zoom
// in, Show all, then the reading mode's book button (ui/reading/ puts it here), a divider and
// Canvas background (background.ts). It can start tucked into the left edge (collapse.ts). The keys
// are the editor's own (input/zoom-keys.ts); the tooltips name them. Uses only the public editor API.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { ZOOM_STEP } from '../../input/zoom-keys';
import { VIEW_SHORTCUTS } from '../../shortcuts/view';
import { formatShortcut } from '../context-menu/shortcuts';
import { type IconName, icon } from '../toolbar/icons';
import { BackgroundPopover } from './background';
import { collapseZoom } from './collapse';

export { keepZoomClearOfWatermark } from './clearance';
export { ZOOM_STYLE } from './style';

export interface ZoomBar {
  readonly bar: HTMLElement;
  /** Puts the reading mode's button after Show all, before the divider. */
  placeReading(button: HTMLElement): void;
  destroy(): void;
}

export interface ZoomBarOptions {
  /** Writes the keys in tooltips the Mac way. */
  mac: boolean;
  /** Starts the bar tucked into the left edge, behind a tab. */
  collapsed: boolean;
}

/** Puts the zoom bar in `root`. */
export function mountZoom(
  root: HTMLElement,
  editor: Editor,
  t: Translate,
  { mac, collapsed }: ZoomBarOptions,
): ZoomBar {
  const doc = root.ownerDocument;
  const bar = doc.createElement('div');
  bar.className = 'devella-zoom';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', t('zoom.label'));
  const button = (
    id: string,
    label: string,
    name: IconName | null,
    run: () => void,
    key?: keyof typeof VIEW_SHORTCUTS,
  ) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = name ? 'devella-zoom-button' : 'devella-zoom-label';
    b.setAttribute('data-zoom-action', id);
    b.setAttribute('aria-label', label);
    const tip = key ? `${label} (${formatShortcut(VIEW_SHORTCUTS[key], mac, t)})` : label;
    b.setAttribute('data-tip', tip);
    if (name) b.append(icon(doc, name));
    b.addEventListener('click', run);
    return b;
  };

  const out = button('out', t('zoom.out'), 'minus', () => editor.zoomBy(1 / ZOOM_STEP), 'zoomOut');
  const label = button('reset', t('zoom.reset'), null, () => editor.zoomTo(1), 'zoomReset');
  label.setAttribute('data-zoom', '');
  const into = button('in', t('zoom.in'), 'plus', () => editor.zoomBy(ZOOM_STEP), 'zoomIn');
  const fit = button('fit', t('zoom.fit'), 'fit', () => editor.zoomToFit());
  const sep = doc.createElement('span');
  sep.className = 'devella-zoom-sep';
  const canvas = button('background', t('zoom.background'), 'canvas', () => {});
  bar.append(out, label, into, fit, sep, canvas);
  root.append(bar);
  const background = new BackgroundPopover(root, canvas, editor, t);
  const expand = collapsed ? collapseZoom(root, bar, [background.element], t) : null;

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
    placeReading: (el) => {
      bar.insertBefore(el, sep);
    },
    destroy() {
      off();
      expand?.();
      background.destroy();
      bar.remove();
    },
  };
}
