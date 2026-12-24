// A burst of document changes, announced once it is over: `delay` ms after its last change, or
// sooner when it must not wait (the user leaves the canvas, the editor goes away), listeners get
// the document and that change's origin. The editor's `change` event, so a burst of edits (typing,
// a drag) is saved once.

import type { Document } from '../model';
import type { Frozen } from './freeze';
import type { ChangeOrigin, DocumentStore } from './store';

/** A burst of changes, once it is over. */
export interface SettledChange {
  document: Frozen<Document>;
  /** The origin of the burst's last change. */
  origin: ChangeOrigin;
}

export class SettledChanges {
  readonly #store: DocumentStore;
  readonly #delay: number;
  readonly #listeners = new Set<(event: SettledChange) => void>();
  #pending: ChangeOrigin | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;
  readonly #stop: (() => void) | undefined;

  /** `hurry` calls its listener when a burst must not wait any longer (input/leaving.ts). */
  constructor(store: DocumentStore, delay: number, hurry?: (listener: () => void) => () => void) {
    this.#store = store;
    this.#delay = delay;
    this.#stop = hurry?.(() => this.flush());
  }

  /** The document changed: the burst goes on for `delay` ms more. */
  changed(origin: ChangeOrigin): void {
    this.#pending = origin;
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.flush(), this.#delay);
  }

  /** Announces a burst still waiting, now. */
  flush(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
    if (this.#pending === null) return;
    const event = { document: this.#store.document, origin: this.#pending };
    this.#pending = null;
    for (const listener of [...this.#listeners]) listener(event);
  }

  on(listener: (event: SettledChange) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Announces a burst still waiting, for the last time. */
  destroy(): void {
    this.#stop?.();
    this.flush();
    this.#listeners.clear();
  }
}
