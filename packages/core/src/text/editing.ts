// Typing into a text box, a sticky note or a table cell: a plain <textarea> laid exactly over the
// block (or the cell), with its font, size, colour, alignment, turn and the zoom. Every keystroke
// is a store change under one undo key, so making a block and typing into it is one undo step.
// Esc or a click outside ends the edit; a text box left empty is removed. In a table, Tab and
// Shift + Tab go to the next and previous cell (each cell's typing is its own undo step), and Tab
// on the last cell adds a row. Cell text stays plain. Rich text (contenteditable) comes in M3.

import type { Translate } from '../i18n';
import type { Element } from '../model';
import { centerOf, localBox, rotationOf } from '../model/geometry';
import { sheetOrigins } from '../pages';
import { INK } from '../render/text';
import { elementsById } from '../selection/hit';
import type { DocumentStore, Frozen } from '../store';
import { insertRow, nextCell, setCell } from '../table/commands';
import { CELL_PAD_X, CELL_PAD_Y, type CellRef, cellBox, cellTextWidth } from '../table/layout';
import { cellInk, cellPart } from '../table/render';
import { layoutText } from './layout';
import { markdownToPlain, plainToMarkdown } from './markdown';
import { fontFamily } from './measure';

export interface TextEditingHost {
  readonly store: DocumentStore;
  readonly t: Translate;
  /** The editor's container: the textarea goes in it, over the canvas. */
  readonly container: HTMLElement;
  readonly svg: SVGSVGElement;
  /**
   * Hides the block's own drawn text while the textarea shows it (null: none); with `part`, only
   * that part (a table cell's `data-part`).
   */
  setEditing(id: string | null, part?: string | null): void;
  /** The edit of `id` ended; `kept` is false when an empty text box was removed. */
  ended(id: string, kept: boolean): void;
}

interface Session {
  id: string;
  key: string;
  /** The block was made for this edit: an empty one is taken back without an undo step. */
  created: boolean;
  /** The text as it was, and its words: unchanged words keep any Markdown it had. */
  text: string;
  plain: string;
  /** The table cell being typed in; null for a text box or note. */
  cell: CellRef | null;
}

type Editable = Frozen<Extract<Element, { type: 'text' | 'note' | 'table' }>>;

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

  /** The table cell being typed in, or null. */
  get cell(): Readonly<CellRef> | null {
    return this.#session?.cell ?? null;
  }

  /**
   * Starts typing into text box or note `id`, or into cell `cell` of table `id` (default the
   * first cell), ending any other edit first. `key` is the undo key the block was just made
   * under, if it was. Returns false when `id` is not a text, note or table, or has no such cell.
   */
  start(id: string, key?: string, cell?: CellRef): boolean {
    const current = this.#session;
    if (current?.id === id && (cell === undefined || sameCell(current.cell, cell))) return true;
    this.commit();
    const el = this.#element(id);
    if (!el) return false;
    let session: Session;
    if (el.type === 'table') {
      const at = { row: cell?.row ?? 0, col: cell?.col ?? 0 };
      if (!cellBox(el, at)) return false;
      const value = el.cells[at.row]?.[at.col] ?? '';
      session = { id, key: key ?? editKey(), created: false, text: value, plain: value, cell: at };
    } else {
      const plain = markdownToPlain(el.text);
      session = {
        id,
        key: key ?? editKey(),
        created: key !== undefined,
        text: el.text,
        plain,
        cell: null,
      };
    }
    this.#session = session;
    const area = this.#area;
    area.value = session.plain;
    area.hidden = false;
    this.#label(session.cell);
    this.#host.setEditing(id, session.cell && cellPart(session.cell));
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
    const el = this.#element(session.id);
    let kept = el !== undefined;
    if (el?.type === 'text' && !markdownToPlain(el.text).trim()) {
      kept = false;
      if (!(session.created && store.discard(session.key, 'user'))) {
        store.change((draft) => draft.removeElements([session.id]), {
          origin: 'user',
          key: session.key,
        });
      }
    }
    this.#host.ended(session.id, kept);
  }

  /** Lays the textarea over the block again (after a change, a pan or a zoom). */
  position(): void {
    const session = this.#session;
    if (!session) return;
    const doc = this.#host.store.document;
    const el = this.#element(session.id);
    const cell = session.cell && el?.type === 'table' ? cellBox(el, session.cell) : null;
    if (!el || (session.cell && !cell)) {
      // Undone, deleted or replaced by a load: nothing to commit to.
      this.#session = null;
      this.#area.hidden = true;
      this.#host.setEditing(null);
      this.#host.ended(session.id, false);
      return;
    }
    const area = this.#area;
    const { style } = el;
    const box = localBox(el);
    let left = box.x;
    let top = box.y;
    let width = box.width;
    let wrap = true;
    if (el.type === 'table' && cell && session.cell) {
      left = cell.x + CELL_PAD_X;
      top = cell.y + CELL_PAD_Y;
      width = cellTextWidth(el, session.cell.col);
    } else if (el.type === 'note') {
      left += el.padding;
      top += el.padding;
      width = Math.max(10, box.width - 2 * el.padding);
    } else if (el.type === 'text' && el.autoWidth) {
      // Room for the next letter, so the line does not break before the block grows.
      width = layoutText(area.value, style, null).width + style.fontSize;
      if (style.align === 'center') left -= (width - box.width) / 2;
      if (style.align === 'right') left -= width - box.width;
      wrap = false;
    }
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
    s.color = this.#ink(el);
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

  #element(id: string): Editable | undefined {
    const el = elementsById(this.#host.store.document).get(id);
    return el?.type === 'text' || el?.type === 'note' || el?.type === 'table' ? el : undefined;
  }

  // The colour the block's text is drawn in. Automatic ink on a text box or table comes from the
  // stylesheet (paper, canvas colour or theme), so it is read back from where the block is drawn.
  #ink(el: Editable): string {
    const win = this.#host.container.ownerDocument.defaultView;
    const escaped = typeof CSS === 'undefined' ? el.id : CSS.escape(el.id);
    if (el.type === 'table') {
      const fixed = cellInk(el, this.#session?.cell?.row ?? 0);
      if (fixed) return fixed;
      const node = this.#host.svg.querySelector?.(`[data-id="${escaped}"]`);
      const ink = node && win?.getComputedStyle(node).getPropertyValue('--devella-ink').trim();
      return ink || INK.dark;
    }
    if (el.style.color !== 'auto') return el.style.color;
    if (el.type === 'note') return INK.dark;
    const node = this.#host.svg.querySelector?.(`[data-id="${escaped}"] [data-text]`);
    const fill = node && win?.getComputedStyle(node).fill;
    return fill || INK.dark;
  }

  // What the textarea is called: "Text content", or which cell of a table.
  #label(cell: CellRef | null): void {
    const { t } = this.#host;
    this.#area.setAttribute(
      'aria-label',
      cell ? t('table.cell', { row: cell.row + 1, column: cell.col + 1 }) : t('text.editor'),
    );
  }

  // Tab and Shift + Tab in a table: the next or previous cell, a new row after the last cell.
  #tab(dir: 1 | -1): void {
    const session = this.#session;
    const el = session && this.#element(session.id);
    if (!session?.cell || el?.type !== 'table') return;
    const { cell, addRow } = nextCell(el, session.cell, dir);
    if (sameCell(cell, session.cell)) return;
    // The next cell's typing is its own undo step; a row added for it belongs to that step.
    const key = editKey();
    if (addRow) {
      this.#host.store.change((draft) => insertRow(draft, session.id), { origin: 'user', key });
    }
    const table = this.#element(session.id);
    if (table?.type !== 'table' || !cellBox(table, cell)) return;
    const value = table.cells[cell.row]?.[cell.col] ?? '';
    this.#session = { ...session, key, created: false, text: value, plain: value, cell };
    const area = this.#area;
    area.value = value;
    area.setSelectionRange?.(value.length, value.length);
    this.#label(cell);
    this.#host.setEditing(session.id, cellPart(cell));
    this.position();
  }

  #input(): void {
    const session = this.#session;
    if (!session) return;
    const value = this.#area.value;
    if (session.cell) {
      const at = session.cell;
      this.#host.store.change((draft) => setCell(draft, session.id, at, value), {
        origin: 'user',
        key: session.key,
      });
      this.position();
      return;
    }
    const text = value === session.plain ? session.text : plainToMarkdown(value);
    this.#host.store.change(
      (draft) => {
        draft.updateElement(session.id, (el) => {
          if (el.type === 'text' || el.type === 'note') el.text = text;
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
    if (event.key === 'Tab' && this.#session?.cell && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      this.#tab(event.shiftKey ? -1 : 1);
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

const sameCell = (a: CellRef | null, b: CellRef | null) =>
  a === b || (a !== null && b !== null && a.row === b.row && a.col === b.col);
