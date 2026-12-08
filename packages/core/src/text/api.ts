// The editor's text block commands that are not typing (typing.ts has those): turning a text box,
// sticky note or to-do list into another of them, restyling blocks with text, and their
// handwriting feel. Each is one store change, so one undo step.

import type { Translate } from '../i18n';
import type { Element, TextStyle } from '../model';
import type { DocumentStore, Draft, GestureOptions } from '../store';
import { gestureChange } from '../store/gesture';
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
   * Handwriting feel of text boxes, sticky notes, to-do lists, tables and shape labels among `ids`
   * (default: the selection): Natural (`true`: each letter leans and sits a little differently,
   * the same on every render and export) or Uniform (`false`). Stored as `style.natural` (a
   * shape's in its label's style). Locked blocks are left alone. One undo step. Returns whether
   * anything changed.
   */
  setHandwriting(natural: boolean, ids?: Iterable<string>): boolean;
  /**
   * Sets the font, size or ink of text boxes, sticky notes, to-do lists and tables among `ids`
   * (default: the selection), as one undo step. Calls in a row with the same `options.gesture`
   * (a size slider being dragged) are one undo step together. Returns the ids that changed.
   */
  setTextStyle(change: TextStyleChange, ids?: Iterable<string>, options?: GestureOptions): string[];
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

// The text style that carries an element's handwriting feel, or none.
function handwritingStyle(el: Element): TextStyle | undefined {
  if (el.type === 'shape')
    return el.shape === 'line' || el.shape === 'arrow' ? undefined : el.label?.style;
  if ('style' in el) return el.style;
  return undefined;
}

/** The text block commands for an editor's store. */
export function createTextCommands(host: TextHost): TextCommands {
  const restyle = (
    command: (draft: Draft, ids: string[]) => string[],
    ids?: Iterable<string>,
    options?: GestureOptions,
  ) => {
    let changed: string[] = [];
    const targets = [...(ids ?? host.selection())];
    host.store.change((draft) => {
      changed = command(draft, targets);
    }, gestureChange(options));
    return changed;
  };
  return {
    setTextStyle: (change, ids, options) =>
      restyle((draft, targets) => styleTextBlocks(draft, targets, change ?? {}), ids, options),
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
    setHandwriting(natural, ids) {
      const targets = new Set(ids ?? host.selection());
      return host.store.change(
        (draft) => {
          for (const id of targets) {
            draft.updateElement(id, (el) => {
              if (el.locked) return;
              const style = handwritingStyle(el);
              if (!style) return;
              if (natural) style.natural = true;
              else delete style.natural;
            });
          }
        },
        { origin: 'api' },
      );
    },
  };
}
