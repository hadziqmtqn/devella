// The selection in the rich text being typed, as the editor API reports it, and the events that
// tell UI about it: `textselection` when it changes and `linkrequest` on Ctrl/Cmd + K. The format
// bubble (ui/format-bubble) shows itself from these; with the built-in UI off a host can too.

import type { Box } from '../model/geometry';

/** The selection in the text box or sticky note being typed in. */
export interface TextSelection {
  /** The block typed in. */
  id: string;
  /** The words selected, lines joined by `\n`; empty for a caret. */
  text: string;
  /** A caret, not a stretch of words. */
  collapsed: boolean;
  /** A mouse button is still down making it (the format bubble waits for its release). */
  selecting: boolean;
  /**
   * Where it is, CSS px from the canvas's top-left corner: around its words, or a caret's line.
   * Null when it is not laid out.
   */
  box: Box | null;
}

/** Ctrl/Cmd + K while typing: the link box is asked for. */
export interface LinkRequest {
  /** The block typed in. */
  id: string;
}

type Listener<E> = (event: E) => void;

export class TextSelectionEvents {
  readonly #selection = new Set<Listener<TextSelection | null>>();
  readonly #link = new Set<Listener<LinkRequest>>();

  onSelection(listener: Listener<TextSelection | null>): () => void {
    this.#selection.add(listener);
    return () => this.#selection.delete(listener);
  }

  onLink(listener: Listener<LinkRequest>): () => void {
    this.#link.add(listener);
    return () => this.#link.delete(listener);
  }

  /** The selection changed: it is now `selection`. */
  selected(selection: TextSelection | null): void {
    for (const listener of [...this.#selection]) listener(selection);
  }

  /** Ctrl/Cmd + K in block `id`. */
  askLink(id: string): void {
    for (const listener of [...this.#link]) listener({ id });
  }

  clear(): void {
    this.#selection.clear();
    this.#link.clear();
  }
}
