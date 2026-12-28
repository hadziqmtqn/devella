// How reading mode turns pages, without a DOM: which key, tap, swipe or wheel turn means what, and
// the viewport that fits one page on screen (spec, Template, sampul, dan mode baca).

import { clampZoom, type Viewport } from '../input/viewport';
import type { EdgeInsets } from '../insets';
import type { Box } from '../model/geometry';

/** A page turn: to the next or previous page, or to the first or last. */
export type PageTurn = 'next' | 'previous' | 'first' | 'last';

/** What a key does in reading mode: a page turn, leaving (`exit`), or nothing (null). */
export function readingKey(key: {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}): PageTurn | 'exit' | null {
  if (key.ctrlKey || key.metaKey || key.altKey) return null;
  switch (key.key) {
    case 'Escape':
      return 'exit';
    case 'ArrowRight':
    case 'ArrowDown':
    case 'PageDown':
      return 'next';
    case 'ArrowLeft':
    case 'ArrowUp':
    case 'PageUp':
      return 'previous';
    case ' ':
    case 'Spacebar':
      return key.shiftKey ? 'previous' : 'next';
    case 'Home':
      return 'first';
    case 'End':
      return 'last';
    default:
      return null;
  }
}

/** The page index a turn leads to from `index`, of `count` pages; it stays within them. */
export function turnedPage(index: number, count: number, turn: PageTurn): number {
  if (count <= 0) return -1;
  const next =
    turn === 'first' ? 0 : turn === 'last' ? count - 1 : index + (turn === 'next' ? 1 : -1);
  return Math.min(Math.max(next, 0), count - 1);
}

/** Screen px a press may move and still be a tap. */
export const TAP_SLOP = 6;
/** Screen px a swipe must travel sideways. */
export const SWIPE_MIN = 50;

/**
 * What a press that moved by `dx`, `dy` screen px and let go at `x` (from the canvas's left edge,
 * `width` wide) does: a sideways swipe turns the page (to the left: next); a tap on the outer
 * thirds turns it too, as on an e-reader. Null for anything else.
 */
export function pressTurn(dx: number, dy: number, x: number, width: number): PageTurn | null {
  if (Math.abs(dx) > SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.3) {
    return dx < 0 ? 'next' : 'previous';
  }
  if (Math.hypot(dx, dy) >= TAP_SLOP || !(width > 0)) return null;
  if (x > (width * 2) / 3) return 'next';
  if (x < width / 3) return 'previous';
  return null;
}

/** Wheel px (after line and page units) a turn needs in one event. */
export const WHEEL_MIN = 12;
/** A wheel event this long (ms) after the last one starts a new scroll. */
export const WHEEL_GAP = 200;
/** In one long scroll, at most one turn per this many ms. */
export const WHEEL_REPEAT = 800;

/**
 * Turns pages with the wheel: one turn when a scroll starts, then at most one per `WHEEL_REPEAT`
 * ms while it goes on, so a trackpad swipe and its momentum turn one page, not several.
 */
export class WheelTurns {
  #last = Number.NEGATIVE_INFINITY;
  #turned = Number.NEGATIVE_INFINITY;

  /**
   * A wheel event at `time` ms: the turn it makes, or null. Down or right is next. `deltaMode`
   * 1 is lines, 2 pages.
   */
  wheel(
    event: { deltaX: number; deltaY: number; deltaMode?: number },
    time: number,
  ): PageTurn | null {
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
    const d =
      (Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX) * unit;
    const fresh = time - this.#last > WHEEL_GAP;
    this.#last = time;
    if (Math.abs(d) < WHEEL_MIN) return null;
    if (!fresh && time - this.#turned < WHEEL_REPEAT) return null;
    this.#turned = time;
    return d > 0 ? 'next' : 'previous';
  }
}

/** Room around the page in reading mode, screen px: the bar sits in the bottom margin. */
export const READING_MARGIN = { side: 48, narrowSide: 16, top: 28, bottom: 84 } as const;
/** Room above and below the page, and beside it, while the bar stands at the left edge, screen px. */
const BESIDE_BAR = { side: 16, end: 12 } as const;
/** Below this width between the insets the side margins are narrow. */
const NARROW = 700;
/** Reading mode zooms in no further than this. */
const MAX_ZOOM = 3;

/** Nothing kept clear at the edges. */
const NO_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Where the built-in UI's bar is, inside the insets, screen px. */
export interface ReadingBarPlace {
  /** How far it is raised from its usual place at the bottom, to clear the watermark. */
  readonly lift: number;
  /** Room it takes at the left edge while it stands there, in a low editor; 0 at the bottom. */
  readonly left: number;
}

/** The bar in its usual place; also the margins without a bar. */
export const BAR_AT_REST: ReadingBarPlace = { lift: 0, left: 0 };

/**
 * The viewport that shows page `box` (world units) whole on a `width` × `height` canvas, clear of
 * the `bar`, and centred in the room that `insets` (px) leave at its edges. A page too wide for
 * that beside a bar at the left moves right.
 */
export function readingViewport(
  box: Box,
  width: number,
  height: number,
  insets: EdgeInsets = NO_INSETS,
  bar: ReadingBarPlace = BAR_AT_REST,
): Viewport {
  const between = width - insets.left - insets.right;
  const m = bar.left ? besideBar(bar.left) : aboveBar(bar.lift, between);
  const top = insets.top + m.top;
  const room = {
    width: Math.max(100, between - m.left - m.right),
    height: Math.max(100, height - top - m.bottom - insets.bottom),
  };
  const zoom = clampZoom(
    Math.min(MAX_ZOOM, room.width / Math.max(1, box.width), room.height / Math.max(1, box.height)),
  );
  const centred = (between - box.width * zoom) / 2;
  const left = bar.left ? Math.max(bar.left, centred) : centred;
  return {
    x: insets.left + left - box.x * zoom,
    y: top + (room.height - box.height * zoom) / 2 - box.y * zoom,
    zoom,
  };
}

/** The margins with the bar at the bottom, raised by `lift`, and `between` px between the insets. */
function aboveBar(lift: number, between: number): EdgeInsets {
  const { side, narrowSide, top, bottom } = READING_MARGIN;
  const beside = between < NARROW ? narrowSide : side;
  return { top, right: beside, bottom: bottom + lift, left: beside };
}

/** The margins with the bar at the left, taking `left` px. */
function besideBar(left: number): EdgeInsets {
  const { side, end } = BESIDE_BAR;
  return { top: end, right: side, bottom: end, left };
}
