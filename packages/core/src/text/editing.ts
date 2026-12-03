// Typing into a block: a plain <textarea> laid exactly over its text, with its font, size, colour,
// alignment, turn and the zoom. Every keystroke is a store change under one undo key, so making a
// block and typing into it is one undo step. Esc or a click outside ends the edit.
//
// What is typed into comes from an `EditTarget`: the text of a text box or sticky note
// (`TextTarget`, below; a text box left empty is removed), or a part of another block, such as a
// to-do list's title or one of its items (todo/editing.ts). Rich text (contenteditable) comes in M3.

import type { Translate } from '../i18n';
import type { Element, TextStyle } from '../model';
import { centerOf, localBox, rotationOf } from '../model/geometry';
import { sheetOrigins } from '../pages';
import { INK } from '../render/text';
import { elementsById } from '../selection/hit';
import type { DocumentStore, Draft, Frozen } from '../store';
import { type LayoutStyle, layoutText } from './layout';
import { markdownToPlain, plainToMarkdown } from './markdown';
import { fontFamily } from './measure';

export interface TextEditingHost {
  readonly store: DocumentStore;
  readonly t: Translate;
  /** The editor's container: the textarea goes in it, over the canvas. */
  readonly container: HTMLElement;
  readonly svg: SVGSVGElement;
  /** Hides the block's own drawn text while the textarea shows it (null: none). */
  setEditing(id: string | null): void;
  /** The edit of `id` ended; `kept` is false when an empty text box was removed. */
  ended(id: string, kept: boolean): void;
}

/** Where the textarea lies and how its text looks. */
export interface EditFrame {
  /** The text's left edge and top, in the block's parent coordinates before the block turns. */
  x: number;
  y: number;
  /** Where lines wrap (with `wrap` false, how wide the textarea is). */
  width: number;
  style: LayoutStyle & { align: TextStyle['align'] };
  /** False: lines break only where a newline was typed. */
  wrap: boolean;
  /** The text colour; undefined: the colour the block's text is drawn in, read from the drawing. */
  ink?: string;
  /**
   * Painted behind the textarea's text, covering the block's own drawing of it (for targets whose
   * drawing `setEditing` does not hide). Default none.
   */
  background?: string;
}

/** What a target can do during its edit. */
export interface EditContext {
  readonly store: DocumentStore;
  /** The edit's undo key: every change made under it is part of one undo step. */
  readonly key: string;
  /** What is typed into was made for this edit, under `key` (a block just placed). */
  readonly created: boolean;
  readonly area: HTMLTextAreaElement;
  /** Changes the document as part of the edit. True when it changed. */
  change(recipe: (draft: Draft) => void): boolean;
  /** Shows `value` with the caret at `caret` (default: the end) and lays the textarea over again. */
  show(value: string, caret?: number): void;
  /** Ends the edit, as Esc does. */
  end(): void;
}

/** What an edit types into: a block's text, or a part of a block. */
export interface EditTarget {
  /** The block typed in. */
  readonly id: string;
  /** The textarea's accessible name. */
  label(t: Translate): string;
  /** The text typed into, or null when `el` no longer has it (deleted, undone, another type). */
  read(el: Frozen<Element>): string | null;
  /** Where the textarea lies while it shows `value`. */
  frame(el: Frozen<Element>, value: string): EditFrame;
  /** The textarea's text changed: store it. */
  input(edit: EditContext): void;
  /**
   * A key pressed while typing (not while composing). True when the target handled it; otherwise
   * Esc and Ctrl/Cmd + Enter end the edit.
   */
  key?(event: KeyboardEvent, edit: EditContext): boolean;
  /** The edit ended: tidy up. False when the block itself was removed. */
  finish(edit: EditContext): boolean;
}

interface Session {
  target: EditTarget;
  context: EditContext;
}

const STYLE: Partial<CSSStyleDeclaration> = {
  position: 'absolute',
  zIndex: '1',
  margin: '0',
  padding: '0',
  border: '0',
  outline: 'none',
  background: 'transparent',
  resize: 'none',
  overflow: 'hidden',
  overflowWrap: 'break-word',
  boxSizing: 'content-box',
  minWidth: '1px',
  transformOrigin: '0 0',
};

let keys = 0;

/** An undo key for one edit session. */
export function editKey(): string {
  keys += 1;
  return `text-edit-${keys}`;
}

/** Typing into a text box or sticky note: its text, as plain words. */
export class TextTarget implements EditTarget {
  readonly id: string;
  // The text as it was when typing started, and its words: unchanged words keep any Markdown.
  #before: { text: string; plain: string } | null = null;

  constructor(id: string) {
    this.id = id;
  }

  label(t: Translate): string {
    return t('text.editor');
  }

  read(el: Frozen<Element>): string | null {
    if (el.type !== 'text' && el.type !== 'note') return null;
    const plain = markdownToPlain(el.text);
    this.#before ??= { text: el.text, plain };
    return plain;
  }

  frame(el: Frozen<Element>, value: string): EditFrame {
    const block = el as Frozen<Extract<Element, { type: 'text' | 'note' }>>;
    const { style } = block;
    const box = localBox(block);
    const frame: EditFrame = { x: box.x, y: box.y, width: box.width, style, wrap: true };
    if (block.type === 'note') {
      frame.x += block.padding;
      frame.y += block.padding;
      frame.width = Math.max(10, box.width - 2 * block.padding);
    } else if (block.autoWidth) {
      // Room for the next letter, so the line does not break before the block grows.
      frame.width = layoutText(value, style, null).width + style.fontSize;
      if (style.align === 'center') frame.x -= (frame.width - box.width) / 2;
      if (style.align === 'right') frame.x -= frame.width - box.width;
      frame.wrap = false;
    }
    // Notes are light, so automatic ink on them is dark; on a text box it depends on the surface.
    if (style.color !== 'auto') frame.ink = style.color;
    else if (block.type === 'note') frame.ink = INK.dark;
    return frame;
  }

  input(edit: EditContext): void {
    const value = edit.area.value;
    const before = this.#before;
    const text = before && value === before.plain ? before.text : plainToMarkdown(value);
    edit.change((draft) => {
      draft.updateElement(this.id, (el) => {
        if (el.type === 'text' || el.type === 'note') el.text = text;
      });
    });
  }

  finish(edit: EditContext): boolean {
    const el = elementsById(edit.store.document).get(this.id);
    if (el?.type !== 'text' || markdownToPlain(el.text).trim()) return el !== undefined;
    // A text box left empty goes; one made for this edit goes without an undo step.
    if (!(edit.created && edit.store.discard(edit.key, 'user'))) {
      edit.change((draft) => draft.removeElements([this.id]));
    }
    return false;
  }
}

export class TextEditing {
  readonly #host: TextEditingHost;
  // Made on the first edit, so an editor nobody types in has no textarea.
  #textarea: HTMLTextAreaElement | null = null;
  #session: Session | null = null;
  readonly #off: (() => void)[] = [];

  constructor(host: TextEditingHost) {
    this.#host = host;
  }

  get #area(): HTMLTextAreaElement {
    if (this.#textarea) return this.#textarea;
    const host = this.#host;
    const doc = host.container.ownerDocument;
    const area = doc.createElement('textarea');
    this.#textarea = area;
    Object.assign(area.style, STYLE);
    area.hidden = true;
    area.spellcheck = false;
    area.setAttribute('data-devella-text-editor', '');
    host.container.append(area);

    const listen = (type: string, fn: (event: never) => void) => {
      area.addEventListener(type, fn as EventListener);
      this.#off.push(() => area.removeEventListener(type, fn as EventListener));
    };
    listen('input', () => this.#input());
    listen('blur', () => this.commit());
    listen('keydown', (event: KeyboardEvent) => this.#key(event));
    // The wheel still pans and zooms the canvas while the pointer is over the text.
    listen('wheel', (event: WheelEvent) => {
      event.preventDefault();
      const Wheel = doc.defaultView?.WheelEvent;
      if (Wheel) host.svg.dispatchEvent(new Wheel('wheel', event));
    });
    return area;
  }

  /** The id of the block being typed in, or null. */
  get editing(): string | null {
    return this.#session?.target.id ?? null;
  }

  /** What is being typed into, or null. */
  get target(): EditTarget | null {
    return this.#session?.target ?? null;
  }

  /**
   * Starts typing into a text box or note (by id), or into any `target`, ending any other edit
   * first. `key` is the undo key what is typed into was just made under, if it was. Returns false
   * when there is nothing to type into.
   */
  start(target: string | EditTarget, key?: string): boolean {
    if (typeof target === 'string') {
      const current = this.#session?.target;
      if (current instanceof TextTarget && current.id === target) return true;
      target = new TextTarget(target);
    }
    this.commit();
    const el = elementsById(this.#host.store.document).get(target.id);
    const value = el ? target.read(el) : null;
    if (value === null) return false;
    const session: Session = { target, context: this.#context(target, key) };
    this.#session = session;
    const area = this.#area;
    area.value = value;
    area.hidden = false;
    this.#host.setEditing(target.id);
    this.position();
    const focus = () => {
      if (this.#session !== session) return;
      area.focus?.({ preventScroll: true });
      area.setSelectionRange?.(area.value.length, area.value.length);
    };
    focus();
    // A press can still move focus after it ends; take it back once it has.
    setTimeout(focus, 0);
    return true;
  }

  /** Ends the edit: what was typed is kept, and the target tidies up (an empty text box goes). */
  commit(): void {
    const session = this.#session;
    if (!session) return;
    this.#session = null;
    this.#area.hidden = true;
    this.#area.blur?.();
    this.#host.setEditing(null);
    const { target, context } = session;
    const el = elementsById(this.#host.store.document).get(target.id);
    const kept = el !== undefined && target.finish(context);
    this.#host.ended(target.id, kept);
  }

  /** Lays the textarea over the block again (after a change, a pan or a zoom). */
  position(): void {
    const session = this.#session;
    if (!session) return;
    const { target } = session;
    const doc = this.#host.store.document;
    const el = elementsById(doc).get(target.id);
    if (!el || target.read(el) === null) {
      // Undone, deleted or replaced by a load: nothing to commit to.
      this.#session = null;
      this.#area.hidden = true;
      this.#host.setEditing(null);
      this.#host.ended(target.id, false);
      return;
    }
    const area = this.#area;
    const { x, y, width, style, wrap, ink, background } = target.frame(el, area.value);
    const { x: vx, y: vy, zoom } = doc.viewport;
    const origin = el.parentId === null ? undefined : sheetOrigins(doc).get(el.parentId);
    const ox = origin?.x ?? 0;
    const oy = origin?.y ?? 0;
    const sx = (ox + x) * zoom + vx;
    const sy = (oy + y) * zoom + vy;
    area.setAttribute('aria-label', target.label(this.#host.t));
    const s = area.style;
    s.left = `${sx}px`;
    s.top = `${sy}px`;
    s.width = `${Math.max(1, width * zoom)}px`;
    s.font = `${style.fontSize * zoom}px ${fontFamily(style.font)}`;
    s.lineHeight = String(style.lineHeight);
    s.textAlign = style.align;
    s.whiteSpace = wrap ? 'pre-wrap' : 'pre';
    s.color = ink ?? this.#drawnInk(el);
    s.background = background ?? 'transparent';
    // Turned with the block, around the block's centre.
    const rotation = rotationOf(el);
    const c = centerOf(localBox(el));
    s.transformOrigin = `${(ox + c.x) * zoom + vx - sx}px ${(oy + c.y) * zoom + vy - sy}px`;
    s.transform = rotation ? `rotate(${rotation}deg)` : '';
    s.height = '0px';
    s.height = `${area.scrollHeight ?? 0}px`;
  }

  destroy(): void {
    this.commit();
    for (const off of this.#off.splice(0)) off();
    this.#textarea?.remove();
    this.#textarea = null;
  }

  #context(target: EditTarget, key: string | undefined): EditContext {
    const host = this.#host;
    const area = this.#area;
    const editKeyOf = key ?? editKey();
    const live = () => this.#session?.target === target;
    return {
      store: host.store,
      key: editKeyOf,
      created: key !== undefined,
      area,
      change: (recipe) => host.store.change(recipe, { origin: 'user', key: editKeyOf }),
      show: (value, caret = value.length) => {
        if (!live()) return;
        area.value = value;
        area.setSelectionRange?.(caret, caret);
        this.position();
      },
      end: () => {
        if (!live()) return;
        // Keys go back to the canvas, which then has the block selected.
        host.svg.focus?.({ preventScroll: true });
        this.commit();
      },
    };
  }

  // The colour a block's text is drawn in. Automatic ink on a text box comes from the stylesheet
  // (paper, canvas colour or theme), so it is read back from where the block is drawn.
  #drawnInk(el: Frozen<Element>): string {
    const node = this.#host.svg.querySelector?.(`[data-id="${CSS.escape(el.id)}"] [data-text]`);
    const win = this.#host.container.ownerDocument.defaultView;
    const fill = node && win?.getComputedStyle(node).fill;
    return fill || INK.dark;
  }

  #input(): void {
    const session = this.#session;
    if (!session) return;
    session.target.input(session.context);
    this.position();
  }

  #key(event: KeyboardEvent): void {
    // Typing never reaches the canvas's shortcuts (or the host page's).
    event.stopPropagation();
    if (event.isComposing) return;
    const session = this.#session;
    if (!session || session.target.key?.(event, session.context)) return;
    if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      session.context.end();
    }
  }
}
