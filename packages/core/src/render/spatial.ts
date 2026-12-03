import RBush from 'rbush';
import type { Element } from '../model';
import { type Box, worldBox } from '../model/geometry';
import type { SheetOrigin } from '../pages';
import type { Frozen } from '../store';

// Strokes, arrow heads and wobble reach a little past an element's box.
const PAD = 8;

interface Entry {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  element: Frozen<Element>;
  /** Where the element's sheet is drawn (see `sheetOrigins`); 0, 0 on the canvas. */
  ox: number;
  oy: number;
}

function entry(element: Frozen<Element>, origin: SheetOrigin | undefined): Entry {
  // Elements on a sheet are placed relative to where the sheet is drawn (see `sheetOrigins`:
  // in notebook layout that is not its x, y).
  const box = worldBox(element, origin);
  return {
    minX: box.x - PAD,
    minY: box.y - PAD,
    maxX: box.x + box.width + PAD,
    maxY: box.y + box.height + PAD,
    element,
    ox: origin?.x ?? 0,
    oy: origin?.y ?? 0,
  };
}

/**
 * An R-tree of element bounds in world coordinates, for viewport culling, hit tests and snapping.
 * `sync` re-indexes only elements that changed (by identity: the store never edits in place) or
 * whose sheet is now drawn somewhere else.
 */
export class SpatialIndex {
  readonly #tree = new RBush<Entry>();
  readonly #entries = new Map<string, Entry>();
  // What the last `sync` saw: the same lists again need no work.
  #synced: { elements: unknown; origins: unknown } | null = null;

  get size(): number {
    return this.#entries.size;
  }

  /** `origins`: where each sheet is drawn, by sheet id (`sheetOrigins(doc)`). */
  sync(elements: readonly Frozen<Element>[], origins: ReadonlyMap<string, SheetOrigin>): void {
    if (this.#synced?.elements === elements && this.#synced.origins === origins) return;
    this.#synced = { elements, origins };
    const at = (element: Frozen<Element>) =>
      element.parentId === null ? undefined : origins.get(element.parentId);
    const changed: Frozen<Element>[] = [];
    const ids = new Set<string>();
    for (const element of elements) {
      ids.add(element.id);
      const old = this.#entries.get(element.id);
      const origin = at(element);
      if (
        !old ||
        old.element !== element ||
        old.ox !== (origin?.x ?? 0) ||
        old.oy !== (origin?.y ?? 0)
      ) {
        changed.push(element);
      }
    }
    const removed = [...this.#entries.keys()].filter((id) => !ids.has(id));
    if (changed.length === 0 && removed.length === 0) return;

    // A new document, or most of it changed: building the tree again is faster than patching it.
    if (changed.length + removed.length > this.#entries.size / 2) {
      this.#tree.clear();
      this.#entries.clear();
      const all = elements.map((element) => entry(element, at(element)));
      for (const item of all) this.#entries.set(item.element.id, item);
      this.#tree.load(all);
      return;
    }

    for (const id of removed) {
      const old = this.#entries.get(id);
      if (old) this.#tree.remove(old);
      this.#entries.delete(id);
    }
    for (const element of changed) {
      const old = this.#entries.get(element.id);
      if (old) this.#tree.remove(old);
      const item = entry(element, at(element));
      this.#entries.set(element.id, item);
      this.#tree.insert(item);
    }
  }

  /** Forgets every entry; the next `sync` indexes all elements again (their sizes changed). */
  reset(): void {
    this.#tree.clear();
    this.#entries.clear();
    this.#synced = null;
  }

  /** Ids of elements whose bounds touch `box` (world coordinates). */
  search(box: Box): Set<string> {
    const found = this.#tree.search({
      minX: box.x,
      minY: box.y,
      maxX: box.x + box.width,
      maxY: box.y + box.height,
    });
    return new Set(found.map((item) => item.element.id));
  }
}
