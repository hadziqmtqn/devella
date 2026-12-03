// Pressing a + button with the select tool: a click adds a connected block on that side; a drag
// joins the block it ends on (outlined meanwhile), or drops a new block where it ends. While it is
// dragged, a dashed preview shows the connector. Alt drops it free of blocks; Esc cancels.

import type { Gesture, PointerInfo } from '../input/controller';
import { BIND_PX, bindTargetAt } from '../lines/bind';
import type { Point } from '../model/geometry';
import type { SpatialIndex } from '../render/spatial';
import type { ToolOverlay } from '../selection/overlay';
import type { DocumentStore } from '../store';
import { plusUnder } from './handles';
import type { ConnectSide } from './placement';

/** Screen px a press on a + must travel before it counts as a drag (the prototype's). */
const DRAG_PX = 6;

export interface ConnectGestureHost {
  readonly store: DocumentStore;
  /** The selected ids. */
  selection(): readonly string[];
  /** The spatial index, in step with the current document. */
  index(): SpatialIndex;
  show(state: ToolOverlay): void;
  /** Adds a block on `side` of block `id` (centred on world point `at` if given), typing in it. */
  add(id: string, side: ConnectSide, at?: Point): void;
  /** Joins block `id` to block `to`, and selects `to`. */
  join(id: string, to: string): void;
}

/** The press on a + button of the selected block, or null when the press is not on one. */
export function connectPress(host: ConnectGestureHost, start: PointerInfo): Gesture | null {
  const hit = plusUnder(host.store.document, host.selection(), start.world);
  if (!hit) return null;
  const { element, side } = hit;
  let moved = false;
  let to: string | null = null;
  let at = start.world;

  return {
    cursor: 'copy',
    move: (p) => {
      const travel = Math.hypot(p.screen.x - start.screen.x, p.screen.y - start.screen.y);
      if (!moved && travel < DRAG_PX) return;
      moved = true;
      at = p.world;
      const doc = host.store.document;
      const margin = BIND_PX / doc.viewport.zoom;
      const skip = new Set([element.id]);
      to = p.alt ? null : (bindTargetAt(doc, host.index(), at, margin, skip)?.id ?? null);
      host.show(
        to
          ? { mode: 'connect', connect: { from: element.id, to, at }, bind: { id: to } }
          : { mode: 'connect', connect: { from: element.id, at } },
      );
    },
    // After the press, not on it: typing then keeps the focus the press moved to the canvas.
    end: () => {
      host.show({});
      if (!moved) host.add(element.id, side);
      else if (to) host.join(element.id, to);
      else host.add(element.id, side, at);
    },
    cancel: () => host.show({}),
  };
}

/** The cursor over a + button of the selected block, or null. */
export function connectCursor(host: ConnectGestureHost, pointer: PointerInfo): string | null {
  return plusUnder(host.store.document, host.selection(), pointer.world) ? 'copy' : null;
}
