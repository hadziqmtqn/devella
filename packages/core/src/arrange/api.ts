// The editor's align and distribute commands. Each is one store change, so one undo step.

import type { Selection } from '../selection/selection';
import type { DocumentStore, Draft } from '../store';
import {
  type AlignEdge,
  alignElements,
  type DistributeAxis,
  distributeElements,
  isAlignEdge,
  isDistributeAxis,
} from './align';

/** Align and distribute commands on the editor. */
export interface AlignCommands {
  /**
   * Lines up elements (default: the selection) on the left, centre or right, or the top, middle
   * or bottom, of the box around them all. A group moves as one; locked elements stay, and a line
   * attached to a block follows it. A single block or group on a page lines up with that edge of
   * the page instead; loose on the canvas it stays. Returns whether anything moved.
   */
  alignElements(edge: AlignEdge, ids?: Iterable<string>): boolean;
  /**
   * Spaces elements (default: the selection) evenly, `horizontal`ly or `vertical`ly: the
   * outermost two stay and the gaps between neighbours become equal. Needs three blocks or groups.
   * Returns whether anything moved.
   */
  distributeElements(axis: DistributeAxis, ids?: Iterable<string>): boolean;
}

export interface AlignHost {
  readonly store: DocumentStore;
  readonly selection: Selection;
}

export function createAlignCommands(host: AlignHost): AlignCommands {
  const { store, selection } = host;
  const run = (command: (ids: string[]) => (draft: Draft) => boolean, ids?: Iterable<string>) => {
    const chosen = [...(ids ?? selection.ids)];
    let moved = false;
    store.change(
      (draft) => {
        moved = command(chosen)(draft);
      },
      { origin: 'api' },
    );
    return moved;
  };
  return {
    alignElements: (edge, ids) =>
      isAlignEdge(edge) && run((chosen) => (draft) => alignElements(draft, chosen, edge), ids),
    distributeElements: (axis, ids) =>
      isDistributeAxis(axis) &&
      run((chosen) => (draft) => distributeElements(draft, chosen, axis), ids),
  };
}
