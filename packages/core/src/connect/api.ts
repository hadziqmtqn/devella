// The editor's connect command, and what the + buttons and Tab do with it. `addConnected` adds a
// block next to a shape or sticky note, joined by an S-curve connector, and starts typing in it.
// Tab and Shift + Tab do that on the right and left of the selected block, or of the one being
// typed in, so a mind map can be built by typing names and pressing Tab. A new block, its
// connector and what is typed in it are one undo step.

import type { Point } from '../model/geometry';
import { elementsById } from '../selection/hit';
import type { Selection } from '../selection/selection';
import type { DocumentStore } from '../store';
import { editKey } from '../text/editing';
import { addConnected, type Connected, connectBlocks } from './commands';
import { type ConnectSide, canConnect, isConnectSide, tabSide } from './placement';

/** Connect commands on the editor. */
export interface ConnectCommands {
  /**
   * Adds a block like rectangle, ellipse, diamond or sticky note `id` on its `side` (default
   * `right`): the same kind, colours, style and size, with nothing typed in it. It goes 110 px to
   * the side or 80 px above or below, or under (beside) the last block already on that side,
   * 28 px apart, joined to `id` by an S-curve without an arrowhead in `id`'s stroke colour, drawn
   * under both. The new block is selected and typing starts in it; all of it is one undo step.
   * Returns its id, or null when `id` is not such a block or is locked or turned.
   */
  addConnected(id: string, side?: ConnectSide): string | null;
}

export interface ConnectHost {
  readonly store: DocumentStore;
  readonly selection: Selection;
  /** Ends the edit in progress, if any, keeping its text. */
  commit(): void;
  /** Starts typing in block `id`, just made under undo key `key`. */
  edit(id: string, key: string): void;
}

/** Adding connected blocks, for the editor's command, the + buttons and Tab. */
export class Connector {
  readonly #host: ConnectHost;
  readonly commands: ConnectCommands;

  constructor(host: ConnectHost) {
    this.#host = host;
    this.commands = {
      addConnected: (id, side = 'right') =>
        isConnectSide(side) ? this.add(id, side, undefined, 'api') : null,
    };
  }

  /**
   * Adds a block on `side` of block `id`, or centred on world point `at` (dropped there), and
   * starts typing in it. Returns its id, or null when `id` can't have connected blocks.
   */
  add(id: string, side: ConnectSide, at?: Point, origin: 'user' | 'api' = 'user'): string | null {
    const { store } = this.#host;
    if (!canConnect(elementsById(store.document).get(id))) return null;
    // The edit in progress ends first, as its own undo step.
    this.#host.commit();
    const key = editKey();
    let made: Connected | null = null;
    store.change(
      (draft) => {
        made = addConnected(draft, id, side, at);
      },
      { origin, key },
    );
    const block = (made as Connected | null)?.block;
    if (!block) return null;
    this.#host.edit(block, key);
    return block;
  }

  /** Joins block `id` to block `to` with a connector and selects `to`. Returns the line's id. */
  join(id: string, to: string): string | null {
    const { store, selection } = this.#host;
    this.#host.commit();
    let line: string | null = null;
    store.change(
      (draft) => {
        line = connectBlocks(draft, id, to);
      },
      { origin: 'user' },
    );
    if (line) selection.set([to], store.document);
    return line;
  }

  /** Tab (Shift + Tab: `back`) on the canvas: adds to the selected block. False when it can't. */
  tab(back: boolean): boolean {
    const ids = this.#host.selection.ids;
    return ids.length === 1 && this.add(ids[0] as string, tabSide(back)) !== null;
  }

  /**
   * Tab (Shift + Tab: `back`) while typing in block `id`: the edit ends and typing goes on in a
   * new block next to it. False, leaving the key alone, when `id` can't have connected blocks.
   */
  typingTab(id: string, back: boolean): boolean {
    if (!canConnect(elementsById(this.#host.store.document).get(id))) return false;
    this.add(id, tabSide(back));
    return true;
  }
}
