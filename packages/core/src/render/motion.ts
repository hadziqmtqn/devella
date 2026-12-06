// Whether the view is panning or zooming. Natural handwriting turns each letter (an SVG `rotate`
// list), and browsers repaint turned letters one by one: with hundreds of natural text blocks on
// screen, every pan frame took WebKit ~28 ms instead of ~16 ms. While the view moves, natural text
// is drawn with its wavy baseline but upright letters, and turned again once the view has been
// still for a moment; the view switches the letters in place (motion-patch.ts). Exports never move,
// so they always draw the turned letters.

import type { Document } from '../model';
import type { Frozen } from '../store';

/**
 * Ms the viewport must stay still before natural letters are turned again. Each switch lays out
 * and repaints every natural block near the screen again, so a pause inside one gesture should not
 * count as stillness.
 * Trackpad wheel events can stall for 100-250 ms (the hand-off from the fingers to momentum, or a
 * busy frame); at 160 ms, a swipe with two such stalls switched four extra times (#113).
 */
export const SETTLE_MS = 300;

type Viewport = Frozen<Document['viewport']>;

export class ViewportMotion {
  readonly #win: Window | null;
  readonly #settled: () => void;
  #last: Viewport | null = null;
  #moving = false;
  #changed = false;
  #timer: unknown = null;

  /** `settled` is called when the view stops moving: draw again, so `step` reports it. */
  constructor(win: Window | null | undefined, settled: () => void) {
    this.#win = win ?? null;
    this.#settled = settled;
  }

  get moving(): boolean {
    return this.#moving;
  }

  /**
   * The viewport the view draws now. True when `moving` changed since the last step (the view
   * started moving, or settled).
   */
  step(viewport: Viewport): boolean {
    const last = this.#last;
    this.#last = viewport;
    if (last && (last.x !== viewport.x || last.y !== viewport.y || last.zoom !== viewport.zoom)) {
      if (!this.#moving) {
        this.#moving = true;
        this.#changed = true;
      }
      this.#restart();
    }
    const changed = this.#changed;
    this.#changed = false;
    return changed;
  }

  destroy(): void {
    if (this.#timer !== null) clearTimeout(this.#timer as number);
    this.#timer = null;
  }

  #restart(): void {
    if (this.#timer !== null) clearTimeout(this.#timer as number);
    const later = (fn: () => void) =>
      this.#win ? this.#win.setTimeout(fn, SETTLE_MS) : setTimeout(fn, SETTLE_MS);
    this.#timer = later(() => {
      this.#timer = null;
      this.#moving = false;
      this.#changed = true;
      this.#settled();
    });
  }
}
