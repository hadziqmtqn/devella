import RBush from 'rbush';
import type { Element, Sheet } from '../model';
import { type Box, rotatedBounds } from '../model/geometry';
import type { Frozen } from '../store';
import { rotates, roughBox } from './scene';

// Strokes, arrow heads and wobble reach a little past an element's box.
const PAD = 8;

interface Entry {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  element: Frozen<Element>;
  sheet: Frozen<Sheet> | undefined;
}

/** Where `element` sits in world coordinates: elements on a sheet are placed relative to it. */
export function worldBounds(element: Frozen<Element>, sheet: Frozen<Sheet> | undefined): Box {
  const box = rotates(element)
    ? rotatedBounds(roughBox(element), element.rotation)
    : roughBox(element);
  return { ...box, x: box.x + (sheet?.x ?? 0), y: box.y + (sheet?.y ?? 0) };
}

function entry(element: Frozen<Element>, sheet: Frozen<Sheet> | undefined): Entry {
  const box = worldBounds(element, sheet);
  return {
    minX: box.x - PAD,
    minY: box.y - PAD,
    maxX: box.x + box.width + PAD,
    maxY: box.y + box.height + PAD,
    element,
    sheet,
  };
}

/**
 * An R-tree of element bounds in world coordinates, for viewport culling (and later hit tests).
 * `sync` re-indexes only elements that changed, by identity: the store never edits in place.
 */
export class SpatialIndex {
  readonly #tree = new RBush<Entry>();
  readonly #entries = new Map<string, Entry>();

  get size(): number {
    return this.#entries.size;
  }

  sync(elements: readonly Frozen<Element>[], sheets: ReadonlyMap<string, Frozen<Sheet>>): void {
    const changed: Frozen<Element>[] = [];
    const ids = new Set<string>();
    for (const element of elements) {
      ids.add(element.id);
      const old = this.#entries.get(element.id);
      const sheet = element.parentId === null ? undefined : sheets.get(element.parentId);
      if (!old || old.element !== element || old.sheet !== sheet) changed.push(element);
    }
    const removed = [...this.#entries.keys()].filter((id) => !ids.has(id));
    if (changed.length === 0 && removed.length === 0) return;

    // A new document, or most of it changed: building the tree again is faster than patching it.
    if (changed.length + removed.length > this.#entries.size / 2) {
      this.#tree.clear();
      this.#entries.clear();
      const all = elements.map((element) =>
        entry(element, element.parentId === null ? undefined : sheets.get(element.parentId)),
      );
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
      const sheet = element.parentId === null ? undefined : sheets.get(element.parentId);
      const item = entry(element, sheet);
      this.#entries.set(element.id, item);
      this.#tree.insert(item);
    }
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
