// The editor's find commands: search the document, highlight every hit on the canvas, and centre
// the active one. Searching only reads the document; the highlights are view state, never saved
// and never an undo step. While a search is on, an edit searches again, so the highlights follow
// the document.

import { centerViewport } from '../input/viewport';
import type { Document } from '../model';
import type { Box } from '../model/geometry';
import { elementsById } from '../selection/hit';
import type { DocumentStore, Frozen } from '../store';
import { partBox } from './boxes';
import type { FindHighlightState } from './overlay';
import { type FindMatch, findInDocument } from './search';

/** A find match and where it is drawn. */
export interface FindHit extends FindMatch {
  /** The line, to-do item, table cell or block the match is in, in world coordinates. */
  box: Box;
}

/** Find commands on the editor. */
export interface FindCommands {
  /**
   * Finds every occurrence of `query`, any case, in text boxes, sticky notes, to-do lists, table
   * cells and shape and line labels, and highlights them on the canvas. Hits come page by page in
   * page order (the canvas's own blocks last), each page top to bottom. Searching the same query
   * again (after an edit) keeps the active hit; a new query has none. An empty query clears the
   * highlights.
   */
  find(query: string): readonly FindHit[];
  /**
   * Makes hit `index` of the last `find` the active one: drawn stronger and centred on screen at
   * the same zoom. Returns it, or null when there is no such hit.
   */
  showFindHit(index: number): FindHit | null;
  /** Ends the search: the highlights go. */
  clearFind(): void;
}

export interface FindHost {
  readonly store: DocumentStore;
  /** The canvas size, or null before it is laid out. */
  size(): { width: number; height: number } | null;
  /** The highlights changed: draw them on the next frame. */
  redraw(): void;
}

function hitsFor(doc: Frozen<Document>, query: string): FindHit[] {
  const byId = elementsById(doc);
  return findInDocument(doc, query).flatMap((match) => {
    const el = byId.get(match.elementId);
    return el ? [{ ...match, box: partBox(doc, el, match.part) }] : [];
  });
}

export class Finder {
  readonly #host: FindHost;
  readonly commands: FindCommands;
  #query = '';
  #hits: readonly FindHit[] = [];
  #active = -1;
  #searched: Frozen<Document> | null = null;
  #state: FindHighlightState | null = null;

  constructor(host: FindHost) {
    this.#host = host;
    this.commands = {
      find: (query) => this.find(query),
      showFindHit: (index) => this.show(index),
      clearFind: () => this.clear(),
    };
  }

  /** What the highlight layer shows now, or null. */
  get highlights(): FindHighlightState | null {
    return this.#state;
  }

  find(query: string): readonly FindHit[] {
    const text = typeof query === 'string' ? query : '';
    if (text !== this.#query) this.#active = -1;
    this.#query = text;
    this.#search();
    return this.#hits;
  }

  show(index: number): FindHit | null {
    const hit = this.#hits[index];
    if (!hit) return null;
    this.#active = index;
    this.#publish();
    const size = this.#host.size();
    const { store } = this.#host;
    if (size) {
      store.setViewport(
        centerViewport(hit.box, size.width, size.height, store.document.viewport.zoom),
      );
    }
    return hit;
  }

  clear(): void {
    this.#query = '';
    this.#hits = [];
    this.#active = -1;
    this.#searched = null;
    this.#publish();
  }

  /** The document changed: search again while a search is on (not for a pan or zoom). */
  changed(): void {
    if (!this.#query) return;
    const doc = this.#host.store.document;
    const last = this.#searched;
    if (
      last &&
      last.elements === doc.elements &&
      last.sheets === doc.sheets &&
      last.layout === doc.layout
    ) {
      return;
    }
    this.#search();
  }

  #search(): void {
    const doc = this.#host.store.document;
    this.#searched = doc;
    this.#hits = this.#query ? hitsFor(doc, this.#query) : [];
    this.#active = Math.min(this.#active, this.#hits.length - 1);
    this.#publish();
  }

  #publish(): void {
    this.#state = this.#hits.length
      ? { boxes: this.#hits.map((hit) => hit.box), active: this.#active }
      : null;
    this.#host.redraw();
  }
}
