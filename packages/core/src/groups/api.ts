// The editor's group commands. Each is one store change, so one undo step.

import { withGroups } from '../selection/commands';
import type { Selection } from '../selection/selection';
import type { DocumentStore } from '../store';
import { groupElements, ungroupElements } from './commands';

/** Group commands on the editor. */
export interface GroupCommands {
  /**
   * Groups elements (default: the selection) with the rest of any group they are in: from then
   * on they are selected and moved together. Selects the group. Returns its id, or null when
   * there are fewer than two elements or they already are one group.
   */
  groupElements(ids?: Iterable<string>): string | null;
  /** Ungroups elements (default: the selection) and their groups. Returns the ids freed. */
  ungroupElements(ids?: Iterable<string>): string[];
}

export interface GroupHost {
  readonly store: DocumentStore;
  readonly selection: Selection;
}

/** The group commands for an editor. `origin` is `user` for keyboard shortcuts. */
export function createGroupCommands(
  host: GroupHost,
): GroupCommands & { run(action: 'group' | 'ungroup', origin: 'user' | 'api'): void } {
  const { store, selection } = host;
  const group = (ids: string[], origin: 'user' | 'api') => {
    let id: string | null = null;
    store.change(
      (draft) => {
        id = groupElements(draft, ids);
      },
      { origin },
    );
    if (id !== null) selection.set(withGroups(store.document.elements, ids), store.document);
    return id;
  };
  const ungroup = (ids: string[], origin: 'user' | 'api') => {
    let freed: string[] = [];
    store.change(
      (draft) => {
        freed = ungroupElements(draft, ids);
      },
      { origin },
    );
    return freed;
  };
  return {
    groupElements: (ids) => group([...(ids ?? selection.ids)], 'api'),
    ungroupElements: (ids) => ungroup([...(ids ?? selection.ids)], 'api'),
    run(action, origin) {
      if (action === 'group') group([...selection.ids], origin);
      else ungroup([...selection.ids], origin);
    },
  };
}
