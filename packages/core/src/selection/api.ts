// The editor's commands on elements: delete, duplicate, move, lock and unlock, stacking order, and
// copying or moving to another page, by default on the selection. Each is one store change, so one undo step. The public API runs them with origin
// `api`; the keyboard (Delete, Ctrl/Cmd + D, the arrows) with origin `user`.

import type { DocumentStore, Draft } from '../store';
import { type ArrangeOrder, arrangeElements, isArrangeOrder } from './arrange';
import { deleteElements, duplicateElements, moveElements, setLocked } from './commands';
import { rotateElements } from './rotate';
import type { Selection } from './selection';
import { sendElements } from './send';

/** Element commands on the editor. */
export interface ElementCommands {
  /**
   * The selected element ids. Selection is view state: it is not saved and changing it is not an
   * undo step. Ids that leave the document (undo, delete, load) leave the selection.
   */
  getSelection(): readonly string[];
  /** Selects these elements; ids not in the document are ignored. `[]` clears the selection. */
  setSelection(ids: Iterable<string>): void;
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
  /**
   * Restacks elements (default: the selection) on their sheet: `front` or `back` above or below
   * everything, `forward` or `backward` past the nearest element above or below that overlaps.
   */
  arrangeElements(order: ArrangeOrder, ids?: Iterable<string>): boolean;
  /**
   * Turns blocks (default: the selection) by `degrees` clockwise around their own centres, as one
   * undo step. Lines, ink, highlights and washi tape don't turn; locked blocks stay. Returns
   * whether any turned.
   */
  rotateElements(degrees: number, ids?: Iterable<string>): boolean;
  /** Sets the angle of blocks (default: the selection) to `degrees`; 0 stands them upright. */
  setElementRotation(degrees: number, ids?: Iterable<string>): boolean;
  /**
   * Moves elements (default: the selection) onto page `sheet`, or onto the canvas (null), with
   * the lines between them, and selects them. From one other page they keep their place on the
   * page; from the canvas or several pages they go near its top-left corner; onto the canvas,
   * right of the pages. Locked elements stay. Returns the ids moved.
   */
  moveElementsTo(sheet: string | null, ids?: Iterable<string>): string[];
  /**
   * Copies elements (default: the selection) onto page `sheet`, or onto the canvas (null), as
   * `moveElementsTo` places them, and selects the copies; on their own page the copies go a
   * little right and down. Returns the new ids.
   */
  copyElementsTo(sheet: string | null, ids?: Iterable<string>): string[];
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
      getSelection: () => host.selection.ids,
      setSelection: (ids) => host.selection.set(ids, host.store.document),
      deleteElements: (ids) => this.#run('api', (draft) => deleteElements(draft, targets(ids)), []),
      duplicateElements: (ids) => this.#duplicate('api', () => targets(ids)),
      moveElements: (dx, dy, ids) =>
        this.#run('api', (draft) => moveElements(draft, targets(ids), dx, dy).length > 0, false),
      lockElements: (ids) =>
        this.#run('api', (draft) => setLocked(draft, targets(ids), true), false),
      unlockElements: (ids) =>
        this.#run('api', (draft) => setLocked(draft, targets(ids), false), false),
      arrangeElements: (order, ids) =>
        isArrangeOrder(order) &&
        this.#run('api', (draft) => arrangeElements(draft, targets(ids), order), false),
      rotateElements: (degrees, ids) =>
        this.#run('api', (draft) => rotateElements(draft, targets(ids), degrees), false),
      setElementRotation: (degrees, ids) =>
        this.#run('api', (draft) => rotateElements(draft, targets(ids), degrees, true), false),
      moveElementsTo: (sheet, ids) => this.#send(sheet, targets(ids), false),
      copyElementsTo: (sheet, ids) => this.#send(sheet, targets(ids), true),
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

  // What was sent is selected.
  #send(sheet: string | null, ids: string[], copy: boolean): string[] {
    const { store, selection } = this.#host;
    const sent = this.#run('api', (draft) => sendElements(draft, ids, sheet ?? null, copy), []);
    if (sent.length > 0) selection.set(sent, store.document);
    return sent;
  }

  // The copies are selected.
  #duplicate(origin: Origin, ids: () => string[]): string[] {
    const { store, selection } = this.#host;
    const copies = this.#run(origin, (draft) => duplicateElements(draft, ids()), []);
    if (copies.length > 0) selection.set(copies, store.document);
    return copies;
  }
}
