// The editor's line command: restyling lines and arrows, changing their route, or
// setting the heads at their ends. One store change, so one undo step, with origin `api`. The style is
// also kept for new lines and arrows. A label is added with `editText` (the bubble's label button
// calls it).

import type { DocumentStore, GestureOptions } from '../store';
import { gestureChange } from '../store/gesture';
import { type LineChanges, type LineStyle, updateLines } from './commands';

/** Line commands on the editor. */
export interface LineCommands {
  /**
   * Changes the lines and arrows among `ids` (default: the selection), as one undo step: their
   * style, their `route` (a new curve bends by a fifth of its length), their `shape` (`line` or
   * `arrow`), or the heads at their ends (`startHead`, `endHead`). The style is also kept for new lines and arrows. Calls in a row with the same
   * `options.gesture` (a label size slider being dragged) are one undo step together. Returns the
   * ids that changed.
   */
  updateLines(changes: LineChanges, ids?: Iterable<string>, options?: GestureOptions): string[];
}

export interface LineHost {
  readonly store: DocumentStore;
  /** The selected ids. */
  selection(): readonly string[];
  /** Keeps `style` for new lines and arrows (merged into the line tools' defaults). */
  keepStyle(style: LineStyle): void;
}

/** The line commands for an editor's store. */
export function createLineCommands(host: LineHost): LineCommands {
  return {
    updateLines(changes, ids, options) {
      const { shape: _kind, startHead: _start, endHead: _end, ...style } = changes ?? {};
      host.keepStyle(style);
      let changed: string[] = [];
      host.store.change((draft) => {
        changed = updateLines(draft, [...(ids ?? host.selection())], changes ?? {});
      }, gestureChange(options));
      return changed;
    },
  };
}
