import type { Document } from '../model';
import type { Frozen } from '../store';
import { elementsById } from './hit';

export interface SelectionChangeEvent {
  /** The selected element ids, frozen. */
  ids: readonly string[];
}

/**
 * Which elements are selected. View state, not document data: it is never saved and changing it
 * is not an undo step. Ids that are not in the document are dropped.
 */
export class Selection {
  #ids: readonly string[] = Object.freeze([]);
  readonly #listeners = new Set<(event: SelectionChangeEvent) => void>();

  get ids(): readonly string[] {
    return this.#ids;
  }

  get size(): number {
    return this.#ids.length;
  }

  has(id: string): boolean {
    return this.#ids.includes(id);
  }

  /** Selects `ids` (those in `doc`, once each). Returns whether the selection changed. */
  set(ids: Iterable<string>, doc: Frozen<Document>): boolean {
    const byId = elementsById(doc);
    const next = [...new Set(ids)].filter((id) => byId.has(id));
    if (next.length === this.#ids.length && next.every((id, i) => id === this.#ids[i])) {
      return false;
    }
    this.#ids = Object.freeze(next);
    const event = { ids: this.#ids };
    for (const listener of [...this.#listeners]) listener(event);
    return true;
  }

  /** Drops ids that are no longer in `doc` (after an undo, a delete or a load). */
  prune(doc: Frozen<Document>): boolean {
    if (this.#ids.length === 0) return false;
    const byId = elementsById(doc);
    if (this.#ids.every((id) => byId.has(id))) return false;
    return this.set(this.#ids, doc);
  }

  on(listener: (event: SelectionChangeEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  clearListeners(): void {
    this.#listeners.clear();
  }
}
