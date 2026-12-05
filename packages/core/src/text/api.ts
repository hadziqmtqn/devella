// The editor's text block commands that are not typing (typing.ts has those): turning a text box,
// sticky note or to-do list into another of them, and their handwriting feel. One store change
// each, so one undo step.

import type { Translate } from '../i18n';
import type { DocumentStore } from '../store';
import { type BlockKind, convertBlock } from './convert';

/** Text block commands on the editor. */
export interface TextCommands {
  /**
   * Turns text box, sticky note or to-do list `id` into `to`, keeping its id, place, text style
   * and words; attached lines stay attached. A to-do list's items become checklist lines (☐ or ☑)
   * under its title; checklist, bullet and numbered lines become items, and a first line that is
   * none of those becomes the list's title when more lines follow. One undo step. Returns false
   * when `id` is not such a block, is locked, or already is a `to`.
   */
  convertBlock(id: string, to: BlockKind): boolean;
  /**
   * Handwriting feel of text boxes and sticky notes `ids` (default: the selection): Natural
   * (`true`: each letter leans and sits a little differently, the same on every render and export)
   * or Uniform (`false`). Stored as `style.natural`. Locked blocks are left alone. One undo step.
   * Returns whether anything changed.
   */
  setHandwriting(natural: boolean, ids?: Iterable<string>): boolean;
}

export interface TextHost {
  readonly store: DocumentStore;
  readonly t: Translate;
  /** The id of the block being typed in, or null. */
  editing(): string | null;
  /** Ends the edit in progress. */
  commit(): void;
  /** The selected ids. */
  selection(): readonly string[];
}

/** The text block commands for an editor's store. */
export function createTextCommands(host: TextHost): TextCommands {
  return {
    convertBlock(id, to) {
      // Typing in the block ends first, so its words are converted too.
      if (host.editing() === id) host.commit();
      const title = host.t('todo.title');
      return host.store.change(
        (draft) => {
          convertBlock(draft, id, to, title);
        },
        { origin: 'api' },
      );
    },
    setHandwriting(natural, ids) {
      const targets = new Set(ids ?? host.selection());
      return host.store.change(
        (draft) => {
          for (const id of targets) {
            draft.updateElement(id, (el) => {
              if ((el.type !== 'text' && el.type !== 'note') || el.locked) return;
              if (natural) el.style.natural = true;
              else delete el.style.natural;
            });
          }
        },
        { origin: 'api' },
      );
    },
  };
}
