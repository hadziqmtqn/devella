// The bars on the bottom edge keep clear of the watermark (#239, #292): the zoom bar at the left,
// and reading mode's bar in the middle. In a narrow editor (a phone, or a small embed) they reach
// the watermark at the right, which may not leave its corner, shrink or hide (CLAUDE.md rule 8). So
// the bar moves: when the two would meet, it rises to sit above the watermark's row. It is measured
// again only when the editor, its insets, a bar or the watermark changes, never on a pan.
//
// The lift is the `--dv-bar-lift` property on the UI root; the bars, the zoom bar's Canvas
// background popover and the toast (which sit above them) add it to their `bottom`. One property
// is enough: the zoom bar is hidden while reading and the reading bar otherwise, and a hidden bar
// asks for no lift. Nor does the reading bar while it stands at the left edge (reading/side.ts).

import { readInsets } from '../insets';
import { edgesOf, readBounds } from './bounds';

/** Room kept between a bar and the watermark, px. */
const GAP = 8;
/** No bar lifted. */
const NONE: readonly number[] = [];

/** A bar on the bottom edge. */
export interface BottomBar {
  readonly element: HTMLElement;
  /** Its own distance from the bottom edge without a lift, px (as in its stylesheet). */
  readonly bottom: number;
  /**
   * How much further to the right it may still reach as its text changes, px. The lift counts it
   * in, so the bar does not jump up and down with the text. None when left out.
   */
  readonly reach?: () => number;
  /**
   * Puts the bar where it belongs with `room` px between the insets, before it is measured. True
   * when that is off the bottom edge: it then gets no lift.
   */
  readonly place?: (room: { width: number; height: number }) => boolean;
  /**
   * Told each time the bar is measured how far it is lifted, px, and how much room the watermark
   * takes in the corner between the insets.
   */
  readonly onMeasured?: (lift: number, corner: Corner) => void;
}

/** What the watermark takes at the bottom right, from the insets in, px; 0 without one. */
export interface Corner {
  readonly width: number;
  readonly height: number;
}

/** What a bar's lift is worked out from: px on the page, and the inset kept clear at the bottom. */
export interface Clearance {
  editor: { bottom: number };
  /** `bottom`: the bar's own distance from the bottom edge, as in `BottomBar`. */
  bar: { right: number; width: number; bottom: number };
  watermark: { left: number; top: number; width: number };
  inset: number;
}

/** How far a bar rises to clear the watermark, px; 0 when the two do not meet. */
export function barLift({ editor, bar, watermark, inset }: Clearance): number {
  // The lift moves the bar up, never sideways, so its left and right stay as measured.
  if (!(watermark.width > 0) || !(bar.width > 0) || bar.right + GAP <= watermark.left) return 0;
  return Math.max(0, Math.ceil(editor.bottom - watermark.top + GAP - inset) - bar.bottom);
}

/**
 * Lifts the one of `bars` that shows above the watermark mounted in `container` whenever the two
 * would overlap. Returns `check`, which measures again, and `stop`, which stops watching and puts
 * the bars back.
 */
export function keepClearOfWatermark(
  root: HTMLElement,
  container: HTMLElement,
  bars: readonly BottomBar[],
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
    const { top, right, bottom, left } = edgesOf(readBounds(root));
    const room = { width: right - left, height: bottom - top };
    const away = bars.map(({ place }) => place?.(room) ?? false);
    const lifts = mark ? measure(mark, away) : NONE;
    set(lifts);
    const corner = mark ? cornerOf(mark, { right, bottom }) : { width: 0, height: 0 };
    bars.forEach(({ onMeasured }, i) => {
      onMeasured?.(lifts[i] ?? 0, corner);
    });
  };
  /** The room `mark` takes in the corner of the room that ends at `right` and `bottom`. */
  const cornerOf = (mark: Element, { right, bottom }: { right: number; bottom: number }) => {
    const editor = root.getBoundingClientRect();
    const box = mark.getBoundingClientRect();
    if (!box.width) return { width: 0, height: 0 };
    return { width: right - (box.left - editor.left), height: bottom - (box.top - editor.top) };
  };
  /** The lift each of `bars` asks for to clear `mark`; none for those `away` from the bottom. */
  const measure = (mark: Element, away: readonly boolean[]): readonly number[] => {
    const editor = root.getBoundingClientRect();
    const box = mark.getBoundingClientRect();
    const inset = readInsets(root).bottom;
    return bars.map(({ element, bottom, reach }, i) => {
      if (away[i]) return 0;
      const { right, width } = element.getBoundingClientRect();
      const bar = { right: right + (reach?.() ?? 0), width, bottom };
      return barLift({ editor, bar, watermark: box, inset });
    });
  };
  /** Sets the lift each of `bars` asks for; one left out asks for none. */
  const set = (lifts: readonly number[]) => {
    bars.forEach(({ element }, i) => {
      if (lifts[i]) element.setAttribute('data-lifted', '');
      else element.removeAttribute('data-lifted');
    });
    const next = Math.max(0, ...lifts);
    if (next === lift) return;
    lift = next;
    if (lift) root.style.setProperty('--dv-bar-lift', `${lift}px`);
    else root.style.removeProperty('--dv-bar-lift');
  };

  const observer = win?.ResizeObserver ? new win.ResizeObserver(check) : null;
  observer?.observe(root);
  for (const { element } of bars) observer?.observe(element);
  // The watermark is mounted by the editor; catch it if it is put back after being taken out.
  const mutations = win?.MutationObserver ? new win.MutationObserver(check) : null;
  mutations?.observe(container, { childList: true });
  check();

  return {
    check,
    stop: () => {
      observer?.disconnect();
      mutations?.disconnect();
      set(NONE);
    },
  };
}
