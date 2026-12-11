// The editor's drawing commands: the settings the pen, highlighter and washi tape draw with next
// (washi tape's kept before its tool is built, so the tool strip can set it), and restyling the
// strokes and tape already drawn. A restyle is one store change, so one undo step.

import type { DocumentStore, GestureOptions } from '../store';
import { gestureChange } from '../store/gesture';
import type { DrawingChange, DrawingDefaults, DrawingSettings, DrawingTool } from './settings';
import { styleDrawings } from './style';

/** Drawing commands on the editor. */
export interface DrawingCommands {
  /** What `tool` (`pen`, `highlighter` or `washi`) draws with next. */
  getDrawingDefaults(tool: DrawingTool): Readonly<DrawingSettings>;
  /**
   * Changes what `tool` draws with next: colour, thickness (`size`), and for washi tape its
   * pattern and recall cover. Kept for the next time; not part of the document or of undo.
   * Returns the settings now.
   */
  setDrawingDefaults(tool: DrawingTool, change: DrawingChange): Readonly<DrawingSettings>;
  /**
   * Restyles the pen strokes, highlighter strokes and washi tape among `ids` (default: the
   * selection), as one undo step (calls with the same `options.gesture` make one step together, as
   * a slider drag does). Returns the ids that changed.
   */
  setDrawingStyle(
    change: DrawingChange,
    ids?: Iterable<string>,
    options?: GestureOptions,
  ): string[];
}

export interface DrawingHost {
  readonly store: DocumentStore;
  readonly defaults: DrawingDefaults;
  /** The selected ids. */
  selection(): readonly string[];
}

export function createDrawingCommands(host: DrawingHost): DrawingCommands {
  return {
    getDrawingDefaults: (tool) => host.defaults.get(tool),
    setDrawingDefaults: (tool, change) => host.defaults.set(tool, change),
    setDrawingStyle(change, ids, options) {
      const targets = [...(ids ?? host.selection())];
      let changed: string[] = [];
      host.store.change((draft) => {
        changed = styleDrawings(draft, targets, change ?? {});
      }, gestureChange(options));
      return changed;
    },
  };
}
