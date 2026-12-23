// The zoom bar keeps clear of the watermark (#239). Both sit on the bottom edge: the bar at the
// left, the watermark at the right. In a narrow editor (a phone, or a small embed) the bar reaches
// the watermark, and the watermark may not leave its corner, shrink or hide (CLAUDE.md rule 8). So the bar
// moves: when the two would meet, it rises to sit above the watermark's row. It is measured
// again only when the editor, its insets, the bar or the watermark changes, never on a pan.
//
// The lift is the `--dv-zoom-lift` property on the UI root; the zoom bar, its Canvas background
// popover and the toast (which sit above it) add it to their `bottom`.

import { readInsets } from '../bounds';

/** The bar's own distance from the bottom edge, px (`.devella-zoom` in style.ts). */
const BAR_BOTTOM = 12;
/** Room kept between the bar and the watermark, px. */
const GAP = 8;

/** What the lift is worked out from: px on the page, and the inset kept clear at the bottom. */
export interface Clearance {
  editor: { bottom: number };
  bar: { right: number; width: number };
  watermark: { left: number; top: number; width: number };
  inset: number;
}

/** How far the bar rises to clear the watermark, px; 0 when the two do not meet. */
export function zoomLift({ editor, bar, watermark, inset }: Clearance): number {
  // The lift moves the bar up, never sideways, so its left and right stay as measured.
  if (!(watermark.width > 0) || !(bar.width > 0) || bar.right + GAP <= watermark.left) return 0;
  return Math.max(0, Math.ceil(editor.bottom - watermark.top + GAP - inset) - BAR_BOTTOM);
}

/**
 * Lifts `bar` above the watermark mounted in `container` whenever the two would overlap. Returns
 * `check`, which measures again, and `stop`, which stops watching and puts the bar back.
 */
export function keepZoomClearOfWatermark(
  root: HTMLElement,
  container: HTMLElement,
  bar: HTMLElement,
): { check: () => void; stop: () => void } {
  const win = root.ownerDocument.defaultView;
  let lift = 0;
  let watched: Element | null = null;

  const watermark = () => container.querySelector?.(':scope > [data-devella-watermark]') ?? null;

  const check = () => {
    const mark = watermark();
    if (mark !== watched) {
      if (watched) observer?.unobserve(watched);
      if (mark) observer?.observe(mark);
      watched = mark;
    }
    let next = 0;
    if (mark) {
      next = zoomLift({
        editor: root.getBoundingClientRect(),
        bar: bar.getBoundingClientRect(),
        watermark: mark.getBoundingClientRect(),
        inset: readInsets(root).bottom,
      });
    }
    set(next);
  };
  const set = (next: number) => {
    if (next === lift) return;
    lift = next;
    if (lift) {
      root.style.setProperty('--dv-zoom-lift', `${lift}px`);
      bar.setAttribute('data-lifted', '');
    } else {
      root.style.removeProperty('--dv-zoom-lift');
      bar.removeAttribute('data-lifted');
    }
  };

  const observer = win?.ResizeObserver ? new win.ResizeObserver(check) : null;
  observer?.observe(root);
  observer?.observe(bar);
  // The watermark is mounted by the editor; catch it if it is put back after being taken out.
  const mutations = win?.MutationObserver ? new win.MutationObserver(check) : null;
  mutations?.observe(container, { childList: true });
  check();

  return {
    check,
    stop: () => {
      observer?.disconnect();
      mutations?.disconnect();
      set(0);
    },
  };
}
