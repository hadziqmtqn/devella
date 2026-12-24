// The surface rich text is typed in: a contenteditable `<div>` laid over a text box or sticky
// note by the text editing (text/editing.ts), which places it like the textarea plain text uses.
// Formatting shows as it is typed, without Markdown markers. The browser types the characters
// (so input methods work); the surface reads its DOM back as rich text after each input and
// redraws it when the browser left anything else than what `richHtml` draws, though never in the
// middle of a word being composed (a phone's keyboard, Japanese input). Line breaks, Backspace at
// the start of a line, paste, undo and the format keys go through the rich text operations in
// edit.ts instead.

import { textAction } from '../shortcuts/text';
import type { LayoutStyle } from '../text/layout';
import { domFromPos, drawRich, posFromDom, readRich } from './dom';
import { domRange, type SurfaceSelection, selectDom, selectionOf } from './dom-selection';
import {
  autoFormat,
  breakLine,
  collapsed,
  insertText,
  keyDeletion,
  type RichEdit,
  type RichPos,
  type RichRange,
  toggleCheck,
  wholeRange,
} from './edit';
import {
  formatOf,
  formatSelection,
  type TextFormat,
  type TextFormatState,
  toggledFormat,
} from './format';
import { type Snapshot, TypingHistory } from './history';
import { parseRichText, serializeRichText } from './markdown';
import { HEADING_SIZES, type RichBlock, type RichText } from './model';
import { SURFACE_STYLE } from './surface-style';

export interface RichSurfaceHost {
  /** Where the surface goes (over the canvas). */
  readonly container: HTMLElement;
  /** The text changed: its Markdown now. */
  changed(markdown: string): void;
  /** A key the surface does not act on itself (Esc, Tab, Ctrl/Cmd + Enter). */
  key(event: KeyboardEvent): void;
  /** Focus left the surface. */
  blur(event: FocusEvent): void;
  /** The selection changed (or a press making it ended). */
  selected(): void;
  /** Ctrl/Cmd + K: the link box is asked for. */
  link(): void;
  /** The wheel over the surface: it still pans and zooms the canvas. */
  wheel(event: WheelEvent): void;
  /** Ctrl/Cmd + click on a link. */
  follow(href: string): void;
}

export class RichSurface {
  readonly #host: RichSurfaceHost;
  readonly #root: HTMLDivElement;
  readonly #off: (() => void)[] = [];
  readonly #history = new TypingHistory();
  #text: RichText = [{ kind: 'paragraph', runs: [] }];
  #markdown = '';
  #style: LayoutStyle = { font: '', fontSize: 24, lineHeight: 1.3 };
  // The state before the word being composed, or null when none is: a whole word is one undo step.
  #composing: Snapshot | null = null;
  // The last selection inside the surface, for when the browser cannot report it.
  #range: RichRange | null = null;
  // The person has typed or moved the caret since the surface opened.
  #touched = false;
  // A mouse button pressed on the surface is still down (a selection is being dragged).
  #pressing = false;

  constructor(host: RichSurfaceHost) {
    this.#host = host;
    const doc = host.container.ownerDocument;
    const root = doc.createElement('div');
    this.#root = root;
    root.hidden = true;
    root.contentEditable = 'true';
    root.spellcheck = false;
    root.setAttribute('role', 'textbox');
    root.setAttribute('aria-multiline', 'true');
    root.setAttribute('data-devella-text-editor', '');
    root.setAttribute('data-devella-rich', '');
    const sheet = doc.createElement('style');
    sheet.textContent = SURFACE_STYLE;
    host.container.append(sheet, root);
    this.#off.push(() => sheet.remove());

    const listen = (type: string, fn: (event: never) => void) => {
      root.addEventListener(type, fn as EventListener);
      this.#off.push(() => root.removeEventListener(type, fn as EventListener));
    };
    listen('keydown', (event: KeyboardEvent) => this.#keydown(event));
    listen('beforeinput', (event: InputEvent) => this.#beforeInput(event));
    listen('input', (event: InputEvent) => this.#input(event));
    listen('compositionstart', () => {
      this.#composing = this.#snapshot();
    });
    listen('compositionend', () => {
      const before = this.#composing;
      this.#composing = null;
      // None when the edit ended first, as when the window loses focus.
      if (before) this.#input(null, before);
    });
    listen('paste', (event: ClipboardEvent) => this.#paste(event));
    listen('drop', (event: DragEvent) => event.preventDefault());
    listen('mousedown', (event: MouseEvent) => this.#mousedown(event));
    listen('keyup', () => this.#keepRange());
    listen('mouseup', () => this.#keepRange());
    listen('blur', (event: FocusEvent) => host.blur(event));
    const onDoc = (type: string, fn: () => void) => {
      doc.addEventListener?.(type, fn);
      this.#off.push(() => doc.removeEventListener?.(type, fn));
    };
    onDoc('selectionchange', () => this.#selectionChanged());
    onDoc('mouseup', () => {
      if (!this.#pressing) return;
      this.#pressing = false;
      host.selected();
    });
    listen('wheel', (event: WheelEvent) => {
      event.preventDefault();
      host.wheel(event);
    });
  }

  /** The surface's element, which the text editing places and styles. */
  get element(): HTMLDivElement {
    return this.#root;
  }

  /** The Markdown typed so far. */
  get markdown(): string {
    return this.#markdown;
  }

  /** Shows `markdown` in `style`, the caret at the end (or `caret`, a character offset). */
  show(markdown: string, style: LayoutStyle, checkStyle?: string): void {
    this.#style = layoutStyle(style);
    this.#markdown = markdown;
    this.#text = parseRichText(markdown);
    this.#history.reset();
    if (checkStyle) this.#root.setAttribute('data-check-style', checkStyle);
    else this.#root.removeAttribute('data-check-style');
    this.#root.hidden = false;
    this.#draw();
    this.#range = null;
    this.#touched = false;
  }

  /** Puts the caret at the end, focused. */
  focus(): void {
    this.#root.focus?.({ preventScroll: true });
    const end = wholeRange(this.#text).end;
    this.#select({ start: end, end });
  }

  /** Whether typing has moved the caret since it opened (then focusing leaves it). */
  get touched(): boolean {
    return this.#touched;
  }

  /** Redraws when the block's text size or font changed while typing. */
  restyle(style: LayoutStyle): void {
    const s = this.#style;
    if (
      s.font === style.font &&
      s.fontSize === style.fontSize &&
      s.lineHeight === style.lineHeight &&
      s.ruled === style.ruled
    ) {
      return;
    }
    this.#style = layoutStyle(style);
    const range = this.#selection();
    this.#draw();
    if (range) this.#select(range);
  }

  hide(): void {
    this.#composing = null;
    this.#root.hidden = true;
    this.#root.blur?.();
    this.#root.replaceChildren();
  }

  /**
   * The selection: its words, whether it is a caret, whether a press is still making it, and
   * where it is on the page (null when not laid out). Null while hidden.
   */
  selection(): SurfaceSelection | null {
    if (this.#root.hidden) return null;
    const range = this.#selection() ?? wholeRange(this.#text);
    return selectionOf(this.#root, this.#text, range, this.#pressing);
  }

  /** Focuses the surface again, with the selection it had. */
  refocus(): void {
    if (this.#root.hidden) return;
    const range = this.#range;
    this.#root.focus?.({ preventScroll: true });
    if (range) this.#select(range);
  }

  /** Applies `format` to the selection (a caret: the word around it). False when it can't. */
  format(format: TextFormat): boolean {
    const range = this.#selection() ?? wholeRange(this.#text);
    const done = formatSelection(this.#text, range, format, this.#style.fontSize);
    if (!done) return false;
    this.#apply(done.edit, false, done.keep);
    return true;
  }

  /** The format of the selection. */
  formatState(): TextFormatState {
    return formatOf(this.#text, this.#selection() ?? wholeRange(this.#text));
  }

  destroy(): void {
    for (const off of this.#off.splice(0)) off();
    this.#root.remove();
  }

  // ---- events ----

  #keydown(event: KeyboardEvent): void {
    // Typing never reaches the canvas's shortcuts (or the host page's).
    event.stopPropagation();
    if (event.isComposing || this.#composing) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && !event.altKey) {
      if (key === 'z' || key === 'y') {
        event.preventDefault();
        this.#undo(key === 'y' || event.shiftKey);
        return;
      }
      const action = textAction(event);
      if (action) {
        event.preventDefault();
        if (action === 'link') this.#host.link();
        else this.format(toggledFormat(action, this.formatState()));
        return;
      }
      // Italic is not part of Devella's rich text.
      if (key === 'i') {
        event.preventDefault();
        return;
      }
    }
    const range = this.#selection();
    if (event.key === 'Enter' && !mod && !event.altKey && range) {
      event.preventDefault();
      this.#apply(breakLine(this.#text, range), false);
      return;
    }
    if ((event.key === 'Backspace' || event.key === 'Delete') && !mod && !event.altKey && range) {
      const edit = keyDeletion(this.#text, range, event.key === 'Backspace');
      if (edit !== undefined) {
        event.preventDefault();
        if (edit) this.#apply(edit, false);
        return;
      }
    }
    this.#host.key(event);
  }

  #beforeInput(event: InputEvent): void {
    const type = event.inputType;
    if (type === 'insertParagraph' || type === 'insertLineBreak') {
      // Enter the keydown did not see (an on-screen keyboard).
      event.preventDefault();
      const range = this.#selection();
      if (range) this.#apply(breakLine(this.#text, range), false);
    } else if (type === 'historyUndo' || type === 'historyRedo') {
      event.preventDefault();
      this.#undo(type === 'historyRedo');
    } else if (type.startsWith('format') || type === 'insertFromDrop') {
      event.preventDefault();
    }
  }

  #input(event: InputEvent | null, before: Snapshot = this.#snapshot()): void {
    this.#touched = true;
    const text = readRich(this.#root);
    if (this.#composing) {
      // Passed on letter by letter, as the edit can end before the word does (#294), but not drawn
      // or selected, which would break the word off.
      this.#text = text;
      this.#send();
      return;
    }
    const caret = this.#selection()?.end ?? wholeRange(text).end;
    let edit: RichEdit = { text, caret };
    if (event?.inputType === 'insertText' && event.data === ' ') {
      const style = this.#style;
      // `### ` on M text, the size of the heading, stays text: that heading is plain text.
      const skip = (kind: Omit<RichBlock, 'runs'>) =>
        kind.kind === 'heading' && HEADING_SIZES[kind.level ?? 1] === style.fontSize;
      edit = autoFormat(text, caret, skip) ?? edit;
    }
    this.#history.record(before, edit.text === text, Date.now());
    this.#commit(edit);
  }

  #paste(event: ClipboardEvent): void {
    event.preventDefault();
    const pasted = event.clipboardData?.getData('text/plain') ?? '';
    const range = this.#selection();
    if (!pasted || !range) return;
    this.#apply(insertText(this.#text, range, pasted), false);
  }

  #mousedown(event: MouseEvent): void {
    if (event.button === 0) this.#pressing = true;
    const target = event.target as Element | null;
    if (!target) return;
    const link = target.closest?.('[data-link]');
    if (link && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      this.#host.follow(link.getAttribute('data-link') ?? '');
      return;
    }
    // A press on a checklist item's box ticks it.
    if (target.getAttribute('data-kind') !== 'check' || target.parentElement !== this.#root) return;
    const indent = Number.parseFloat(getComputedStyle(target).paddingLeft) || 0;
    if (event.offsetX > indent) return;
    event.preventDefault();
    const index = Array.from(this.#root.children).indexOf(target);
    const range = this.#selection();
    this.#apply(
      { text: toggleCheck(this.#text, index), caret: range?.end ?? { block: index, offset: 0 } },
      false,
      range ?? undefined,
    );
  }

  // ---- state ----

  #snapshot(): Snapshot {
    const caret = this.#range?.end ?? wholeRange(this.#text).end;
    return { markdown: this.#markdown, caret };
  }

  // A change made by the surface itself: kept for undo, drawn, and passed on.
  #apply(edit: RichEdit, join: boolean, keep?: RichRange): void {
    this.#touched = true;
    this.#history.record(this.#snapshot(), join);
    this.#commit(edit, keep);
  }

  #commit(edit: RichEdit, keep?: RichRange): void {
    this.#text = edit.text;
    // Drawn again only when the browser left something else than the rich text's own drawing. That
    // breaks off a word being composed, and Chromium sends no `compositionend` for it.
    if (drawRich(this.#root, edit.text, this.#style)) this.#composing = null;
    this.#select(keep ?? { start: edit.caret, end: edit.caret });
    this.#send();
  }

  // Passes the text on, when it changed.
  #send(): void {
    const markdown = serializeRichText(this.#text);
    if (markdown === this.#markdown) return;
    this.#markdown = markdown;
    this.#host.changed(markdown);
  }

  #undo(redo: boolean): void {
    const current = this.#snapshot();
    const to = redo ? this.#history.redo(current) : this.#history.undo(current);
    if (!to) return;
    this.#commit({ text: parseRichText(to.markdown), caret: to.caret });
  }

  #draw(): void {
    this.#composing = null;
    this.#root.replaceChildren();
    drawRich(this.#root, this.#text, this.#style);
  }

  // ---- selection ----

  #keepRange(): void {
    this.#touched = true;
    const range = this.#selection();
    if (range) this.#range = range;
  }

  #selectionChanged(): void {
    if (this.#root.hidden || !domRange(this.#root)) return;
    this.#selection();
    this.#host.selected();
  }

  #selection(): RichRange | null {
    const range = domRange(this.#root);
    if (!range) return this.#range;
    const start = posFromDom(this.#root, range.startContainer, range.startOffset);
    const end = posFromDom(this.#root, range.endContainer, range.endOffset);
    if (!start || !end) return this.#range;
    this.#range = { start, end };
    return this.#range;
  }

  #select(range: RichRange): void {
    this.#range = range;
    const root = this.#root;
    selectDom(root, () => [domFromPos(root, range.start), domFromPos(root, range.end)]);
  }
}

// The fields of a text style that decide where its lines go.
function layoutStyle(style: LayoutStyle): LayoutStyle {
  const { font, fontSize, lineHeight, ruled } = style;
  return ruled === undefined
    ? { font, fontSize, lineHeight }
    : { font, fontSize, lineHeight, ruled };
}
