// The bar at the top-left (spec, Antarmuka editor; the prototype's `.brand`): the Pages button
// (the Pages panel puts it here), the Devella wordmark and the document's title, renamed with a
// double-click (rename.ts). Below the full
// toolbar width it shrinks to the Pages button, as the Export button shrinks to its icon, so the
// toolbar keeps its room, and so it does where a long title would reach the toolbar; with nothing
// left to show it hides. Reading mode hides it with the rest
// of the UI. Uses only the public editor API.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import type { UiLayout } from '../layout';
import { watchSize } from '../toolbar/responsive';
import { renamableTitle } from './rename';

export { BRAND_STYLE } from './style';

export interface BrandBar {
  /** Where the Pages panel puts its button, before the wordmark. */
  readonly element: HTMLElement;
  /** Stops following the document and removes the bar. */
  destroy(): void;
}

export interface BrandOptions {
  /** The wordmark and the title (`ui.brand`). */
  named: boolean;
  /** The Pages panel will put its button here (`ui.pages`). */
  pages: boolean;
  /** Where the toolbar is, so a long title never runs under it. */
  layout?: UiLayout;
}

/** Room kept between the bar and the toolbar, px. */
const GAP = 10;

/**
 * Puts the bar in `root`. `container` is the editor, whose width decides whether the bar shows
 * the wordmark and title.
 */
export function mountBrandBar(
  root: HTMLElement,
  container: HTMLElement,
  editor: Editor,
  t: Translate,
  { named, pages, layout }: BrandOptions,
): BrandBar {
  const doc = root.ownerDocument;
  const bar = doc.createElement('header');
  bar.className = 'devella-brand';
  const offs: (() => void)[] = [];
  let title: HTMLElement | null = null;
  let show = () => {};
  if (named) {
    const mark = doc.createElement('span');
    mark.className = 'devella-brand-mark';
    mark.textContent = t('brand.name');
    title = doc.createElement('span');
    title.className = 'devella-brand-title';
    bar.append(mark, title);
    show = () => {
      const text = editor.getDocument().title.trim();
      if (!title || title.textContent === text) return;
      title.textContent = text;
      title.hidden = text === '';
      fit();
    };
    offs.push(editor.on('change', show), renamableTitle(bar, title, editor, t));
  }
  // Below the full width, or where the wordmark and title would reach the toolbar (a long title
  // on a narrow screen), only the Pages button shows; without one the bar hides.
  let full = false;
  const crowded = () => {
    const toolbar = layout?.toolbar();
    const r = bar.getBoundingClientRect?.();
    const o = root.getBoundingClientRect?.();
    if (!toolbar || toolbar.bottom || !r || !o || r.width === 0) return false;
    return r.right - o.left + GAP > toolbar.x;
  };
  const fit = () => {
    bar.setAttribute('data-size', 'full');
    const wide = full && named && !crowded();
    bar.setAttribute('data-size', wide ? 'full' : 'mini');
    bar.hidden = !pages && !wide;
  };
  offs.push(
    watchSize(container, (size) => {
      full = size === 'full';
      fit();
    }),
  );
  if (layout) offs.push(layout.on(fit));
  root.append(bar);
  show();
  fit();
  return {
    element: bar,
    destroy() {
      for (const off of offs) off();
      bar.remove();
    },
  };
}
