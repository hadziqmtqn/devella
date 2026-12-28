// Where reading mode shows its page, without a DOM: whole, as large as fits, and clear of the
// insets, the built-in UI's bar and the watermark. There is no panning while reading, so whatever
// lay over the page would stay there.

import { clampZoom, type Viewport } from '../input/viewport';
import type { EdgeInsets } from '../insets';
import type { Box } from '../model/geometry';

/** Room around the page, screen px: the bar and the watermark sit in the bottom margin. */
export const READING_MARGIN = { side: 48, narrowSide: 16, top: 28, bottom: 84 } as const;
/** Room at the page's right, and above and below it, while the bar stands at the left, screen px. */
const BESIDE_BAR = { right: 16, end: 12 } as const;
/** Room kept between the page and the watermark while the bar stands at the left, screen px. */
const GAP = 8;
/** Below this width between the insets the side margins are narrow. */
const NARROW = 700;
/** The least size a page is fitted in with the bar at the bottom, however small the editor, px. */
const LEAST = 100;
/** Reading mode zooms in no further than this. */
const MAX_ZOOM = 3;

/** Nothing kept clear at the edges. */
const NO_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Where the built-in UI's bar is, inside the insets, screen px. */
export type ReadingBarPlace =
  /** At the bottom, raised by `lift` above its usual place to clear the watermark. */
  | { readonly at: 'bottom'; readonly lift: number }
  /**
   * At the left edge, in a low editor, where it takes `width`. The page then reaches down to the
   * watermark, which takes `corner` at the bottom right.
   */
  | {
      readonly at: 'left';
      readonly width: number;
      readonly corner: { readonly width: number; readonly height: number };
    };

/** The bar in its usual place; also the margins without a bar. */
export const BAR_AT_REST: ReadingBarPlace = { at: 'bottom', lift: 0 };

export function sameBarPlace(a: ReadingBarPlace, b: ReadingBarPlace): boolean {
  if (a.at === 'left' && b.at === 'left') {
    const { width, height } = a.corner;
    return a.width === b.width && width === b.corner.width && height === b.corner.height;
  }
  return a.at === 'bottom' && b.at === 'bottom' && a.lift === b.lift;
}

/**
 * The viewport that shows page `box` (world units) whole on a `width` × `height` canvas, clear of
 * the `bar`, and centred in the room that `insets` (px) leave at its edges.
 */
export function readingViewport(
  box: Box,
  width: number,
  height: number,
  insets: EdgeInsets = NO_INSETS,
  bar: ReadingBarPlace = BAR_AT_REST,
): Viewport {
  const room = {
    width: width - insets.left - insets.right,
    height: height - insets.top - insets.bottom,
  };
  const { zoom, left, top } =
    bar.at === 'left' ? besideBar(box, room, bar) : aboveBar(box, room, bar.lift);
  return {
    x: insets.left + left - box.x * zoom,
    y: insets.top + top - box.y * zoom,
    zoom,
  };
}

interface Size {
  readonly width: number;
  readonly height: number;
}

/** How large the page is shown, and where its top left corner is between the insets, px. */
interface Fit {
  readonly zoom: number;
  readonly left: number;
  readonly top: number;
}

/** The page with the bar in the bottom margin, raised by `lift`. */
function aboveBar(page: Size, room: Size, lift: number): Fit {
  const { side, narrowSide, top, bottom } = READING_MARGIN;
  const beside = room.width < NARROW ? narrowSide : side;
  const margins = { top, right: beside, bottom: bottom + lift, left: beside };
  return fitted(page, room, margins, LEAST);
}

/**
 * The page with the bar at the left: over the full height, or, where that reaches the watermark,
 * above it or left of it, whichever is larger.
 */
function besideBar(
  page: Size,
  room: Size,
  { width: left, corner }: Extract<ReadingBarPlace, { at: 'left' }>,
): Fit {
  const { right, end } = BESIDE_BAR;
  const margins = { top: end, right, bottom: end, left };
  const full = fitted(page, room, margins);
  const clear =
    full.left + page.width * full.zoom <= room.width - corner.width - GAP ||
    full.top + page.height * full.zoom <= room.height - corner.height - GAP;
  if (clear || !corner.width || !corner.height) return full;
  const above = fitted(page, room, { ...margins, bottom: corner.height + GAP });
  const beside = fitted(page, room, { ...margins, right: corner.width + GAP });
  return above.zoom >= beside.zoom ? above : beside;
}

/**
 * The page as large as fits between `margins`, halfway up between them. It stands in the middle of
 * the room, or as near to that as they allow.
 */
function fitted(page: Size, room: Size, margins: EdgeInsets, least = 1): Fit {
  const { top, right, bottom, left } = margins;
  const width = Math.max(least, room.width - left - right);
  const height = Math.max(least, room.height - top - bottom);
  const zoom = clampZoom(
    Math.min(MAX_ZOOM, width / Math.max(1, page.width), height / Math.max(1, page.height)),
  );
  const middle = (room.width - page.width * zoom) / 2;
  // How far it can move between the margins; one that does not fit between them reaches out evenly.
  const spare = room.width - left - right - page.width * zoom;
  return {
    zoom,
    left: spare > 0 ? Math.min(Math.max(left, middle), left + spare) : left + spare / 2,
    top: top + (height - page.height * zoom) / 2,
  };
}
