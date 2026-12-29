// The three bars across the top (brand top-left, toolbar top-centre, actions top-right) share one
// row; this keeps them from meeting, as the prototype's fitChrome does. The brand bar tries its
// sizes from the widest (wordmark and title, then the wordmark alone, then the Pages button only);
// at each, the toolbar goes in the middle of the room between the two corner bars, pushed off
// the centre when it has to be. The first size where the toolbar fits wins. In the mobile size
// (toolbar/responsive.ts) a toolbar that still does not fit fills the room between the corner
// bars and scrolls sideways, as the prototype's mobile mode (11 Dec).

import type { Editor } from '../api';
import { onFontsLoaded } from '../fonts';
import { edgesOf, readBounds } from './bounds';

/** Room kept between two bars, px. */
const GAP = 10;

export interface FittingBar<Size extends string> {
  readonly element: HTMLElement;
  /** The sizes to try, widest first; the last is used when none fits. */
  sizes(): readonly Size[];
  setSize(size: Size): void;
}

export interface TopBars<Size extends string> {
  root: HTMLElement;
  brand: FittingBar<Size> | null;
  toolbar: HTMLElement | null;
  actions: HTMLElement | null;
}

/**
 * Fits the bars now, when reading mode has shown them again, and whenever one of them, or the
 * editor, changes size. Returns `refit` and `stop`.
 */
export function fitTopBars<Size extends string>(
  editor: Editor,
  bars: TopBars<Size>,
): { refit: () => void; stop: () => void } {
  const fit = () => place(bars);
  fit();
  // The wordmark is measured in a fallback font until Caveat arrives, and while it is hidden no
  // observer below sees it change, so a wave of font loading measures again.
  const offFonts = onFontsLoaded(bars.root.ownerDocument, fit);
  // Hidden while reading, the bars lose the sizes they were given here, and get them back as soon as
  // they show again (`hideWhileReading` hears of it first). Left to the observer below, that is a page
  // error, "ResizeObserver loop completed with undelivered notifications": it hears of all three at
  // once, so the bar it then narrows has had its turn in that round (#330).
  const offReading = editor.on('readingchange', (page) => {
    if (!page) fit();
  });
  const off = () => {
    offFonts();
    offReading();
  };
  const Observer = bars.root.ownerDocument.defaultView?.ResizeObserver;
  if (!Observer) return { refit: fit, stop: off };
  // Created after the bars, so on a resize their own size steps (which the observers they set up
  // apply) come first and this measures the result.
  const observer = new Observer(fit);
  for (const el of [bars.root, bars.brand?.element, bars.toolbar, bars.actions]) {
    if (el) observer.observe(el);
  }
  return {
    refit: fit,
    stop: () => {
      off();
      observer.disconnect();
    },
  };
}

function place<Size extends string>({ root, brand, toolbar, actions }: TopBars<Size>): void {
  if (toolbar) {
    toolbar.style.left = '';
    toolbar.style.width = '';
    toolbar.style.transform = '';
    toolbar.removeAttribute('data-scrolls');
  }
  const sizes = brand?.sizes() ?? [];
  if (sizes.length === 0) {
    if (toolbar) center(root, null, toolbar, actions);
    return;
  }
  for (const [i, size] of sizes.entries()) {
    brand?.setSize(size);
    const last = i === sizes.length - 1;
    const fits = atTop(toolbar)
      ? center(root, brand?.element ?? null, toolbar as HTMLElement, actions)
      : clearOf(brand?.element ?? null, actions);
    if (fits || last) return;
  }
}

/** Whether the toolbar is shown. */
function atTop(toolbar: HTMLElement | null): boolean {
  if (!toolbar || toolbar.hidden) return false;
  return (toolbar.getBoundingClientRect?.().width ?? 0) > 0;
}

/**
 * Puts the toolbar as near the centre as the room between the corner bars allows; false when
 * it does not fit there (it stays centred), except in the mobile size, where it then fills the
 * room and scrolls.
 */
function center(
  root: HTMLElement,
  brand: HTMLElement | null,
  toolbar: HTMLElement,
  actions: HTMLElement | null,
): boolean {
  const o = root.getBoundingClientRect?.();
  const tw = toolbar.getBoundingClientRect?.().width ?? 0;
  if (!o || !(o.width > 0) || !(tw > 0)) return true;
  const edges = edgesOf(readBounds(root));
  const b = shown(brand);
  const a = shown(actions);
  const lo = b ? b.right - o.left + GAP : edges.left;
  const hi = a ? a.left - o.left - GAP : edges.right;
  if (hi - lo < tw) {
    if (toolbar.getAttribute('data-size') !== 'mobile') return false;
    toolbar.style.left = `${Math.round(lo)}px`;
    toolbar.style.width = `${Math.max(0, Math.round(hi - lo))}px`;
    toolbar.style.transform = 'none';
    toolbar.setAttribute('data-scrolls', '');
    return true;
  }
  const middle = (edges.left + edges.right) / 2 - tw / 2;
  const left = Math.min(Math.max(middle, lo), hi - tw);
  if (Math.abs(left - middle) >= 0.5) {
    toolbar.style.left = `${Math.round(left)}px`;
    toolbar.style.transform = 'none';
  }
  return true;
}

/** Whether the brand bar ends short of the actions bar. */
function clearOf(brand: HTMLElement | null, actions: HTMLElement | null): boolean {
  const b = shown(brand);
  const a = shown(actions);
  return !b || !a || b.right + GAP <= a.left;
}

function shown(el: HTMLElement | null): DOMRect | null {
  if (!el || el.hidden) return null;
  const r = el.getBoundingClientRect?.();
  return r && r.width > 0 ? r : null;
}
