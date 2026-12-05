// The surface rich text is typed in: a contenteditable `<div>` laid over a text box or sticky
// note by the text editing (text/editing.ts), which places it like the textarea plain text uses.
// Formatting shows as it is typed, without Markdown markers. The browser types the characters
// (so input methods work); the surface reads its DOM back as rich text after each input and
// redraws it when the browser left anything else than what `richHtml` draws. Line breaks,
// Backspace at the start of a line, paste, undo and the format keys go through the rich text
// operations in edit.ts instead.

import type { LayoutStyle } from '../text/layout';
import { domFromPos, drawRich, posFromDom, readRich } from './dom';
import {
  autoFormat,
  backspaceAtStart,
  breakLine,
  collapsed,
  deleteRange,
  insertText,
  ordered,
  type RichEdit,
  type RichPos,
  type RichRange,
  toggleCheck,
  wholeRange,
} from './edit';
import { applyFormat, formatOf, type TextFormat, type TextFormatState, wordAt } from './format';
import { CHECK_INK } from './highlights';
import { TypingHistory } from './history';
import { parseRichText, serializeRichText } from './markdown';
import { blockText, HEADING_SIZES, type RichBlock, type RichText } from './model';

export interface RichSurfaceHost {
  /** Where the surface goes (over the canvas). */
  readonly container: HTMLElement;
  /** The text changed: its Markdown now. */
  changed(markdown: string): void;
  /** A key the surface does not act on itself (Esc, Tab, Ctrl/Cmd + Enter). */
  key(event: KeyboardEvent): void;
  /** Focus left the surface. */
  blur(): void;
  /** The wheel over the surface: it still pans and zooms the canvas. */
  wheel(event: WheelEvent): void;
  /** Ctrl/Cmd + click on a link. */
  follow(href: string): void;
}

const TICK =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M2.7 5.2l1.6 1.7 3.1-3.6' fill='none' stroke='%23fff' stroke-width='1.3' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")";

/** The surface's stylesheet: marks, links and list markers. */
export const SURFACE_STYLE: string = [
  '[data-devella-rich]{white-space:pre-wrap;overflow-wrap:break-word;cursor:text}',
  '[data-devella-rich] [data-block]{position:relative;padding-left:var(--in,0)}',
  '[data-devella-rich] b{font-weight:700}',
  '[data-devella-rich] u{text-decoration:underline}',
  '[data-devella-rich] mark{color:var(--rich-marked,#2b2840);border-radius:.16em;-webkit-box-decoration-break:clone;box-decoration-break:clone}',
  '[data-devella-rich] [data-link]{color:var(--rich-link,#2f6fd6);text-decoration:underline}',
  "[data-devella-rich] [data-kind=bullet]::before{content:'';position:absolute;left:calc(var(--in) * .5 - .085em);top:calc(.5lh - .085em);width:.17em;height:.17em;border-radius:50%;background:currentColor}",
  "[data-devella-rich] [data-kind=number]::before{content:attr(data-number) '.';position:absolute;right:calc(100% - var(--in) + .3em);top:0}",
  "[data-devella-rich] [data-kind=check]::before{content:'';position:absolute;left:.06em;top:calc(.5lh - .31em);width:.62em;height:.62em;box-sizing:border-box;border:.062em solid currentColor;border-radius:50%;cursor:pointer}",
  '[data-devella-rich][data-check-style=box] [data-kind=check]::before{border-radius:22%}',
  `[data-devella-rich] [data-kind=check][data-checked]::before{background:${CHECK_INK} ${TICK} center/100% no-repeat;border-color:${CHECK_INK}}`,
  '[data-devella-rich] [data-kind=check][data-checked]{color:color-mix(in srgb,currentColor 50%,transparent)}',
].join('');

export class RichSurface {
  readonly #host: RichSurfaceHost;
  readonly #root: HTMLDivElement;
  readonly #off: (() => void)[] = [];
  readonly #history = new TypingHistory();
  #text: RichText = [{ kind: 'paragraph', runs: [] }];
  #markdown = '';
  #style: LayoutStyle = { font: '', fontSize: 24, lineHeight: 1.3 };
  #composing = false;
  // The last selection inside the surface, for when the browser cannot report it.
  #range: RichRange | null = null;
  // The person has typed or moved the caret since the surface opened.
  #touched = false;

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
      this.#composing = true;
    });
    listen('compositionend', () => {
      this.#composing = false;
      this.#input(null);
    });
    listen('paste', (event: ClipboardEvent) => this.#paste(event));
    listen('drop', (event: DragEvent) => event.preventDefault());
    listen('mousedown', (event: MouseEvent) => this.#mousedown(event));
    listen('keyup', () => this.#keepRange());
    listen('mouseup', () => this.#keepRange());
    listen('blur', () => host.blur());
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
    this.#root.hidden = true;
    this.#root.blur?.();
    this.#root.replaceChildren();
  }

  /** Applies `format` to the selection (a caret: the word around it). False when it can't. */
  format(format: TextFormat): boolean {
    const range = this.#selection() ?? wholeRange(this.#text);
    let target = range;
    const marks =
      format.bold !== undefined ||
      format.underline !== undefined ||
      format.highlight !== undefined ||
      format.link !== undefined;
    if (marks && collapsed(range)) target = wordAt(this.#text, range);
    if (format.link && collapsed(target)) {
      // A link on no words: the address (or page name) is its label.
      const label = format.link
        .trim()
        .replace(/^#/, '')
        .replace(/^[a-z]+:\/\//i, '');
      const inserted = insertText(this.#text, target, label, {});
      const end = inserted.caret;
      const start = { block: end.block, offset: end.offset - label.length };
      const linked = applyFormat(inserted.text, { start, end }, format, this.#style.fontSize);
      if (!linked) return false;
      this.#apply({ text: linked, caret: end }, false);
      return true;
    }
    const next = applyFormat(this.#text, target, format, this.#style.fontSize);
    if (!next) return false;
    this.#apply({ text: next, caret: range.end }, false, range);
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
      if (key === 'b' || key === 'u') {
        event.preventDefault();
        const state = this.formatState();
        this.format(key === 'b' ? { bold: !state.bold } : { underline: !state.underline });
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
      const edit = this.#delete(range, event.key === 'Backspace');
      if (edit !== undefined) {
        event.preventDefault();
        if (edit) this.#apply(edit, false);
        return;
      }
    }
    this.#host.key(event);
  }

  // Deletions the browser would get wrong: across lines, or at a line's start or end. Undefined
  // leaves the key to the browser; null takes it and does nothing.
  #delete(range: RichRange, back: boolean): RichEdit | null | undefined {
    const { start, end } = ordered(range);
    if (!collapsed(range)) {
      return start.block === end.block ? undefined : deleteRange(this.#text, range);
    }
    if (back && start.offset === 0) return backspaceAtStart(this.#text, start.block);
    const block = this.#text[start.block] as RichBlock;
    if (!back && start.offset === blockText(block).length) {
      if (start.block === this.#text.length - 1) return null;
      return deleteRange(this.#text, { start, end: { block: start.block + 1, offset: 0 } });
    }
    return undefined;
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

  #input(event: InputEvent | null): void {
    if (this.#composing) return;
    this.#touched = true;
    const before = this.#snapshot();
    const text = readRich(this.#root);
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

  #snapshot(): { markdown: string; caret: RichPos } {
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
    const markdown = serializeRichText(edit.text);
    // Drawn again only when the browser left something else than the rich text's own drawing.
    drawRich(this.#root, edit.text, this.#style);
    this.#select(keep ?? { start: edit.caret, end: edit.caret });
    if (markdown !== this.#markdown) {
      this.#markdown = markdown;
      this.#host.changed(markdown);
    }
  }

  #undo(redo: boolean): void {
    const current = this.#snapshot();
    const to = redo ? this.#history.redo(current) : this.#history.undo(current);
    if (!to) return;
    this.#commit({ text: parseRichText(to.markdown), caret: to.caret });
  }

  #draw(): void {
    this.#root.replaceChildren();
    drawRich(this.#root, this.#text, this.#style);
  }

  // ---- selection ----

  #keepRange(): void {
    this.#touched = true;
    const range = this.#selection();
    if (range) this.#range = range;
  }

  #selection(): RichRange | null {
    const range = this.#domRange();
    if (!range) return this.#range;
    const start = posFromDom(this.#root, range.startContainer, range.startOffset);
    const end = posFromDom(this.#root, range.endContainer, range.endOffset);
    if (!start || !end) return this.#range;
    this.#range = { start, end };
    return this.#range;
  }

  // The selection inside the surface as a DOM range, also inside a shadow root.
  #domRange(): AbstractRange | null {
    const root = this.#root;
    const doc = root.ownerDocument;
    const owner = root.getRootNode?.() ?? doc;
    const shadow =
      owner !== doc && owner.nodeType === 11
        ? (owner as ShadowRoot & { getSelection?(): Selection })
        : null;
    const selection = shadow?.getSelection?.() ?? doc.getSelection?.();
    if (!selection) return null;
    const composed = (
      selection as Selection & {
        getComposedRanges?(options: unknown): StaticRange[];
      }
    ).getComposedRanges;
    if (shadow && !shadow.getSelection && composed) {
      try {
        const [range] = composed.call(selection, { shadowRoots: [shadow] });
        if (range && root.contains(range.startContainer)) return range;
      } catch {
        // Older engines take the shadow roots as arguments.
        const [range] = (composed as (...roots: ShadowRoot[]) => StaticRange[]).call(
          selection,
          shadow,
        );
        if (range && root.contains(range.startContainer)) return range;
      }
    }
    if (!selection.rangeCount) return null;
    const range = selection.getRangeAt(0);
    return root.contains(range.startContainer) ? range : null;
  }

  #select(range: RichRange): void {
    this.#range = range;
    const root = this.#root;
    const doc = root.ownerDocument;
    const owner = (root.getRootNode?.() ?? doc) as ShadowRoot & { getSelection?(): Selection };
    const selection =
      (owner !== (doc as unknown) && owner.getSelection?.()) || doc.getSelection?.();
    if (!selection) return;
    const a = domFromPos(root, range.start);
    const b = domFromPos(root, range.end);
    try {
      selection.setBaseAndExtent(a.node, a.offset, b.node, b.offset);
    } catch {
      // Not in the document (yet): the next selection read falls back to `#range`.
    }
  }
}

// The fields of a text style that decide where its lines go.
function layoutStyle(style: LayoutStyle): LayoutStyle {
  const { font, fontSize, lineHeight, ruled } = style;
  return ruled === undefined
    ? { font, fontSize, lineHeight }
    : { font, fontSize, lineHeight, ruled };
}
