import type { Document, Frozen } from '@devella/core';
import type { DocumentStorage } from './indexeddb';
import { createSaveQueue, type SaveQueue } from './queue';

/** What autosave stores under its key. */
export interface AutosaveRecord {
  document: Frozen<Document>;
  /** `Date.now()` when the write was queued. */
  savedAt: number;
}

export type AutosaveStep = 'restore' | 'save';

export interface AutosaveOptions {
  key: string;
  storage: DocumentStorage;
  /** Shows a stored document and returns it as shown. Throws when it is not a valid document. */
  load(document: unknown): Frozen<Document>;
  onRestore?(document: Frozen<Document>): void;
  onSave?(document: Frozen<Document>): void;
  onError?(error: unknown, step: AutosaveStep): void;
}

/** A record that failed to restore is copied here before later saves replace it. */
export const corruptKey = (key: string): string => `${key}:corrupt`;

/**
 * Saves each document it is given under one key, one write at a time and newest wins, and can
 * restore the stored document once at start. Knows nothing about the DOM or the editor.
 */
export class Autosave {
  readonly key: string;
  #options: AutosaveOptions;
  #queue: SaveQueue<Frozen<Document>>;
  // The document last queued or restored, so the change event a restore causes is not written back.
  #last: Frozen<Document> | null = null;
  #superseded = false;
  #disposed = false;

  constructor(options: AutosaveOptions) {
    this.key = options.key;
    this.#options = options;
    this.#queue = createSaveQueue(
      async (document) => {
        const record: AutosaveRecord = { document, savedAt: Date.now() };
        await options.storage.set(this.key, record);
        options.onSave?.(document);
      },
      (error) => options.onError?.(error, 'save'),
    );
  }

  /**
   * Reads the stored document and shows it, unless the document changed or was replaced while
   * reading. Resolves to false only when `dispose()` came first, so the restore can be tried again.
   * A record that does not load is copied to `corruptKey(key)` and reported; the shown document
   * stays, and the next save replaces the record.
   */
  async restore(): Promise<boolean> {
    let stored: unknown;
    try {
      stored = await this.#queue.run(() => this.#options.storage.get(this.key));
    } catch (error) {
      if (this.#disposed) return false;
      this.#options.onError?.(error, 'restore');
      return true;
    }
    if (this.#disposed) return false;
    if (this.#superseded || stored === undefined) return true;

    let shown: Frozen<Document>;
    try {
      if (typeof stored !== 'object' || stored === null || !('document' in stored)) {
        throw new TypeError(`The record stored under "${this.key}" holds no document`);
      }
      shown = this.#options.load(stored.document);
    } catch (error) {
      const backup = corruptKey(this.key);
      this.#queue
        .run(() => this.#options.storage.set(backup, stored))
        .catch((e: unknown) => this.#options.onError?.(e, 'restore'));
      this.#options.onError?.(error, 'restore');
      return true;
    }
    this.#last = shown;
    this.#options.onRestore?.(shown);
    return true;
  }

  /** The document changed: save it. A restore still reading will not replace it. */
  change(document: Frozen<Document>): void {
    if (this.#disposed) return;
    this.#superseded = true;
    if (document === this.#last) return;
    this.#last = document;
    this.#queue.save(document);
  }

  /** The host showed its own document: a restore still reading will not replace it. */
  supersede(): void {
    this.#superseded = true;
  }

  /** Resolves once every queued read and write has finished. */
  idle(): Promise<void> {
    return this.#queue.idle();
  }

  /** Stops taking changes and drops a restore still reading. Queued writes still finish. */
  dispose(): void {
    this.#disposed = true;
  }
}
