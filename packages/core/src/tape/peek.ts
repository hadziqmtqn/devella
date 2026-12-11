// Peeking under a recall cover: a double-click (a single click in reading mode) opens it to a
// faint strip, the same again closes it (spec, "Stiker, tape penutup, dan pin"). Which covers are
// open is the editor's state, not the document's: it is never saved, never an undo step, and
// exports always show covers closed. A strip that stops being a cover, or goes, is closed.

import type { Document, Element } from '../model';
import type { Frozen } from '../store';

export interface PeekHost {
  /** Shows the covers `ids` open on the canvas. */
  setPeeked(ids: Iterable<string>): void;
}

/** Whether `el` is a recall cover. */
export function isCover(el: Frozen<Element> | null | undefined): boolean {
  return el?.type === 'tape' && el.cover === true;
}

export class CoverPeek {
  readonly #host: PeekHost;
  readonly #open = new Set<string>();

  constructor(host: PeekHost) {
    this.#host = host;
  }

  /** Whether cover `id` is open. */
  isOpen(id: string): boolean {
    return this.#open.has(id);
  }

  /** Opens cover `el`, or closes it when open. False when `el` is not a cover. */
  toggle(el: Frozen<Element> | null | undefined): boolean {
    if (!el || !isCover(el)) return false;
    if (!this.#open.delete(el.id)) this.#open.add(el.id);
    this.#host.setPeeked(this.#open);
    return true;
  }

  /** After a document change: covers that went or are see-through now are closed. */
  prune(doc: Frozen<Document>): void {
    if (this.#open.size === 0) return;
    const covers = new Set(doc.elements.filter(isCover).map((el) => el.id));
    let changed = false;
    for (const id of this.#open) {
      if (!covers.has(id)) changed = this.#open.delete(id) || changed;
    }
    if (changed) this.#host.setPeeked(this.#open);
  }
}
