// The bar at the top-left (spec, Antarmuka editor; the prototype's `.brand`): the Pages button
// (the Pages panel puts it here), the Devella wordmark and the document's title, renamed with a
// double-click (rename.ts). Below the full toolbar width the title gives way; the wordmark only
// where even then the toolbar cannot fit between the corner bars (top-bars.ts picks the size),
// and always on a narrow (mobile) screen.
// With nothing left to show it hides. Reading mode hides it with the rest of the UI. Uses only
// the public editor API.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { watchSize } from '../toolbar/responsive';
import { renamableTitle } from './rename';

export { BRAND_STYLE } from './style';

/** Wordmark and title; the wordmark alone; the Pages button alone. */
export type BrandSize = 'full' | 'mark' | 'mini';

export interface BrandBar {
  /** Where the Pages panel puts its button, before the wordmark. */
  readonly element: HTMLElement;
  /** The sizes the bar can take now, widest first. */
  sizes(): readonly BrandSize[];
  setSize(size: BrandSize): void;
  /** Takes `px` off the bar's width where it can: off the field that renames the title. */
  squeeze(px: number): void;
  /** Stops following the document and removes the bar. */
  destroy(): void;
}

export interface BrandOptions {
  /** The wordmark and the title (`ui.brand`). */
  named: boolean;
  /** The Pages panel will put its button here (`ui.pages`). */
  pages: boolean;
  /** Called when the sizes the bar can take, or its width, may have changed. */
  changed?: () => void;
}

/**
 * Puts the bar in `root`, the UI's layer, whose width decides whether the bar shows the wordmark
 * and title.
 */
export function mountBrandBar(
  root: HTMLElement,
  editor: Editor,
  t: Translate,
  { named, pages, changed = () => {} }: BrandOptions,
): BrandBar {
  const doc = root.ownerDocument;
  const bar = doc.createElement('header');
  bar.className = 'devella-brand';
  const offs: (() => void)[] = [];
  let title: HTMLButtonElement | null = null;
  let show = () => {};
  if (named) {
    const mark = doc.createElement('span');
    mark.className = 'devella-brand-mark';
    mark.textContent = t('brand.name');
    title = doc.createElement('button');
    title.type = 'button';
    title.className = 'devella-brand-title';
    bar.append(mark, title);
    show = () => {
      const text = editor.getDocument().title.trim();
      if (!title || title.textContent === text) return;
      title.textContent = text;
      title.hidden = text === '';
      changed();
    };
    // The new name shows as the field closes: `change` comes later, and would move the toolbar again.
    const renamed = () => {
      show();
      changed();
    };
    offs.push(editor.on('change', show), renamableTitle(bar, title, editor, t, renamed));
  }
  let full = false;
  let mobile = false;
  const sizes = (): readonly BrandSize[] => {
    // On a narrow screen only the Pages button stays (the prototype's mobile mode, 11 Dec).
    if (!named || mobile) return ['mini'];
    return full ? ['full', 'mark', 'mini'] : ['mark', 'mini'];
  };
  const setSize = (size: BrandSize) => {
    bar.setAttribute('data-size', size);
    bar.hidden = !pages && size === 'mini';
  };
  const squeeze = (px: number) => bar.style.setProperty('--devella-brand-squeeze', `${px}px`);
  offs.push(
    watchSize(root, (size) => {
      full = size === 'full';
      mobile = size === 'mobile';
      changed();
    }),
  );
  root.append(bar);
  setSize(sizes()[0] ?? 'mini');
  show();
  return {
    element: bar,
    sizes,
    setSize,
    squeeze,
    destroy() {
      for (const off of offs) off();
      bar.remove();
    },
  };
}
