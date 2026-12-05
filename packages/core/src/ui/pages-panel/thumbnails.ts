// The Pages panel's thumbnails: each page drawn small with the export renderer at low detail. They
// are cheap: nothing is drawn while the panel is closed, a page is drawn only once its slot is
// near the panel's visible part, at most one page per frame, and a drawing is kept until the page
// or a block on it changes.

import type { Document, Element, Sheet } from '../../model';
import { toDom } from '../../render/svg';
import { renderSheetThumbnail, sheetElements } from '../../render/thumbnail';
import type { Frozen } from '../../store';

interface Drawn {
  sheet: Frozen<Sheet>;
  elements: readonly Frozen<Element>[];
  node: SVGElement;
}

const same = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((value, i) => value === b[i]);

export class Thumbnails {
  readonly #doc: globalThis.Document;
  readonly #idPrefix: string;
  readonly #drawn = new Map<string, Drawn>();
  /** Slots waiting for a drawing, by page id. */
  readonly #wanted = new Map<string, HTMLElement>();
  readonly #visible = new Set<HTMLElement>();
  readonly #observer: IntersectionObserver | null;
  #document: Frozen<Document> | null = null;
  #frame = 0;

  constructor(scroller: HTMLElement, idPrefix: string) {
    this.#doc = scroller.ownerDocument;
    this.#idPrefix = idPrefix;
    const Observer = this.#doc.defaultView?.IntersectionObserver;
    this.#observer = Observer
      ? new Observer(
          (entries) => {
            for (const entry of entries) {
              const slot = entry.target as HTMLElement;
              if (entry.isIntersecting) this.#visible.add(slot);
              else this.#visible.delete(slot);
            }
            this.#schedule();
          },
          { root: scroller, rootMargin: '120px 0px' },
        )
      : null;
  }

  /**
   * Puts page `sheetId`'s drawing in `slot`: the kept one at once when the page has not changed,
   * else a new one soon.
   */
  fill(slot: HTMLElement, doc: Frozen<Document>, sheetId: string): void {
    this.#document = doc;
    const kept = this.#drawn.get(sheetId);
    const sheet = doc.sheets.find((s) => s.id === sheetId);
    if (kept && sheet && kept.sheet === sheet && same(kept.elements, sheetElements(doc, sheetId))) {
      if (kept.node.parentNode !== slot) slot.replaceChildren(kept.node);
      return;
    }
    // The old drawing stays until the new one is ready.
    if (kept && kept.node.parentNode !== slot) slot.replaceChildren(kept.node);
    this.#wanted.set(sheetId, slot);
    this.#observer?.observe(slot);
    this.#schedule();
  }

  /** Forgets pages that are gone and stops all work (the panel closed). */
  stop(keep: Iterable<string> = []): void {
    const ids = new Set(keep);
    for (const id of this.#drawn.keys()) if (!ids.has(id)) this.#drawn.delete(id);
    this.#wanted.clear();
    this.#visible.clear();
    this.#observer?.disconnect();
    if (this.#frame) this.#doc.defaultView?.cancelAnimationFrame(this.#frame);
    this.#frame = 0;
  }

  #schedule(): void {
    const win = this.#doc.defaultView;
    if (this.#frame || !win?.requestAnimationFrame) return;
    // Nothing to do until a waiting slot scrolls near the visible part.
    const ready = [...this.#wanted.values()].some(
      (slot) => !this.#observer || this.#visible.has(slot),
    );
    if (!ready) return;
    this.#frame = win.requestAnimationFrame(() => {
      this.#frame = 0;
      this.#drawNext();
      this.#schedule();
    });
  }

  // Draws one waiting page whose slot is near the visible part (any, without IntersectionObserver).
  #drawNext(): void {
    const doc = this.#document;
    if (!doc) return;
    for (const [id, slot] of this.#wanted) {
      if (this.#observer && !this.#visible.has(slot)) continue;
      this.#wanted.delete(id);
      this.#observer?.unobserve(slot);
      const sheet = doc.sheets.find((s) => s.id === id);
      const tree = sheet && renderSheetThumbnail(doc, id, { idPrefix: `${this.#idPrefix}-${id}` });
      if (!sheet || !tree) return;
      const node = toDom(tree, this.#doc);
      this.#drawn.set(id, { sheet, elements: sheetElements(doc, id), node });
      if (slot.isConnected) slot.replaceChildren(node);
      return;
    }
  }
}
