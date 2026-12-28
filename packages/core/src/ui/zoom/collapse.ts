// The zoom bar tucked into the left edge (`ui: { zoom: 'collapsed' }`, #281), for a host that has a
// bar of its own at the bottom, such as Obsidian on a phone. A small tab at the edge opens the bar
// beside it; the tab again, a press outside the bar, or Esc inside it tucks the bar away.
//
// The hidden bar keeps its box (`visibility`, not `display`), so its lift above the watermark
// (../clearance.ts) is the same open or not, and the tab and the bar share one row.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { hasFocus } from '../focus';
import { drawIcon, type IconShape } from '../toolbar/icons';
import type { BackgroundPopover } from './background';

const CHEVRON: IconShape[] = [['path', 'M9.5 6l6 6-6 6']];

/**
 * Starts `bar` tucked away behind a tab put before it in `root`. Canvas background, which the bar
 * opens elsewhere, belongs to it: a press there counts as one in the bar, and it closes with the
 * bar. Returns a function that removes the tab.
 */
export function collapseZoom(
  root: HTMLElement,
  bar: HTMLElement,
  background: BackgroundPopover,
  editor: Editor,
  t: Translate,
): () => void {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const tab = doc.createElement('button');
  tab.type = 'button';
  tab.className = 'devella-zoom-tab';
  tab.setAttribute('aria-label', t('zoom.toggle'));
  tab.setAttribute('data-tip', t('zoom.toggle'));
  tab.append(drawIcon(doc, 'chevron', CHEVRON));
  root.insertBefore(tab, bar);
  bar.setAttribute('data-tab', '');

  const outside = (event: PointerEvent) => {
    const path = event.composedPath?.() ?? [];
    if ([tab, bar, background.element].some((el) => path.includes(el))) return;
    show(false);
  };
  const show = (open: boolean) => {
    tab.setAttribute('aria-expanded', String(open));
    if (open) {
      bar.removeAttribute('data-collapsed');
      win?.addEventListener('pointerdown', outside, true);
      return;
    }
    // Not every press moves the focus (one in the quick settings does not), and a focused button
    // that hides would drop it out of the editor, and the editor's keys with it.
    const focused = hasFocus(bar) || hasFocus(background.element);
    background.close(false);
    bar.setAttribute('data-collapsed', '');
    win?.removeEventListener('pointerdown', outside, true);
    if (focused) editor.focus();
  };
  // Esc on the canvas has its own work (the selection, the tool), so only one in the bar counts.
  const onEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || bar.hasAttribute('data-collapsed')) return;
    event.preventDefault();
    event.stopPropagation();
    show(false);
    tab.focus?.();
  };
  tab.addEventListener('click', () => show(bar.hasAttribute('data-collapsed')));
  tab.addEventListener('keydown', onEscape);
  bar.addEventListener('keydown', onEscape);
  show(false);

  return () => {
    win?.removeEventListener('pointerdown', outside, true);
    tab.remove();
  };
}
