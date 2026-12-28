// Reading mode's state (spec, Template, sampul, dan mode baca): one page at a time, fitted to the
// screen, in page order. It only reads the document. Turning pages moves the viewport, which is
// view state; a checkbox ticked while reading is the same command as anywhere else.

import type { Viewport } from '../input/viewport';
import type { EdgeInsets } from '../insets';
import type { Box } from '../model/geometry';
import { mostVisibleSheet, pageOrder, sheetBox } from '../pages';
import type { DocumentStore } from '../store';
import { type ReadingBarPlace, readingViewport } from './fit';
import { type PageTurn, turnedPage } from './navigation';

/** The page reading mode shows. */
export interface ReadingPage {
  /** The page's (sheet's) id. */
  id: string;
  name: string;
  /** Its place in page order, from 0. */
  index: number;
  /** How many pages there are. */
  count: number;
}

/** Reading mode on the editor. */
export interface ReadingCommands {
  /**
   * Shows one page at a time, fitted to the screen, without editing: page `sheetId`, or else the
   * page most in view (else the first). Typing ends and the selection clears. The built-in UI
   * hides its toolbar, bubbles and panels; the watermark stays. While reading, keys only turn
   * pages (arrows, Page Up/Down, Space, Home, End) and Esc leaves; a click follows a link or
   * ticks a checkbox. Returns false when the document has no pages.
   */
  enterReadingMode(sheetId?: string): boolean;
  /**
   * Leaves reading mode: the view goes back to where it was, or to the last page read when that
   * is another page. Returns false when not reading.
   */
  exitReadingMode(): boolean;
  /** The page being read, or null when not reading. */
  getReadingPage(): ReadingPage | null;
  /**
   * Shows another page while reading: by index in page order (kept within the pages) or by id.
   * Returns false when not reading or there is no such page.
   */
  setReadingPage(page: number | string): boolean;
}

export interface ReadingHost {
  readonly store: DocumentStore;
  /** The canvas size, or null before it is laid out. */
  size(): { width: number; height: number } | null;
  /** Room the page keeps clear of at the canvas's edges, besides its own margins, px. */
  insets(): EdgeInsets;
  /** Where the built-in UI's bar is. */
  bar(): ReadingBarPlace;
  /** The world box on screen, or null before the canvas is laid out. */
  visible(): Box | null;
  /** Before reading starts: typing ends, the selection clears, the select tool is picked. */
  prepare(): void;
  /** Reading starts on page `id`, moves to it, or stops (null). */
  showing(id: string | null): void;
}

const same = (a: ReadingPage | null, b: ReadingPage | null) =>
  a === b ||
  (!!a && !!b && a.id === b.id && a.name === b.name && a.index === b.index && a.count === b.count);

export class ReadingMode {
  readonly #host: ReadingHost;
  readonly #listeners = new Set<(page: ReadingPage | null) => void>();
  readonly commands: ReadingCommands;
  #page: ReadingPage | null = null;
  // The view before reading, and the page it started on.
  #before: { viewport: Viewport; id: string } | null = null;
  // The page box last fitted, to fit again when it moves or changes size.
  #fitted: Box | null = null;

  constructor(host: ReadingHost) {
    this.#host = host;
    this.commands = {
      enterReadingMode: (sheetId) => this.enter(sheetId),
      exitReadingMode: () => this.exit(),
      getReadingPage: () => this.#page && { ...this.#page },
      setReadingPage: (page) => this.show(page),
    };
  }

  /** Whether reading mode is on. */
  get active(): boolean {
    return this.#page !== null;
  }

  /** The id of the page being read, or null. */
  get pageId(): string | null {
    return this.#page?.id ?? null;
  }

  enter(sheetId?: string): boolean {
    const doc = this.#host.store.document;
    const pages = pageOrder(doc);
    const sheet =
      (sheetId === undefined
        ? mostVisibleSheet(doc, this.#host.visible())
        : pages.find((s) => s.id === sheetId)) ?? (sheetId === undefined ? pages[0] : undefined);
    if (!sheet) return false;
    if (!this.#page) {
      this.#host.prepare();
      this.#before = { viewport: doc.viewport, id: sheet.id };
    }
    this.#go(sheet.id);
    return true;
  }

  exit(): boolean {
    const page = this.#page;
    if (!page) return false;
    const before = this.#before;
    this.#page = null;
    this.#before = null;
    this.#fitted = null;
    this.#host.showing(null);
    const { store } = this.#host;
    const size = this.#host.size();
    const sheet = store.document.sheets.find((s) => s.id === page.id);
    if (before && before.id === page.id) store.setViewport(before.viewport);
    else if (sheet && size) {
      // The page read last, whole, as the Pages panel shows a page.
      this.#fit(sheetBox(store.document, sheet), size);
    }
    this.#emit();
    return true;
  }

  /** `setReadingPage`: by index in page order, or by id. */
  show(page: number | string): boolean {
    if (!this.#page) return false;
    const pages = pageOrder(this.#host.store.document);
    let sheet = typeof page === 'string' ? pages.find((s) => s.id === page) : undefined;
    if (typeof page === 'number' && Number.isFinite(page) && pages.length) {
      sheet = pages[Math.min(Math.max(Math.round(page), 0), pages.length - 1)];
    }
    if (!sheet) return false;
    this.#go(sheet.id);
    return true;
  }

  turn(turn: PageTurn): void {
    const page = this.#page;
    if (!page) return;
    this.show(turnedPage(page.index, page.count, turn));
  }

  /** The document changed: the page may be gone, renamed, moved or resized. */
  changed(): void {
    const page = this.#page;
    if (!page) return;
    const pages = pageOrder(this.#host.store.document);
    if (!pages.length) {
      this.exit();
      return;
    }
    const kept = pages.find((s) => s.id === page.id);
    // A page that went: the one now in its place.
    this.#go(kept ? kept.id : (pages[Math.min(page.index, pages.length - 1)]?.id ?? page.id));
  }

  /** The canvas's size or the room at its edges changed: fit the page again. */
  refit(): void {
    if (!this.#page) return;
    this.#fitted = null;
    this.#go(this.#page.id);
  }

  /** Calls `listener` with the page when reading starts, turns a page or stops (null). */
  on(listener: (page: ReadingPage | null) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  clear(): void {
    this.#listeners.clear();
  }

  #go(id: string): void {
    const { store } = this.#host;
    const doc = store.document;
    const pages = pageOrder(doc);
    const index = pages.findIndex((s) => s.id === id);
    const sheet = pages[index];
    if (!sheet) return;
    const next: ReadingPage = { id, name: sheet.name, index, count: pages.length };
    const moved = this.#page?.id !== id;
    const before = this.#page;
    this.#page = next;
    if (moved) this.#host.showing(id);
    const box = sheetBox(doc, sheet);
    const size = this.#host.size();
    const fitted = this.#fitted;
    const same_box =
      fitted &&
      fitted.x === box.x &&
      fitted.y === box.y &&
      fitted.width === box.width &&
      fitted.height === box.height;
    if (size && (moved || !same_box)) {
      this.#fitted = box;
      this.#fit(box, size);
    }
    if (!same(before, next)) this.#emit();
  }

  #fit(box: Box, { width, height }: { width: number; height: number }): void {
    const { store } = this.#host;
    const insets = this.#host.insets();
    store.setViewport(readingViewport(box, width, height, insets, this.#host.bar()));
  }

  #emit(): void {
    const page = this.#page && { ...this.#page };
    for (const listener of [...this.#listeners]) listener(page);
  }
}
