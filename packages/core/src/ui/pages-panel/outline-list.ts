// The Outline tab: each page's name, and under it the headings (S to XL) of its text boxes and
// sticky notes, indented by level. A page name shows the page; a heading selects its block and
// centres it (at 100% when the canvas is zoomed out too far to read it). Up and Down move between
// the entries. Uses only the public editor API.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import type { Document } from '../../model';
import { documentOutline } from '../../outline/outline';
import type { Frozen } from '../../store';

/** Below this zoom a heading is too small to read: jumping to it zooms to 100%. */
const READABLE_ZOOM = 0.6;

export class OutlineList {
  readonly element: HTMLElement;
  readonly #editor: Editor;
  readonly #t: Translate;
  #shown: unknown[] = [];

  readonly #showSheet: (id: string) => void;

  /** `showSheet` brings a page into view beside the panel. */
  constructor(
    editor: Editor,
    t: Translate,
    doc: globalThis.Document,
    showSheet: (id: string) => void,
  ) {
    this.#editor = editor;
    this.#showSheet = showSheet;
    this.#t = t;
    const nav = doc.createElement('nav');
    nav.className = 'devella-outline';
    nav.setAttribute('aria-label', t('pages.tab.outline'));
    nav.addEventListener('click', (event) => this.#click(event));
    nav.addEventListener('keydown', (event) => this.#key(event));
    this.element = nav;
  }

  render(doc: Frozen<Document>): void {
    // Same pages and blocks: same outline.
    if (this.#shown[0] === doc.elements && this.#shown[1] === doc.sheets) return;
    this.#shown = [doc.elements, doc.sheets];
    const t = this.#t;
    const owner = this.element.ownerDocument;
    const outline = documentOutline(doc);
    const nodes: HTMLElement[] = [];
    for (const page of outline) {
      const name = owner.createElement('button');
      name.type = 'button';
      name.className = 'devella-outline-page';
      name.textContent = page.sheetId === null ? t('outline.canvas') : page.name;
      if (page.sheetId) name.setAttribute('data-outline-page', page.sheetId);
      else name.disabled = true;
      nodes.push(name);
      for (const heading of page.headings) {
        const button = owner.createElement('button');
        button.type = 'button';
        button.className = 'devella-outline-heading';
        button.setAttribute('data-level', String(heading.level));
        button.setAttribute('data-outline-element', heading.elementId);
        button.textContent = heading.text;
        nodes.push(button);
      }
    }
    if (!outline.some((page) => page.headings.length > 0)) {
      const empty = owner.createElement('p');
      empty.className = 'devella-outline-empty';
      empty.textContent = t('outline.empty');
      nodes.push(empty);
    }
    this.element.replaceChildren(...nodes);
  }

  /** Puts focus on the first entry. */
  focus(): void {
    (this.element.querySelector('button:not([disabled])') as HTMLElement | null)?.focus();
  }

  #click(event: MouseEvent): void {
    const target = (event.target as Element | null)?.closest?.('button');
    if (!target) return;
    const editor = this.#editor;
    const page = target.getAttribute('data-outline-page');
    if (page) {
      this.#showSheet(page);
      return;
    }
    const id = target.getAttribute('data-outline-element');
    if (!id) return;
    const viewport = editor.getViewport();
    if (viewport.zoom < READABLE_ZOOM) editor.setViewport({ ...viewport, zoom: 1 });
    editor.setSelection([id]);
    editor.centerOn([id]);
  }

  #key(event: KeyboardEvent): void {
    const { key } = event;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (key !== 'ArrowUp' && key !== 'ArrowDown') {
      // Enter and Space press the button; other keys stay off the canvas behind the panel.
      if (key !== 'Tab' && key !== 'Escape') event.stopPropagation();
      return;
    }
    const buttons = Array.from(
      this.element.querySelectorAll('button:not([disabled])'),
    ) as HTMLElement[];
    const at = buttons.indexOf(event.target as HTMLElement);
    const next =
      buttons[Math.max(0, Math.min(buttons.length - 1, at + (key === 'ArrowUp' ? -1 : 1)))];
    event.preventDefault();
    event.stopPropagation();
    next?.focus();
  }
}
