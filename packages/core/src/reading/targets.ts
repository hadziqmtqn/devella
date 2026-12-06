// What a single click does in reading mode: a link follows, a checkbox ticks, and later a
// recall-cover tape peeks (#35). Each kind is a `ReadingTarget` added to one list; a press asks
// the blocks under it, topmost first, and the first that answers takes the click. Only blocks on
// the page being read count: the rest of the scene is hidden.

import type { Element } from '../model';
import type { Point } from '../model/geometry';
import type { SpatialIndex } from '../render/spatial';
import { elementsAt } from '../selection/hit';
import type { DocumentStore, Frozen } from '../store';
import type { BlockAction } from '../todo';

/** What a click on block `el` at world point `at` does in reading mode, or null for nothing. */
export type ReadingTarget = (el: Frozen<Element>, at: Point) => BlockAction | null;

/** Screen px around a target that still hits it. */
const HIT_PX = 4;

export class ReadingTargets {
  readonly #targets: ReadingTarget[] = [];

  /**
   * Adds a kind of target. Kinds added `first` are asked before the others (a cover over text
   * peeks before the words under it are asked). Returns a function that removes it.
   */
  add(target: ReadingTarget, first = false): () => void {
    if (first) this.#targets.unshift(target);
    else this.#targets.push(target);
    return () => {
      const i = this.#targets.indexOf(target);
      if (i >= 0) this.#targets.splice(i, 1);
    };
  }

  /** What a click at world point `at` on page `sheetId` does, or null. */
  at(store: DocumentStore, index: SpatialIndex, sheetId: string, at: Point): BlockAction | null {
    const doc = store.document;
    const blocks = elementsAt(doc, index, at, HIT_PX / doc.viewport.zoom);
    for (const el of blocks) {
      if (el.parentId !== sheetId) continue;
      for (const target of this.#targets) {
        const action = target(el, at);
        if (action) return action;
      }
    }
    return null;
  }
}
