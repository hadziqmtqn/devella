// Typing into a text box, sticky note, shape label, table cell or to-do line: a plain <textarea>
// laid exactly over the text, with its font, size, colour, alignment, turn and the zoom. Every
// keystroke is a store change under one undo key, so making a block and typing into it is one
// undo step. Esc or a click outside ends the edit; a text box left empty is removed. Rich text
// (contenteditable) comes in M3. Each kind of block says how its text is read, placed and stored
// (`editTargets`); a target can also move the edit within its block: on Tab (a table's next
// cell), or on keys and line breaks it takes itself (a to-do list's next item).

import { AS_CHOSEN, DARK_CANVAS, type Palette } from '../color';
import type { Translate } from '../i18n';
import type { Element, ElementType, NoteElement, TextStyle } from '../model';
import { centerOf, localBox, rotationOf } from '../model/geometry';
import { sheetOrigins } from '../pages';
import { INK, noteInk } from '../render/text';
import { elementsById } from '../selection/hit';
import { shapeLabelTarget } from '../shapes/editing';
import type { DocumentStore, Draft, Frozen } from '../store';
import { tableCellTarget } from '../table/editing';
import { todoLineTarget } from '../todo/editing';
import { layoutText } from './layout';
import { markdownToPlain, plainToMarkdown } from './markdown';
import { fontFamily } from './measure';

/** Where the textarea lies over a block's text: its parent's coordinates, before rotation. */
export interface EditFrame {
  x: number;
  y: number;
  width: number;
  style: Frozen<TextStyle>;
  /** False: lines break only at newlines (a text box that follows its text). */
  wrap: boolean;
}

/** The text of a block as an edit began: as stored, and as typed (its plain words). */
export interface EditText {
  text: string;
  plain: string;
}

/** How typing reads, places and stores the text of one kind of block. */
export interface EditTarget {
  /** Whether `el` has text to type into (a shape: only rectangles, ellipses and diamonds). */
  accepts?(el: Frozen<Element>): boolean;
  read(el: Frozen<Element>): EditText;
  /** Stores what is typed, `value`, in `el` (a draft copy). */
  write(el: Element, value: string, before: EditText): void;
  frame(el: Frozen<Element>, value: string): EditFrame;
  /**
   * The ink typed text shows in, as `palette` (the colours of what the block sits on) shows it,
   * or null for the automatic ink where the block is drawn.
   */
  ink(el: Frozen<Element>, palette: Palette): string | null;
  /**
   * At the end of an edit: `remove` takes the block away (an empty text box), `discard` takes the
   * edit back when the block was readied for it (a to-do item added for it and left empty), a
   * function tidies it in the same undo step, null leaves it as it is.
   */
  end(el: Frozen<Element>): 'remove' | 'discard' | ((el: Element) => void) | null;
  /** The `data-part` of the drawn text the textarea covers (a table cell); absent: all of it. */
  readonly part?: string;
  /** What the textarea is called while it types here; default "Text content". */
  label?(t: Translate): string;
  /**
   * Where Tab (Shift + Tab: `back`) moves the edit within the block, or null to stay: a table's
   * next cell. The typing there is a new undo step.
   */
  next?(el: Frozen<Element>, back: boolean): EditMove | null;
  /**
   * A key the block acts on instead of typing it (a to-do list: Backspace at the start of an item
   * joins it to the one above, Up and Down move between lines): where the edit goes on, or `end`
   * to end it. Null types the key as usual.
   */
  key?(el: Frozen<Element>, key: EditKey): EditMove | 'end' | null;
  /**
   * Typed or pasted text with a line break in it, which the block takes as a move instead of a
   * line of its text (a to-do list starts the next item). Null keeps the line break.
   */
  lineBreak?(el: Frozen<Element>, value: string, caret: number): EditMove | null;
}

/** A key pressed while typing, with the textarea's text and selection. */
export interface EditKey {
  key: string;
  shiftKey: boolean;
  value: string;
  start: number;
  end: number;
}

/** A move of the edit within a block, from `EditTarget.next`, `key` or `lineBreak`. */
export interface EditMove {
  target: EditTarget;
  /** Runs first, under the next edit's undo key (a table row added for the next cell). */
  change?: (draft: Draft) => void;
  /** Typing there is part of the same undo step (a to-do list's next line); default: a new one. */
  sameStep?: boolean;
  /** Where the caret goes in the text there; default: its end. */
  caret?: number;
}

type TextBlock = Frozen<Extract<Element, { type: 'text' | 'note' }>>;

const markdownText = (el: TextBlock): EditText => ({
  text: el.text,
  plain: markdownToPlain(el.text),
});

// Words left as they were keep any Markdown they had.
function writeMarkdown(el: Element, value: string, before: EditText): void {
  if (el.type !== 'text' && el.type !== 'note') return;
  el.text = value === before.plain ? before.text : plainToMarkdown(value);
}

const textTarget: EditTarget = {
  read: (el) => markdownText(el as TextBlock),
  write: writeMarkdown,
  frame(el, value) {
    const block = el as Frozen<Extract<Element, { type: 'text' }>>;
    const { style } = block;
    const box = localBox(block);
    if (!block.autoWidth) return { x: box.x, y: box.y, width: box.width, style, wrap: true };
    // Room for the next letter, so the line does not break before the block grows.
    const width = layoutText(value, style, null).width + style.fontSize;
    const shift =
      style.align === 'center'
        ? (width - box.width) / 2
        : style.align === 'right'
          ? width - box.width
          : 0;
    return { x: box.x - shift, y: box.y, width, style, wrap: false };
  },
  ink: (el, palette) => {
    const color = (el as TextBlock).style.color;
    return color === 'auto' ? null : palette.ink(color);
  },
  end: (el) => (markdownToPlain((el as TextBlock).text).trim() ? null : 'remove'),
};

const noteTarget: EditTarget = {
  read: (el) => markdownText(el as TextBlock),
  write: writeMarkdown,
  frame(el) {
    const note = el as Frozen<Extract<Element, { type: 'note' }>>;
    const box = localBox(note);
    const pad = note.padding;
    return {
      x: box.x + pad,
      y: box.y + pad,
      width: Math.max(10, box.width - 2 * pad),
      style: note.style,
      wrap: true,
    };
  },
  // Notes carry their own card, so automatic ink follows the card as drawn.
  ink: (el, palette) => noteInk(el as Frozen<NoteElement>, palette),
  end: () => null,
};

/**
 * The blocks that can be typed into, by type (a table: its first cell; a to-do list: its title,
 * though the editor picks the line, see `Todos.edit`).
 */
export const editTargets: { [K in ElementType]?: EditTarget } = {
  text: textTarget,
  note: noteTarget,
  shape: shapeLabelTarget,
  table: tableCellTarget({ row: 0, col: 0 }),
  todo: todoLineTarget('title'),
};

// `target`, when it can type into `el`.
function usable(
  target: EditTarget | undefined,
  el: Frozen<Element> | undefined,
): EditTarget | undefined {
  return el && target && (!target.accepts || target.accepts(el)) ? target : undefined;
}

/** How `el`'s text is typed into, or undefined when it has none. */
export function editTargetOf(el: Frozen<Element> | undefined): EditTarget | undefined {
  return usable(el && editTargets[el.type], el);
}

export interface TextEditingHost {
  readonly store: DocumentStore;
  readonly t: Translate;
  /** The editor's container: the textarea goes in it, over the canvas. */
  readonly container: HTMLElement;
  readonly svg: SVGSVGElement;
  /**
   * Hides the block's own drawn text while the textarea shows it (null: none), or only `part` of
   * it (a table cell's `data-part`).
   */
  setEditing(id: string | null, part?: string): void;
  /** The edit of `id` ended; `kept` is false when an empty text box was removed. */
  ended(id: string, kept: boolean): void;
}

interface Session {
  id: string;
  key: string;
  /** How this edit reads, places and stores the text. */
  target: EditTarget;
  /** The block was made for this edit: an empty one is taken back without an undo step. */
  created: boolean;
  /** The text as it was, and its words: unchanged words keep any Markdown it had. */
  before: EditText;
  /** Readies the block for its first keystroke (a shape gets its label). */
  prepare?: (el: Element) => void;
}

/** Options for `TextEditing.start`. */
export interface EditStart {
  /** The undo key the block was just made under, if it was. */
  key?: string;
  /** Runs on the block with the first keystroke, in the same undo step. */
  prepare?: (el: Element) => void;
  /** Types into this part of the block instead of its own text (one table cell). */
  target?: EditTarget;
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
    return this.#session?.id ?? null;
  }

  /**
   * Starts typing into block `id` (a text box, note, shape label or table cell), ending any other
   * edit first. Returns false when `id` has no text to type into.
   */
  start(id: string, options: EditStart = {}): boolean {
    const { key, prepare, target } = options;
    const current = this.#session;
    if (current?.id === id && (!target || target.part === current.target.part)) return true;
    this.commit();
    const found = this.#element(id, target);
    if (!found) return false;
    this.#open({
      id,
      key: key ?? editKey(),
      target: found.target,
      created: key !== undefined,
      before: found.target.read(found.el),
      prepare,
    });
    return true;
  }

  /** Ends the edit: the text is kept, and an empty text box is removed. */
  commit(): void {
    const session = this.#session;
    if (!session) return;
    this.#session = null;
    this.#area.hidden = true;
    this.#area.blur?.();
    this.#host.setEditing(null);
    const { store } = this.#host;
    const found = this.#element(session.id, session.target);
    const end = found?.target.end(found.el) ?? null;
    if (end === 'remove') {
      if (!(session.created && store.discard(session.key, 'user'))) {
        store.change((draft) => draft.removeElements([session.id]), {
          origin: 'user',
          key: session.key,
        });
      }
    } else if (end === 'discard') {
      if (session.created) store.discard(session.key, 'user');
    } else if (end) {
      store.change((draft) => draft.updateElement(session.id, end), {
        origin: 'user',
        key: session.key,
      });
    }
    this.#host.ended(session.id, found !== undefined && end !== 'remove');
  }

  /** Lays the textarea over the block again (after a change, a pan or a zoom). */
  position(): void {
    const session = this.#session;
    if (!session) return;
    const doc = this.#host.store.document;
    const found = this.#element(session.id, session.target);
    if (!found) {
      // Undone, deleted or replaced by a load: nothing to commit to.
      this.#session = null;
      this.#area.hidden = true;
      this.#host.setEditing(null);
      this.#host.ended(session.id, false);
      return;
    }
    const area = this.#area;
    // Placed as it will be after the first keystroke readies it (a new label's style).
    let el = found.el;
    if (session.prepare) {
      const copy = structuredClone(el) as Element;
      session.prepare(copy);
      el = copy;
    }
    const { x: left, y: top, width, style, wrap } = found.target.frame(el, area.value);
    const box = localBox(el);
    const { x: vx, y: vy, zoom } = doc.viewport;
    const origin = el.parentId === null ? undefined : sheetOrigins(doc).get(el.parentId);
    const ox = origin?.x ?? 0;
    const oy = origin?.y ?? 0;
    const sx = (ox + left) * zoom + vx;
    const sy = (oy + top) * zoom + vy;
    const s = area.style;
    s.left = `${sx}px`;
    s.top = `${sy}px`;
    s.width = `${Math.max(1, width * zoom)}px`;
    s.font = `${style.fontSize * zoom}px ${fontFamily(style.font)}`;
    s.lineHeight = String(style.lineHeight);
    s.textAlign = style.align;
    s.whiteSpace = wrap ? 'pre-wrap' : 'pre';
    const surface = this.#surface(el.id);
    s.color = found.target.ink(el, surface.palette) ?? surface.ink();
    // Turned with the block, around the block's centre.
    const rotation = rotationOf(el);
    const c = centerOf(box);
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

  // Block `id` and how it is typed into: `target`, or its kind's own.
  #element(
    id: string,
    target?: EditTarget,
  ): { el: Frozen<Element>; target: EditTarget } | undefined {
    const el = elementsById(this.#host.store.document).get(id);
    const usableTarget = target ? usable(target, el) : editTargetOf(el);
    return el && usableTarget ? { el, target: usableTarget } : undefined;
  }

  // Shows the textarea for `session`, focused, with the caret at `caret` (default: the end).
  #open(session: Session, caret?: number): void {
    const { id, target } = session;
    const { t } = this.#host;
    this.#session = session;
    const area = this.#area;
    area.value = session.before.plain;
    area.hidden = false;
    area.setAttribute('aria-label', target.label?.(t) ?? t('text.editor'));
    this.#host.setEditing(id, target.part);
    this.position();
    const opened = area.value;
    const focus = () => {
      if (this.#session !== session) return;
      area.focus?.({ preventScroll: true });
      // Typing that came first has put the caret where it belongs.
      if (area.value !== opened) return;
      const at = Math.min(caret ?? opened.length, opened.length);
      area.setSelectionRange?.(at, at);
    };
    focus();
    // A press can still move focus after it ends; take it back once it has.
    setTimeout(focus, 0);
  }

  // Tab and Shift + Tab: the edit moves within the block (a table's next cell).
  #move(back: boolean): void {
    const session = this.#session;
    const found = session && this.#element(session.id, session.target);
    const step = found?.target.next?.(found.el, back);
    if (session && step) this.#go(session, step);
  }

  // The edit goes on in another part of the same block, as a new undo step unless `step` keeps
  // the same one. A change that readies the next part (a new row) belongs to that step.
  #go(session: Session, step: EditMove): void {
    const key = step.sameStep ? session.key : editKey();
    if (step.change) this.#host.store.change(step.change, { origin: 'user', key });
    const next = this.#element(session.id, step.target);
    if (!next) return;
    this.#open(
      {
        id: session.id,
        key,
        target: next.target,
        created: step.sameStep === true && session.created,
        before: next.target.read(next.el),
      },
      step.caret,
    );
  }

  // What the block is drawn on, read back from where it is drawn: its palette (loose on a dark
  // canvas, the scene marks its layer `data-tone="dark"` and colours are derived tones) and its
  // automatic ink, from the stylesheet (paper, canvas colour or theme) through `--devella-ink`.
  #surface(id: string): { palette: Palette; ink: () => string } {
    const node = this.#host.svg.querySelector?.(`[data-id="${CSS.escape(id)}"]`);
    const layer = node?.closest?.('[data-layer="loose"]');
    const palette = layer?.getAttribute('data-tone') === 'dark' ? DARK_CANVAS : AS_CHOSEN;
    const ink = () => {
      const win = this.#host.container.ownerDocument.defaultView;
      const value = node && win?.getComputedStyle(node).getPropertyValue('--devella-ink').trim();
      return value || INK.dark;
    };
    return { palette, ink };
  }

  #input(): void {
    const session = this.#session;
    if (!session) return;
    const area = this.#area;
    const value = area.value;
    const found = this.#element(session.id, session.target);
    if (!found) return;
    if (value.includes('\n') && found.target.lineBreak) {
      const caret = area.selectionStart ?? value.length;
      const step = found.target.lineBreak(found.el, value, caret);
      if (step) {
        this.#go(session, step);
        return;
      }
    }
    this.#host.store.change(
      (draft) => {
        draft.updateElement(session.id, (el) => {
          session.prepare?.(el);
          found.target.write(el, value, session.before);
        });
      },
      { origin: 'user', key: session.key },
    );
    this.position();
  }

  #key(event: KeyboardEvent): void {
    // Typing never reaches the canvas's shortcuts (or the host page's).
    event.stopPropagation();
    if (event.isComposing) return;
    const modified = event.ctrlKey || event.metaKey || event.altKey;
    const session = this.#session;
    const found = session && !modified ? this.#element(session.id, session.target) : undefined;
    if (session && found?.target.key) {
      const area = this.#area;
      const value = area.value;
      const start = area.selectionStart ?? value.length;
      const step = found.target.key(found.el, {
        key: event.key,
        shiftKey: event.shiftKey,
        value,
        start,
        end: area.selectionEnd ?? start,
      });
      if (step) {
        event.preventDefault();
        if (step === 'end') {
          this.#host.svg.focus?.({ preventScroll: true });
          this.commit();
        } else {
          this.#go(session, step);
        }
        return;
      }
    }
    if (event.key === 'Tab' && !modified && this.#session?.target.next) {
      event.preventDefault();
      this.#move(event.shiftKey);
      return;
    }
    if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      // Keys go back to the canvas, which then has the block selected.
      this.#host.svg.focus?.({ preventScroll: true });
      this.commit();
    }
  }
}
