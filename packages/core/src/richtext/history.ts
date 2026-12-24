// Undo and redo inside one typing session. The surface redraws its DOM, which the browser's own
// undo cannot follow, so it keeps its states here; the store still makes the session one undo
// step for the editor. A word being composed (a phone's keyboard, Japanese input) is one step,
// however long it takes and whatever ends it: the browser, or a change that draws the text again.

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
  // The state before the word being composed, or null when none is.
  #word: Snapshot | null = null;

  /** Starts over (a new session). */
  reset(): void {
    this.#undo = [];
    this.#redo = [];
    this.#last = 0;
    this.#word = null;
  }

  /** Whether a word is being composed. */
  get composing(): boolean {
    return this.#word !== null;
  }

  /** A word starts being composed, from the state `before`. */
  startWord(before: Snapshot): void {
    this.#word = before;
  }

  /** The word being composed, if there is one, ends as far as it got. */
  endWord(): void {
    const before = this.#word;
    this.#word = null;
    if (before) this.record(before, true);
  }

  /**
   * Keeps `before`, the state ahead of a change. Typing (`join`) right after other typing joins
   * that step instead.
   */
  record(before: Snapshot, join: boolean, now: number = Date.now()): void {
    this.endWord();
    this.#redo = [];
    const joined = join && this.#last > 0 && now - this.#last < JOIN_MS;
    this.#last = join ? now : 0;
    if (joined) return;
    this.#undo.push(before);
    if (this.#undo.length > LIMIT) this.#undo.shift();
  }

  /** The state to go back to from `current`, or null. */
  undo(current: Snapshot): Snapshot | null {
    this.endWord();
    const back = this.#undo.pop();
    if (!back) return null;
    this.#redo.push(current);
    this.#last = 0;
    return back;
  }

  /** The state to go forward to from `current`, or null. */
  redo(current: Snapshot): Snapshot | null {
    // Typing leaves nothing to go forward to, a word not finished yet included.
    if (this.#word) return null;
    const next = this.#redo.pop();
    if (!next) return null;
    this.#undo.push(current);
    this.#last = 0;
    return next;
  }
}
