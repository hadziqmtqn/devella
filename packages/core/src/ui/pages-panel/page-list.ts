// The Pages tab: a row per page in page order with its thumbnail, name, and size and orientation.
// A click (or Enter) shows the page; dragging a row, or Alt + Up / Down, moves the page; a double
// click on the name, or F2, renames it. Up and Down move between rows, Home and End to the first
// and last. With the context menu, a right click, a long press or Shift + F10 on a row opens the
// page menu (Delete page is there). Uses only the public editor API.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import type { Document, Sheet } from '../../model';
import { isCover } from '../../pages/cover';
import { pageOrder } from '../../pages/layout';
import { sheetSize } from '../../pages/paper';
import type { Frozen } from '../../store';
import { bindMenuRequests, type PageMenuOpener } from '../context-menu/requests';
import { bindRowDrag } from './drag';
import type { Thumbnails } from './thumbnails';

/** "A4 · Portrait", "Square", "Custom · Landscape". */
export function sizeLabel(sheet: Frozen<Sheet>, t: Translate): string {
  const { size, orientation } = sheetSize(sheet);
  const name = t(`pages.paper.${size}`);
  if (size === 'square') return name;
  return t('pages.size', { size: name, orientation: t(`pages.orientation.${orientation}`) });
}

export class PageList {
  readonly element: HTMLOListElement;
  readonly #editor: Editor;
  readonly #t: Translate;
  readonly #thumbnails: Thumbnails;
  readonly #rows = new Map<string, HTMLLIElement>();
  readonly #stopDrag: () => void;
  readonly #stopMenu: (() => void) | null;
  /** The page last shown from the panel: highlighted, and the + button copies its size. */
  #current: string | null = null;
  #focused: string | null = null;
  #renaming: string | null = null;

  readonly #showSheet: (id: string) => void;

  /** `showSheet` brings a page into view beside the panel; `menu` opens a page's menu. */
  constructor(
    editor: Editor,
    t: Translate,
    thumbnails: Thumbnails,
    doc: globalThis.Document,
    showSheet: (id: string) => void,
    menu?: PageMenuOpener,
  ) {
    this.#editor = editor;
    this.#showSheet = showSheet;
    this.#t = t;
    this.#thumbnails = thumbnails;
    const list = doc.createElement('ol');
    list.className = 'devella-pages-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', t('pages.list'));
    list.setAttribute('aria-description', t('pages.reorderHint'));
    this.element = list;
    list.addEventListener('click', (event) => this.#click(event));
    list.addEventListener('dblclick', (event) => this.#dblclick(event));
    list.addEventListener('keydown', (event) => this.#key(event));
    list.addEventListener('focusin', (event) => {
      const row = this.#rowOf(event.target);
      if (row) this.#focused = row.getAttribute('data-page');
    });
    this.#stopDrag = bindRowDrag(list, {
      rows: () => this.#orderedRows(),
      canDrag: (row) => !row.hasAttribute('data-cover'),
      move: (row, index) => this.#move(row.getAttribute('data-page') ?? '', index),
    });
    this.#stopMenu = menu
      ? bindMenuRequests(list, {
          target: (node) => {
            // The rename field keeps the browser's menu (spelling, input methods).
            if ((node as Element | null)?.closest?.('input')) return null;
            const row = this.#rowOf(node);
            const id = row?.getAttribute('data-page');
            return row && id ? { sheet: id, el: row } : null;
          },
          open: menu,
          busy: () => list.querySelector('[data-dragging]') !== null,
        })
      : null;
  }

  /** The page the + button copies: the current one, else the last page. */
  get current(): string | null {
    return this.#current;
  }

  destroy(): void {
    this.#stopDrag();
    this.#stopMenu?.();
  }

  /** Brings the rows in step with `doc`. */
  render(doc: Frozen<Document>): void {
    const pages = pageOrder(doc);
    const ids = new Set(pages.map((s) => s.id));
    for (const [id, row] of this.#rows) {
      if (!ids.has(id)) {
        row.remove();
        this.#rows.delete(id);
      }
    }
    if (this.#current && !ids.has(this.#current)) this.#current = null;
    const focusable = this.#focused && ids.has(this.#focused) ? this.#focused : pages[0]?.id;
    pages.forEach((sheet, i) => {
      const row = this.#row(sheet.id);
      this.#fillRow(row, doc, sheet, i, pages.length);
      row.setAttribute('tabindex', sheet.id === focusable ? '0' : '-1');
      // In page order, moving only rows out of place (focus stays on a moved row).
      const at = this.element.children[i];
      if (at !== row) this.element.insertBefore(row, at ?? null);
    });
  }

  /** Puts focus on the row of page `id` (default: the focusable one). */
  focus(id?: string): void {
    const row = (id && this.#rows.get(id)) || this.element.querySelector('[tabindex="0"]');
    (row as HTMLElement | null)?.focus();
  }

  #row(id: string): HTMLLIElement {
    let row = this.#rows.get(id);
    if (row) return row;
    const doc = this.element.ownerDocument;
    row = doc.createElement('li');
    row.className = 'devella-page';
    row.setAttribute('role', 'option');
    row.setAttribute('data-page', id);
    const thumb = doc.createElement('span');
    thumb.className = 'devella-page-thumb';
    const meta = doc.createElement('span');
    meta.className = 'devella-page-meta';
    const name = doc.createElement('span');
    name.className = 'devella-page-name';
    const size = doc.createElement('span');
    size.className = 'devella-page-size';
    meta.append(name, size);
    row.append(thumb, meta);
    this.#rows.set(id, row);
    return row;
  }

  #fillRow(
    row: HTMLLIElement,
    doc: Frozen<Document>,
    sheet: Frozen<Sheet>,
    i: number,
    total: number,
  ): void {
    const t = this.#t;
    const [thumb, meta] = Array.from(row.children) as HTMLElement[];
    const [name, size] = Array.from(meta?.children ?? []) as HTMLElement[];
    if (this.#renaming !== sheet.id && name && name.textContent !== sheet.name) {
      name.textContent = sheet.name;
    }
    if (size) size.textContent = sizeLabel(sheet, t);
    row.setAttribute(
      'aria-label',
      t('pages.item', { name: sheet.name, number: i + 1, total, size: sizeLabel(sheet, t) }),
    );
    row.setAttribute('aria-selected', String(sheet.id === this.#current));
    if (isCover(sheet)) row.setAttribute('data-cover', '');
    else row.removeAttribute('data-cover');
    if (thumb) this.#thumbnails.fill(thumb, doc, sheet.id);
  }

  #orderedRows(): HTMLElement[] {
    return Array.from(this.element.children) as HTMLElement[];
  }

  #rowOf(target: EventTarget | null): HTMLElement | null {
    const row = (target as Element | null)?.closest?.('[data-page]') as HTMLElement | null;
    return row && this.element.contains(row) ? row : null;
  }

  #show(id: string): void {
    this.#current = id;
    for (const [rowId, row] of this.#rows) {
      row.setAttribute('aria-selected', String(rowId === id));
    }
    this.#showSheet(id);
  }

  #move(id: string, index: number): void {
    if (!this.#editor.reorderSheet(id, index)) return;
    this.#focused = id;
    this.render(this.#editor.getDocument());
    // Moving the row's node can drop the focus; keyboard shortcuts (undo) keep working here.
    this.focus(id);
  }

  #click(event: MouseEvent): void {
    const row = this.#rowOf(event.target);
    if (!row || (event.target as Element).closest('input')) return;
    this.#show(row.getAttribute('data-page') ?? '');
  }

  #dblclick(event: MouseEvent): void {
    const target = event.target as Element | null;
    const row = this.#rowOf(target);
    if (row && target?.closest('.devella-page-name')) this.#rename(row);
  }

  #key(event: KeyboardEvent): void {
    const row = this.#rowOf(event.target);
    if (!row || (event.target as Element).closest('input')) return;
    const rows = this.#orderedRows();
    const at = rows.indexOf(row);
    const id = row.getAttribute('data-page') ?? '';
    const { key } = event;
    let handled = true;
    if (event.altKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
      this.#move(id, at + (key === 'ArrowUp' ? -1 : 1));
    } else if (event.altKey || event.ctrlKey || event.metaKey) {
      handled = false;
    } else if (key === 'ArrowUp' || key === 'ArrowDown' || key === 'Home' || key === 'End') {
      const next =
        key === 'Home'
          ? 0
          : key === 'End'
            ? rows.length - 1
            : Math.max(0, Math.min(rows.length - 1, at + (key === 'ArrowUp' ? -1 : 1)));
      this.#roveTo(rows[next]);
    } else if (key === 'Enter' || key === ' ') {
      this.#show(id);
    } else if (key === 'F2') {
      this.#rename(row);
    } else {
      handled = false;
    }
    if (handled) {
      event.preventDefault();
      event.stopPropagation(); // not a nudge, delete or tool key on the canvas
    }
  }

  #roveTo(row: HTMLElement | undefined): void {
    if (!row) return;
    for (const other of this.#rows.values()) other.setAttribute('tabindex', '-1');
    row.setAttribute('tabindex', '0');
    row.focus();
  }

  // A name field in place of the name: Enter or leaving it keeps the new name, Esc the old one.
  #rename(row: HTMLElement): void {
    const id = row.getAttribute('data-page') ?? '';
    const name = row.querySelector('.devella-page-name');
    if (!name || this.#renaming) return;
    this.#renaming = id;
    const input = row.ownerDocument.createElement('input');
    input.type = 'text';
    input.className = 'devella-page-rename';
    input.value = name.textContent ?? '';
    input.setAttribute('aria-label', this.#t('menu.renameLabel'));
    name.replaceChildren(input);
    let open = true;
    const close = (keep: boolean) => {
      if (!open) return;
      open = false;
      this.#renaming = null;
      if (keep) this.#editor.renameSheet(id, input.value);
      const sheet = this.#editor.getDocument().sheets.find((s) => s.id === id);
      name.replaceChildren(sheet?.name ?? '');
      this.render(this.#editor.getDocument());
    };
    input.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault();
        close(event.key === 'Enter');
        this.focus(id);
      }
    });
    input.addEventListener('blur', () => close(true));
    input.focus({ preventScroll: true });
    input.select();
  }
}
