// Long press on a touch screen: a finger held still on the canvas opens the context menu, as a
// right click does with a mouse (iPadOS Safari sends no `contextmenu` event for it).

import type { Point } from '../model/geometry';

/** How long a finger is held before it counts as a long press, ms. */
export const LONG_PRESS_MS = 500;
/** Screen px a finger may drift during a long press. */
export const LONG_PRESS_SLOP = 10;

/** Timers, so tests can run them by hand. */
export interface Timers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/**
 * Watches touch presses on `target` and calls `fire` with the press's pointer event when a finger
 * stays down, without moving more than `LONG_PRESS_SLOP` px, for `LONG_PRESS_MS`. A second finger,
 * lifting, or the browser taking the touch cancels it.
 */
export class LongPress {
  readonly #target: EventTarget;
  readonly #timers: Timers;
  readonly #fire: (event: PointerEvent) => void;
  #press: { id: number; at: Point; event: PointerEvent; timer: unknown } | null = null;
  readonly #off: (() => void)[] = [];

  constructor(target: EventTarget, timers: Timers, fire: (event: PointerEvent) => void) {
    this.#target = target;
    this.#timers = timers;
    this.#fire = fire;
    this.#listen('pointerdown', (e) => this.#down(e));
    this.#listen('pointermove', (e) => this.#move(e));
    this.#listen('pointerup', (e) => this.#end(e));
    this.#listen('pointercancel', (e) => this.#end(e));
  }

  /** Whether a long press is being timed. */
  get pending(): boolean {
    return this.#press !== null;
  }

  /** Fires the long press being timed now (the browser's own long-press `contextmenu` came first). */
  fireNow(): boolean {
    const press = this.#press;
    if (!press) return false;
    this.cancel();
    this.#fire(press.event);
    return true;
  }

  cancel(): void {
    if (this.#press) this.#timers.clearTimeout(this.#press.timer);
    this.#press = null;
  }

  destroy(): void {
    this.cancel();
    for (const off of this.#off.splice(0)) off();
  }

  #listen(type: string, handler: (event: PointerEvent) => void): void {
    const listener = (event: Event) => handler(event as PointerEvent);
    this.#target.addEventListener(type, listener);
    this.#off.push(() => this.#target.removeEventListener(type, listener));
  }

  #down(event: PointerEvent): void {
    // A second finger is a pinch or a pan, not a long press.
    if (this.#press) {
      this.cancel();
      return;
    }
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    const timer = this.#timers.setTimeout(() => this.fireNow(), LONG_PRESS_MS);
    this.#press = { id: event.pointerId, at: { x: event.clientX, y: event.clientY }, event, timer };
  }

  #move(event: PointerEvent): void {
    const press = this.#press;
    if (!press || event.pointerId !== press.id) return;
    const moved = Math.hypot(event.clientX - press.at.x, event.clientY - press.at.y);
    if (moved > LONG_PRESS_SLOP) this.cancel();
  }

  #end(event: PointerEvent): void {
    if (this.#press?.id === event.pointerId) this.cancel();
  }
}
