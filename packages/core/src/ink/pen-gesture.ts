// The pen's two gestures on top of drawing (spec, "Pena, lasso, dan transformasi grup"). Hold the
// pen still for about half a second at the end of a stroke and, when the stroke matches a line,
// ellipse, rectangle or diamond, it becomes that shape: the preview swaps to it and letting go
// keeps it. Scribble over ink and, on release, the ink it covers is erased and the scribble is not
// kept. Recognition runs only when the hold timer fires or on release, never per pointer move, so
// drawing stays as fast as before. The timer and the thresholds are the prototype's.

import type { Document } from '../model/types';
import type { SpatialIndex } from '../render/spatial';
import type { Frozen } from '../store';
import { type RecognisedShape, recogniseShape } from './recognise';
import { scribbledInk } from './scribble';

/** How long the pen must rest before the stroke is recognised, ms (spec: about 0.5 s). */
export const HOLD_MS = 520;
/** How far the pen may drift while resting, screen px, before the wait starts over. */
export const HOLD_PX = 4;

type Tuple = readonly number[];

/** What a pen stroke turns into when it is let go. */
export type PenOutcome =
  | { kind: 'shape'; shape: RecognisedShape }
  | { kind: 'erase'; ids: string[] }
  | { kind: 'ink' };

export class PenGesture {
  readonly #points: () => readonly Tuple[];
  readonly #recognised: (shape: RecognisedShape) => void;
  #anchor: { x: number; y: number } | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #shape: RecognisedShape | null = null;

  /**
   * `points`: the stroke so far, world `[x, y, …]`. `recognised` is told once, when a hold turns
   * the stroke into a shape.
   */
  constructor(points: () => readonly Tuple[], recognised: (shape: RecognisedShape) => void) {
    this.#points = points;
    this.#recognised = recognised;
  }

  /** The shape the stroke became, or null while it is still ink. */
  get shape(): RecognisedShape | null {
    return this.#shape;
  }

  /** The pen is at screen point `x`, `y`: moving further than `HOLD_PX` restarts the wait. */
  track(x: number, y: number): void {
    if (this.#shape) return;
    if (this.#anchor && Math.hypot(x - this.#anchor.x, y - this.#anchor.y) <= HOLD_PX) return;
    this.#anchor = { x, y };
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#hold(), HOLD_MS);
  }

  /** The pen is let go: what the stroke becomes. `index` must be in step with `doc`. */
  release(doc: Frozen<Document>, index: SpatialIndex, zoom: number): PenOutcome {
    this.stop();
    if (this.#shape) return { kind: 'shape', shape: this.#shape };
    const ids = scribbledInk(doc, index, this.#points(), zoom);
    return ids.length > 0 ? { kind: 'erase', ids } : { kind: 'ink' };
  }

  /** Stops waiting for a hold (on release or Esc). */
  stop(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
  }

  #hold(): void {
    this.#timer = undefined;
    const shape = recogniseShape(this.#points());
    if (!shape) return;
    this.#shape = shape;
    this.#recognised(shape);
  }
}
