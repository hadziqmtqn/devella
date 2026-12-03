// Typing into a text box, sticky note or shape label: a plain <textarea> laid exactly over the
// text, with its font, size, colour, alignment, turn and the zoom. Every keystroke is a store
// change under one undo key, so making a block and typing into it is one undo step. Esc or a
// click outside ends the edit; a text box left empty is removed. Rich text (contenteditable)
// comes in M3. Each kind of block says how its text is read, placed and stored (`editTargets`).

import type { Translate } from '../i18n';
import type { Element, ElementType, TextStyle } from '../model';
import { centerOf, localBox, rotationOf } from '../model/geometry';
import { sheetOrigins } from '../pages';
import { INK } from '../render/text';
import { elementsById } from '../selection/hit';
import { shapeLabelTarget } from '../shapes/editing';
import type { DocumentStore, Frozen } from '../store';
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
  /** The ink typed text shows in, or null for the automatic ink where the block is drawn. */
  ink(el: Frozen<Element>): string | null;
  /**
   * At the end of an edit: `remove` takes the block away (an empty text box), a function tidies
   * it in the same undo step, null leaves it as it is.
   */
  end(el: Frozen<Element>): 'remove' | ((el: Element) => void) | null;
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
  ink: (el) => {
    const color = (el as TextBlock).style.color;
    return color === 'auto' ? null : color;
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
  // Notes are light, so automatic ink is always dark on them.
  ink: (el) => {
    const color = (el as TextBlock).style.color;
    return color === 'auto' ? INK.dark : color;
  },
  end: () => null,
};

/** The blocks that can be typed into, by type. To-do lists and tables add theirs (M2). */
export const editTargets: { [K in ElementType]?: EditTarget } = {
  text: textTarget,
  note: noteTarget,
  shape: shapeLabelTarget,
};

/** How `el`'s text is typed into, or undefined when it has none. */
export function editTargetOf(el: Frozen<Element> | undefined): EditTarget | undefined {
  const target = el && editTargets[el.type];
  return target && (!target.accepts || target.accepts(el)) ? target : undefined;
}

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

interface Session {
  id: string;
  key: string;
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
    area.setAttribute('aria-label', host.t('text.editor'));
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
   * Starts typing into block `id` (a text box, note or shape label), ending any other edit first.
   * Returns false when `id` has no text to type into.
   */
  start(id: string, options: EditStart = {}): boolean {
    if (this.#session?.id === id) return true;
    this.commit();
    const found = this.#element(id);
    if (!found) return false;
    const { key, prepare } = options;
    const before = found.target.read(found.el);
    this.#session = { id, key: key ?? editKey(), created: key !== undefined, before, prepare };
    const area = this.#area;
    area.value = before.plain;
    area.hidden = false;
    this.#host.setEditing(id);
    this.position();
    const focus = () => {
      if (this.#session?.id !== id) return;
      area.focus?.({ preventScroll: true });
      area.setSelectionRange?.(area.value.length, area.value.length);
    };
    focus();
    // A press can still move focus after it ends; take it back once it has.
    setTimeout(focus, 0);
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
    const found = this.#element(session.id);
    const end = found?.target.end(found.el) ?? null;
    if (end === 'remove') {
      if (!(session.created && store.discard(session.key, 'user'))) {
        store.change((draft) => draft.removeElements([session.id]), {
          origin: 'user',
          key: session.key,
        });
      }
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
    const found = this.#element(session.id);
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
    s.color = found.target.ink(el) ?? this.#autoInk(el.id);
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

  #element(id: string): { el: Frozen<Element>; target: EditTarget } | undefined {
    const el = elementsById(this.#host.store.document).get(id);
    const target = editTargetOf(el);
    return el && target ? { el, target } : undefined;
  }

  // Automatic ink comes from the stylesheet (paper, canvas colour or theme) through
  // `--devella-ink`, so it is read back from where the block is drawn.
  #autoInk(id: string): string {
    const node = this.#host.svg.querySelector?.(`[data-id="${CSS.escape(id)}"]`);
    const win = this.#host.container.ownerDocument.defaultView;
    const ink = node && win?.getComputedStyle(node).getPropertyValue('--devella-ink').trim();
    return ink || INK.dark;
  }

  #input(): void {
    const session = this.#session;
    if (!session) return;
    const value = this.#area.value;
    const found = this.#element(session.id);
    if (!found) return;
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
    if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      // Keys go back to the canvas, which then has the block selected.
      this.#host.svg.focus?.({ preventScroll: true });
      this.commit();
    }
  }
}
