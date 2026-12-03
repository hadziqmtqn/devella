// The editor's commands on elements: delete, duplicate, move, lock and unlock, by default on the
// selection. Each is one store change, so one undo step. The public API runs them with origin
// `api`; the keyboard (Delete, Ctrl/Cmd + D, the arrows) with origin `user`.

import type { DocumentStore, Draft } from '../store';
import { deleteElements, duplicateElements, moveElements, setLocked } from './commands';
import type { Selection } from './selection';

/** Element commands on the editor. */
export interface ElementCommands {
  /**
   * Deletes elements (default: the selection) and the lines attached to them, as one undo step.
   * Locked elements are kept. Returns the ids removed, lines included.
   */
  deleteElements(ids?: Iterable<string>): string[];
  /**
   * Copies elements (default: the selection) a little right and down, and selects the copies.
   * A copied line stays attached only to blocks copied with it. Returns the new ids.
   */
  duplicateElements(ids?: Iterable<string>): string[];
  /** Moves elements (default: the selection) by `dx`, `dy`. Locked elements stay. */
  moveElements(dx: number, dy: number, ids?: Iterable<string>): boolean;
  /** Locks elements (default: the selection): they can be selected but not moved or resized. */
  lockElements(ids?: Iterable<string>): boolean;
  unlockElements(ids?: Iterable<string>): boolean;
}

export interface ElementHost {
  readonly store: DocumentStore;
  readonly selection: Selection;
}

type Origin = 'user' | 'api';

export class Elements {
  readonly #host: ElementHost;
  readonly commands: ElementCommands;
  #nudges = 0;

  constructor(host: ElementHost) {
    this.#host = host;
    const targets = (ids: Iterable<string> | undefined) => [...(ids ?? host.selection.ids)];
    this.commands = {
      deleteElements: (ids) => this.#run('api', (draft) => deleteElements(draft, targets(ids)), []),
      duplicateElements: (ids) => this.#duplicate('api', () => targets(ids)),
      moveElements: (dx, dy, ids) =>
        this.#run('api', (draft) => moveElements(draft, targets(ids), dx, dy).length > 0, false),
      lockElements: (ids) =>
        this.#run('api', (draft) => setLocked(draft, targets(ids), true), false),
      unlockElements: (ids) =>
        this.#run('api', (draft) => setLocked(draft, targets(ids), false), false),
    };
  }

  /** Delete or Backspace. */
  deleteSelection(): void {
    const { selection } = this.#host;
    this.#run('user', (draft) => deleteElements(draft, selection.ids), []);
  }

  /** Ctrl/Cmd + D. */
  duplicateSelection(): void {
    const { selection } = this.#host;
    this.#duplicate('user', () => [...selection.ids]);
  }

  /** An arrow key. Holding it down (`repeat`) is one undo step; each new press is another. */
  nudge(dx: number, dy: number, repeat: boolean): void {
    if (!repeat) this.#nudges += 1;
    const ids = this.#host.selection.ids;
    this.#run('user', (draft) => moveElements(draft, ids, dx, dy), [], `nudge-${this.#nudges}`);
  }

  // One store change per command: one undo step.
  #run<T>(origin: Origin, command: (draft: Draft) => T, fallback: T, key?: string): T {
    let result = fallback;
    this.#host.store.change(
      (draft) => {
        result = command(draft);
      },
      { origin, key },
    );
    return result;
  }

  // The copies are selected.
  #duplicate(origin: Origin, ids: () => string[]): string[] {
    const { store, selection } = this.#host;
    const copies = this.#run(origin, (draft) => duplicateElements(draft, ids()), []);
    if (copies.length > 0) selection.set(copies, store.document);
    return copies;
  }
}
