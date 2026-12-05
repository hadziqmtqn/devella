// The lasso tool (S): draw a loop around ink or blocks to select them (hit.ts). A press on the
// selection's frame handles scales or turns it, and a press inside the selection moves it, as with
// the select tool, which runs those drags. The tool stays picked after a loop, as the prototype.
// Selecting is view state, not an undo step.

import type { Gesture, PointerInfo, Tool } from '../input/controller';
import type { Point } from '../model/geometry';
import type { SpatialIndex } from '../render/spatial';
import type { ToolOverlay } from '../selection/overlay';
import type { Selection } from '../selection/selection';
import type { DocumentStore } from '../store';
import { lassoSelect } from './hit';

/** Screen px the pointer must travel before the loop gets another point. */
const STEP_PX = 3;

/** What the lasso needs from the editor. */
export interface LassoHost {
  readonly store: DocumentStore;
  readonly selection: Selection;
  /** The spatial index, in step with the current document. */
  index(): SpatialIndex;
  show(state: ToolOverlay): void;
  /** A drag on the selection (moving, scaling, turning it), or null to draw a loop. */
  grab(pointer: PointerInfo): Gesture | null;
  /** The cursor over a spot `grab` takes, or null. */
  grabCursor(pointer: PointerInfo): string | null;
}

export class LassoTool implements Tool {
  readonly id = 'lasso';
  readonly #host: LassoHost;
  #cursor = 'crosshair';

  constructor(host: LassoHost) {
    this.#host = host;
  }

  get cursor(): string {
    return this.#cursor;
  }

  deactivate(): void {
    this.#cursor = 'crosshair';
    this.#host.show({});
  }

  hover(pointer: PointerInfo): void {
    this.#cursor = this.#host.grabCursor(pointer) ?? 'crosshair';
  }

  down(pointer: PointerInfo): Gesture | null {
    const host = this.#host;
    const grabbed = host.grab(pointer);
    if (grabbed) return grabbed;
    const { store, selection } = host;
    const before = selection.ids;
    // Shift keeps what was selected and adds to it.
    const base = pointer.shift ? before : [];
    if (!pointer.shift) selection.set([], store.document);
    const points: Point[] = [pointer.world];
    let last = pointer.screen;

    return {
      cursor: 'crosshair',
      move: (p) => {
        if (Math.hypot(p.screen.x - last.x, p.screen.y - last.y) <= STEP_PX) return;
        last = p.screen;
        points.push(p.world);
        host.show({ mode: 'lasso', lasso: points });
      },
      end: () => {
        const doc = store.document;
        selection.set([...base, ...lassoSelect(doc, host.index(), points)], doc);
        host.show({});
      },
      cancel: () => {
        selection.set(before, store.document);
        host.show({});
      },
    };
  }
}
