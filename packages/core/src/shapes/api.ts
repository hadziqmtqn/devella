// The editor's shape command: restyling rectangles, ellipses and diamonds, or changing their
// kind. One store change, so one undo step, with origin `api`. The style is also kept for new
// shapes.

import type { DocumentStore, GestureOptions } from '../store';
import { gestureChange } from '../store/gesture';
import { type ShapeChanges, type ShapeStyle, updateShapes } from './commands';

/** Shape commands on the editor. */
export interface ShapeCommands {
  /**
   * Changes the rectangles, ellipses and diamonds among `ids` (default: the selection), as one
   * undo step: their style, or their kind (`shape`), which keeps the label. The style is also
   * kept for new shapes, as the spec's "new shapes use the last fill style". Calls in a row with
   * the same `options.gesture` (a label size slider being dragged) are one undo step together.
   * Returns the ids that changed.
   */
  updateShapes(changes: ShapeChanges, ids?: Iterable<string>, options?: GestureOptions): string[];
}

export interface ShapeHost {
  readonly store: DocumentStore;
  /** The selected ids. */
  selection(): readonly string[];
  /** Keeps `style` for new shapes (merged into the shape tools' defaults). */
  keepStyle(style: ShapeStyle): void;
}

/** The shape commands for an editor's store. */
export function createShapeCommands(host: ShapeHost): ShapeCommands {
  return {
    updateShapes(changes, ids, options) {
      const { shape: _kind, ...style } = changes ?? {};
      host.keepStyle(style);
      let changed: string[] = [];
      host.store.change((draft) => {
        changed = updateShapes(draft, [...(ids ?? host.selection())], changes ?? {});
      }, gestureChange(options));
      return changed;
    },
  };
}
