// The contract between the textarea that every block's text is typed in (editing.ts) and each kind
// of block: how its text is read, placed and stored, and how the edit moves within it (a table's
// next cell, a to-do list's next line). Each kind implements it in its own module; targets.ts says
// which kind uses which.

import type { Palette } from '../color';
import type { Translate } from '../i18n';
import type { Element, TextStyle } from '../model';
import type { Draft, Frozen } from '../store';

/** Where the textarea lies over a block's text: its parent's coordinates, before rotation. */
export interface EditFrame {
  x: number;
  y: number;
  width: number;
  style: Frozen<TextStyle>;
  /** False: lines break only at newlines (a text box that follows its text). */
  wrap: boolean;
}

/** The text of a block as an edit began: as stored, and as typed (its plain words). */
export interface EditText {
  text: string;
  plain: string;
}

/** How typing reads, places and stores the text of one kind of block. */
export interface EditTarget {
  /** Whether `el` has text to type into (a shape: only rectangles, ellipses and diamonds). */
  accepts?(el: Frozen<Element>): boolean;
  read(el: Frozen<Element>): EditText;
  /** Stores what is typed, `value`, in `el` (a draft copy). */
  write(el: Element, value: string, before: EditText): void;
  frame(el: Frozen<Element>, value: string): EditFrame;
  /**
   * The ink typed text shows in, as `palette` (the colours of what the block sits on) shows it,
   * or null for the automatic ink where the block is drawn.
   */
  ink(el: Frozen<Element>, palette: Palette): string | null;
  /**
   * At the end of an edit, in the same undo step: `remove` takes the block away (an empty text
   * box), a function tidies it, null leaves it as it is. `hasStep`: whether the edit has an undo
   * step; false when nothing was done in it, or when that was undone meanwhile.
   */
  end(el: Frozen<Element>, hasStep: boolean): 'remove' | ((el: Element) => void) | null;
  /**
   * Typed as rich text (text boxes and sticky notes): the value is compact Markdown, typed in the
   * rich text surface instead of the textarea.
   */
  readonly rich?: boolean;
  /** The `data-part` of the drawn text the textarea covers (a table cell); absent: all of it. */
  readonly part?: string;
  /** What the textarea is called while it types here; default "Text content". */
  label?(t: Translate): string;
  /**
   * Where Tab (Shift + Tab: `back`) moves the edit within the block, or null to stay: a table's
   * next cell. The typing there is a new undo step.
   */
  next?(el: Frozen<Element>, back: boolean): EditMove | null;
  /**
   * A key the block acts on instead of typing it (a to-do list: Backspace at the start of an item
   * joins it to the one above, Up and Down move between lines): where the edit goes on, or `end`
   * to end it. Null types the key as usual.
   */
  key?(el: Frozen<Element>, key: EditKey): EditMove | 'end' | null;
  /**
   * Typed or pasted text with a line break in it, which the block takes as a move instead of a
   * line of its text (a to-do list starts the next item). Null keeps the line break.
   */
  lineBreak?(el: Frozen<Element>, value: string, caret: number): EditMove | null;
}

/** A key pressed while typing, with the textarea's text and selection. */
export interface EditKey {
  key: string;
  shiftKey: boolean;
  value: string;
  start: number;
  end: number;
}

/** A move of the edit within a block, from `EditTarget.next`, `key` or `lineBreak`. */
export interface EditMove {
  target: EditTarget;
  /** Runs first, under the next edit's undo key (a table row added for the next cell). */
  change?: (draft: Draft) => void;
  /** Typing there is part of the same undo step (a to-do list's next line); default: a new one. */
  sameStep?: boolean;
  /** Where the caret goes in the text there; default: its end. */
  caret?: number;
}
