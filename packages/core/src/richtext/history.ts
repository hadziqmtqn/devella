// Undo and redo inside one typing session. The surface redraws its DOM, which the browser's own
// undo cannot follow, so it keeps its states here; the store still makes the session one undo
// step for the editor.

import type { RichPos } from './edit';

export interface Snapshot {
  markdown: string;
  caret: RichPos;
}

/** Typing within this many ms of the last change joins its undo step. */
const JOIN_MS = 1000;
const LIMIT = 200;

export class TypingHistory {
  #undo: Snapshot[] = [];
  #redo: Snapshot[] = [];
  #last = 0;

  /** Starts over (a new session). */
  reset(): void {
    this.#undo = [];
    this.#redo = [];
    this.#last = 0;
  }

  /**
   * Keeps `before`, the state ahead of a change. Typing (`join`) right after other typing joins
   * that step instead.
   */
  record(before: Snapshot, join: boolean, now: number = Date.now()): void {
    this.#redo = [];
    const joined = join && this.#last > 0 && now - this.#last < JOIN_MS;
    this.#last = join ? now : 0;
    if (joined) return;
    this.#undo.push(before);
    if (this.#undo.length > LIMIT) this.#undo.shift();
  }

  /** The state to go back to from `current`, or null. */
  undo(current: Snapshot): Snapshot | null {
    const back = this.#undo.pop();
    if (!back) return null;
    this.#redo.push(current);
    this.#last = 0;
    return back;
  }

  /** The state to go forward to from `current`, or null. */
  redo(current: Snapshot): Snapshot | null {
    const next = this.#redo.pop();
    if (!next) return null;
    this.#undo.push(current);
    this.#last = 0;
    return next;
  }
}
