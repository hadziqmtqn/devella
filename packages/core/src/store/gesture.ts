// One undo step for a gesture: a UI control that calls a command many times while it is used (a
// size slider being dragged) passes the same `gesture` with every call, so the calls become one
// undo step, as the moves of one drag do. Built on the store's same-key runs (`ChangeOptions.key`).

import type { ChangeOptions } from './store';

/** Options of the style commands a control may call many times in a row. */
export interface GestureOptions {
  /**
   * Calls in a row with the same `gesture` become one undo step: the first one starts it, the
   * later ones extend it, and it is gone when they end where they began. Undo, redo, or any other
   * change in between ends the run. Use a new value for each gesture (one per slider drag), so two
   * drags stay two steps.
   */
  gesture?: string;
}

/** The store options of a command called with `options`: origin `api`, and a gesture's key. */
export function gestureChange(options?: GestureOptions): ChangeOptions {
  const gesture = options?.gesture;
  return typeof gesture === 'string' && gesture !== ''
    ? { origin: 'api', key: `gesture:${gesture}` }
    : { origin: 'api' };
}
