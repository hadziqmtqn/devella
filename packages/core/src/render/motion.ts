// Whether the view is panning or zooming. Nothing under the pointer may be replaced while it does:
// WebKit ties a trackpad pinch or scroll to the node under the pointer, and taking that node out of
// the DOM ends the gesture (#113). So a change of detail (detail.ts), which draws hand-drawn
// outlines again, waits until the view has been still for a moment.

import type { Document } from '../model';
import type { Frozen } from '../store';

/**
 * Ms the viewport must stay still before it counts as settled. Trackpad wheel events can stall for
 * 100-250 ms inside one gesture (the hand-off from the fingers to momentum, or a busy frame).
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
