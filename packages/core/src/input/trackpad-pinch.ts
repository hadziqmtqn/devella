// A pinch on a trackpad in Safari, which reports it as gesture events. Ctrl + wheel, what the other
// browsers send for it, is ignored meanwhile.

import { type Point, type Viewport, zoomAt } from './viewport';

export interface TrackpadPinchHost {
  getViewport(): Viewport;
  setViewport(viewport: Viewport): void;
  /** Whether a pinch may zoom now. */
  pans(): boolean;
  /** Whether two fingers on a touch screen pinch: iOS sends both kinds of events, and those lead. */
  touching(): boolean;
  /** Where an event is on the canvas. */
  point(event: MouseEvent): Point;
}

export class TrackpadPinch {
  readonly #host: TrackpadPinchHost;
  // The zoom it began at.
  #zoom: number | null = null;

  constructor(host: TrackpadPinchHost) {
    this.#host = host;
  }

  get pinching(): boolean {
    return this.#zoom !== null;
  }

  start(event: Event): void {
    event.preventDefault();
    if (this.#host.pans()) this.#zoom = this.#host.getViewport().zoom;
  }

  change(event: Event): void {
    event.preventDefault();
    if (this.#zoom === null || this.#host.touching()) return;
    const { scale } = event as Event & { scale: number };
    const at = this.#host.point(event as MouseEvent);
    this.#host.setViewport(zoomAt(this.#host.getViewport(), at, this.#zoom * scale));
  }

  end(event: Event): void {
    event.preventDefault();
    this.#zoom = null;
  }

  /** Forgets a pinch whose end will not come. */
  reset(): void {
    this.#zoom = null;
  }
}
