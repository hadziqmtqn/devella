// Two fingers on a touch screen zoom around their midpoint and pan with it. One finger is a
// pointer like any other (the input controller gives it to the tool); the second one turns the
// press into a pinch, and fingers still down when the pinch ends do nothing until lifted.
// Safari's gesture events cover trackpads and iOS too, but Chrome and Firefox on Android send only
// pointer events, so the pinch is read from those.

import { clampZoom, type Point, screenToWorld, type Viewport } from './viewport';

type Pair = readonly [Point, Point];

const midpoint = ([a, b]: Pair): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = ([a, b]: Pair): number => Math.hypot(b.x - a.x, b.y - a.y);

/**
 * The viewport for a pinch that started on `from` with the fingers at `start` and has them at
 * `now`: the zoom follows the fingers' spread (within the zoom limits) and the world point under
 * the starting midpoint stays under the current one.
 */
export function pinchViewport(from: Viewport, start: Pair, now: Pair): Viewport {
  const spread = distance(start);
  const zoom = clampZoom(spread > 0 ? (from.zoom * distance(now)) / spread : from.zoom);
  const world = screenToWorld(from, midpoint(start));
  const mid = midpoint(now);
  return { x: mid.x - world.x * zoom, y: mid.y - world.y * zoom, zoom };
}

/** What a finger going down means: its own press, the start of a pinch, or nothing. */
export type TouchDown = 'press' | 'pinch' | 'ignore';

/** Follows the fingers on the canvas, in screen px, and the pinch they make. */
export class TouchPinch {
  readonly #touches = new Map<number, Point>();
  #pinch: { ids: readonly [number, number]; start: Pair; from: Viewport } | null = null;
  // Fingers still down when a pinch ended: they do nothing until lifted.
  readonly #spent = new Set<number>();

  /** Whether two fingers are pinching. */
  get pinching(): boolean {
    return this.#pinch !== null;
  }

  /** The pinching fingers' pointer ids; empty without a pinch. */
  get pinchIds(): readonly number[] {
    return this.#pinch?.ids ?? [];
  }

  /**
   * Finger `id` went down at `at`. The second finger starts a pinch on `viewport` when `allowed`;
   * any other finger while one is down does nothing. A `fresh` finger (the browser's primary one:
   * no other finger is on the screen) first forgets every finger still tracked, whose lift was
   * never heard (#219).
   */
  down(id: number, at: Point, viewport: Viewport, allowed: boolean, fresh = false): TouchDown {
    if (fresh) this.reset();
    this.#touches.set(id, at);
    if (this.#pinch) return 'ignore';
    if (this.#touches.size === 1) return 'press';
    if (!allowed || this.#touches.size !== 2) return 'ignore';
    const [a, b] = [...this.#touches] as [[number, Point], [number, Point]];
    this.#pinch = { ids: [a[0], b[0]], start: [a[1], b[1]], from: viewport };
    this.#spent.clear();
    return 'pinch';
  }

  /** Finger `id` moved: the pinch's new viewport, or null when it is not pinching. */
  move(id: number, at: Point): Viewport | null {
    if (!this.#touches.has(id)) return null;
    this.#touches.set(id, at);
    const pinch = this.#pinch;
    if (!pinch?.ids.includes(id)) return null;
    const [a, b] = pinch.ids.map((i) => this.#touches.get(i) as Point) as [Point, Point];
    return pinchViewport(pinch.from, pinch.start, [a, b]);
  }

  /** Whether finger `id` belongs to the pinch, or was left down beside another finger. */
  ignores(id: number): boolean {
    if (!this.#touches.has(id)) return false;
    return this.#pinch !== null || this.#touches.size > 1 || this.#spent.has(id);
  }

  /** Finger `id` was lifted or cancelled. A pinch ends with either of its fingers. */
  up(id: number): void {
    this.#touches.delete(id);
    this.#spent.delete(id);
    if (!this.#pinch?.ids.includes(id)) return;
    this.#pinch = null;
    for (const other of this.#touches.keys()) this.#spent.add(other);
  }

  /**
   * Also hears fingers lifted on `win`, in the capture phase: a lift whose pointerup never reaches
   * the canvas would leave the finger tracked at its last spot, and the next finger would pinch
   * against it (#219). Returns the function that stops listening.
   */
  watch(win: EventTarget): () => void {
    const gone = (event: Event) => {
      const e = event as PointerEvent;
      if (e.pointerType === 'touch') this.up(e.pointerId);
    };
    win.addEventListener('pointerup', gone, { capture: true });
    win.addEventListener('pointercancel', gone, { capture: true });
    return () => {
      win.removeEventListener('pointerup', gone, { capture: true });
      win.removeEventListener('pointercancel', gone, { capture: true });
    };
  }

  /** Forgets every finger (the window lost focus). */
  reset(): void {
    this.#touches.clear();
    this.#spent.clear();
    this.#pinch = null;
  }
}
