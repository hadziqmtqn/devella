// The editor's clipboard: cut, copy and paste of blocks, and copy and paste of style. Each change
// is one store change, so one undo step; a paste that waits for the system clipboard goes through
// the store's task queue. The editor keeps its last copy in memory, so it works without a system
// clipboard; with one (see EditorClipboard), copies also reach other tabs and editors.

import { visibleWorld } from '../input/viewport';
import type { Document } from '../model';
import { centerOf, contains, type Point } from '../model/geometry';
import { DUPLICATE_OFFSET, deleteElements, withGroups } from '../selection/commands';
import type { Selection } from '../selection/selection';
import type { DocumentStore, Frozen } from '../store';
import type { ClipboardAction } from './events';
import type { EditorClipboard } from './host';
import { pasteElements, payloadBox } from './paste';
import { type ClipboardPayload, copyPayload, readPayload, writePayload } from './payload';
import { type ElementStyle, hasStyle, pasteStyle, styleOf } from './style';

export interface PasteOptions {
  /**
   * World point for the top-left corner of what is pasted ("Paste here"). Without it, a paste
   * lands a little right and down of where it was copied when that is on screen, and in the
   * middle of the screen when it is not, on the page there.
   */
  at?: Point;
  /** Clipboard text to paste instead of the clipboard's, for a host that has it from an event. */
  text?: string;
}

/** Clipboard commands on the editor. */
export interface ClipboardCommands {
  /**
   * Copies elements (default: the selection) with the rest of their groups and the lines between
   * them: into the editor, and onto the system clipboard when the host gave one. Returns whether
   * anything was copied.
   */
  copyElements(ids?: Iterable<string>): boolean;
  /** Copies elements (default: the selection), then deletes them, as one undo step. Locked
   * elements are copied but kept. Returns the ids removed, attached lines included. */
  cutElements(ids?: Iterable<string>): string[];
  /**
   * Pastes what was copied (see `PasteOptions` for where) and selects it, as one undo step. Lines
   * stay attached only to blocks pasted with them. Resolves to the new ids; empty when there is
   * nothing to paste.
   */
  pasteElements(options?: PasteOptions): Promise<string[]>;
  /** Whether this editor has blocks copied. The system clipboard may hold some it doesn't know. */
  canPaste(): boolean;
  /** Copies the look of element `id` (default: the first selected). Returns whether it had one. */
  copyStyle(id?: string): boolean;
  /**
   * Pastes the copied look onto elements (default: the selection), as one undo step: each takes
   * the parts it has (a shape's stroke, a note's colour, a text style…). Returns whether any
   * changed.
   */
  pasteStyle(ids?: Iterable<string>): boolean;
  /** Whether a look was copied. */
  canPasteStyle(): boolean;
}

export interface ClipboardHost {
  readonly store: DocumentStore;
  readonly selection: Selection;
  /** The system clipboard, when the host gave one. */
  readonly clipboard?: EditorClipboard;
  /** The canvas size in px, or null before it is laid out. */
  size(): { width: number; height: number } | null;
  /** Ends typing, so what was typed is kept before the selection is copied or replaced. */
  commit(): void;
}

type Origin = 'user' | 'api';

export class Clipboard {
  readonly #host: ClipboardHost;
  readonly commands: ClipboardCommands;
  #text: string | null = null;
  #payload: ClipboardPayload | null = null;
  // Pastes of the current copy so far: each lands a step further right and down.
  #pastes = 0;
  #style: ElementStyle | null = null;

  constructor(host: ClipboardHost) {
    this.#host = host;
    const targets = (ids: Iterable<string> | undefined) => [...(ids ?? host.selection.ids)];
    this.commands = {
      copyElements: (ids) => this.#copy(targets(ids), true) !== null,
      cutElements: (ids) => this.#cut(targets(ids), 'api', true).removed,
      pasteElements: (options = {}) => this.#pasteFromApi(options),
      canPaste: () => this.#payload !== null,
      copyStyle: (id) => {
        const el = this.#element(id ?? host.selection.ids[0]);
        const style = el ? styleOf(el) : null;
        if (!hasStyle(style)) return false;
        this.#style = style;
        return true;
      },
      pasteStyle: (ids) => {
        const style = this.#style;
        if (!style) return false;
        const chosen = targets(ids);
        let changed = false;
        host.store.change(
          (draft) => {
            changed = pasteStyle(draft, chosen, style);
          },
          { origin: 'api' },
        );
        return changed;
      },
      canPasteStyle: () => this.#style !== null,
    };
  }

  /** Whether the keyboard's cut, copy or paste would act now, with no clipboard data. */
  wants(action: ClipboardAction): boolean {
    return action === 'paste' ? this.#payload !== null : this.#host.selection.size > 0;
  }

  /**
   * Keyboard cut, copy or paste (origin `user`). `data` is the browser event's clipboard, when
   * there was an event. Returns whether it did something.
   */
  run(action: ClipboardAction, data: DataTransfer | null): boolean {
    const { selection } = this.#host;
    if (action === 'paste') {
      const text = data?.getData('text/plain') ?? '';
      // Something else on the system clipboard (text, an image): not blocks to paste.
      if (text !== '' && text !== this.#text) {
        const payload = readPayload(text);
        if (!payload) return false;
        this.#adopt(text, payload, 0);
      }
      if (!this.#payload) return false;
      this.#host.commit();
      return this.#paste(this.#payload, undefined, 'user').length > 0;
    }
    if (selection.size === 0) return false;
    const text =
      action === 'cut'
        ? this.#cut([...selection.ids], 'user', data === null).text
        : this.#copy([...selection.ids], data === null);
    if (text === null) return false;
    data?.setData('text/plain', text);
    return true;
  }

  #element(id: string | undefined) {
    if (id === undefined) return undefined;
    return this.#host.store.document.elements.find((el) => el.id === id);
  }

  #adopt(text: string, payload: ClipboardPayload, pastes: number): void {
    this.#text = text;
    this.#payload = payload;
    this.#pastes = pastes;
  }

  // Copies into memory and, with `system`, onto the system clipboard. Returns the text.
  #copy(ids: string[], system: boolean, pastes = 1): string | null {
    this.#host.commit();
    const payload = copyPayload(this.#host.store.document, ids);
    if (!payload) return null;
    const text = writePayload(payload);
    this.#adopt(text, payload, pastes);
    if (system) this.#write(text);
    return text;
  }

  #cut(ids: string[], origin: Origin, system: boolean): { text: string | null; removed: string[] } {
    // What is cut pastes back where it was first.
    const text = this.#copy(ids, system, 0);
    if (text === null) return { text, removed: [] };
    const { store } = this.#host;
    let removed: string[] = [];
    store.change(
      (draft) => {
        removed = deleteElements(draft, withGroups(draft.document.elements, ids));
      },
      { origin },
    );
    return { text, removed };
  }

  #write(text: string): void {
    const clipboard = this.#host.clipboard;
    if (!clipboard) return;
    try {
      void Promise.resolve(clipboard.write(text)).catch(() => {});
    } catch {
      // Not on the system clipboard; the editor's copy still pastes.
    }
  }

  async #pasteFromApi(options: PasteOptions): Promise<string[]> {
    const at =
      options.at && Number.isFinite(options.at.x) && Number.isFinite(options.at.y)
        ? { x: options.at.x, y: options.at.y }
        : undefined;
    if (options.text !== undefined) {
      const payload = readPayload(options.text);
      if (!payload) return [];
      if (options.text !== this.#text) this.#adopt(options.text, payload, 0);
      return this.#paste(this.#payload as ClipboardPayload, at, 'api');
    }
    const clipboard = this.#host.clipboard;
    if (!clipboard) return this.#payload ? this.#paste(this.#payload, at, 'api') : [];
    // The read waits in the store's queue, so it can't interleave with other changes.
    let ids: string[] = [];
    await this.#host.store.task(
      async () => {
        try {
          return await clipboard.read();
        } catch {
          return null;
        }
      },
      (draft, text) => {
        if (text && text !== this.#text) {
          const payload = readPayload(text);
          // Something else is on the system clipboard: nothing to paste.
          if (!payload) return;
          this.#adopt(text, payload, 0);
        }
        if (!this.#payload) return;
        ids = pasteElements(draft, this.#payload, this.#landing(this.#payload, at));
        this.#pastes += 1;
      },
      { origin: 'api' },
    );
    if (ids.length > 0) this.#select(ids);
    return ids;
  }

  #paste(payload: ClipboardPayload, at: Point | undefined, origin: Origin): string[] {
    let ids: string[] = [];
    this.#host.store.change(
      (draft) => {
        ids = pasteElements(draft, payload, this.#landing(payload, at));
      },
      { origin },
    );
    if (ids.length > 0) {
      this.#pastes += 1;
      this.#select(ids);
    }
    return ids;
  }

  #select(ids: string[]): void {
    const { selection, store } = this.#host;
    const doc: Frozen<Document> = store.document;
    selection.set(withGroups(doc.elements, ids), doc);
  }

  // Where the top-left corner of the pasted box goes.
  #landing(payload: ClipboardPayload, at: Point | undefined): Point {
    if (at) return at;
    const box = payloadBox(payload) ?? { x: 0, y: 0, width: 0, height: 0 };
    const step = this.#pastes * DUPLICATE_OFFSET;
    const size = this.#host.size();
    const view = size
      ? visibleWorld(this.#host.store.document.viewport, size.width, size.height)
      : null;
    const middle = centerOf(box);
    if (!view || contains(view, middle.x, middle.y)) return { x: box.x + step, y: box.y + step };
    // Off screen: the first paste goes in the middle of the screen, later ones step from there.
    const centre = centerOf(view);
    const from = Math.max(0, this.#pastes - 1) * DUPLICATE_OFFSET;
    return { x: centre.x - box.width / 2 + from, y: centre.y - box.height / 2 + from };
  }
}
