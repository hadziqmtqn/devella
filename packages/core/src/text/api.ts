// The editor's text block commands that are not typing (typing.ts has those): turning a text box,
// sticky note or to-do list into another of them, and restyling blocks with text. Each is one
// store change, so one undo step.

import type { Translate } from '../i18n';
import type { DocumentStore, Draft } from '../store';
import { type BlockKind, convertBlock } from './convert';
import { type NoteStyleChange, styleNotes, styleTextBlocks, type TextStyleChange } from './style';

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
   * Sets the font, size or ink of text boxes, sticky notes, to-do lists and tables among `ids`
   * (default: the selection), as one undo step. Returns the ids that changed.
   */
  setTextStyle(change: TextStyleChange, ids?: Iterable<string>): string[];
  /**
   * Sets the colour, or pin (true) or tape (false), of the sticky notes among `ids` (default: the
   * selection), as one undo step. Returns the ids that changed.
   */
  setNoteStyle(change: NoteStyleChange, ids?: Iterable<string>): string[];
}

export interface TextHost {
  readonly store: DocumentStore;
  readonly t: Translate;
  /** The selected ids. */
  selection(): readonly string[];
  /** The id of the block being typed in, or null. */
  editing(): string | null;
  /** Ends the edit in progress. */
  commit(): void;
}

/** The text block commands for an editor's store. */
export function createTextCommands(host: TextHost): TextCommands {
  const restyle = (command: (draft: Draft, ids: string[]) => string[], ids?: Iterable<string>) => {
    let changed: string[] = [];
    const targets = [...(ids ?? host.selection())];
    host.store.change(
      (draft) => {
        changed = command(draft, targets);
      },
      { origin: 'api' },
    );
    return changed;
  };
  return {
    setTextStyle: (change, ids) =>
      restyle((draft, targets) => styleTextBlocks(draft, targets, change ?? {}), ids),
    setNoteStyle: (change, ids) =>
      restyle((draft, targets) => styleNotes(draft, targets, change ?? {}), ids),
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
  };
}
