// The table commands of a mounted editor, wired to its typing, its selection and the active cell.

import type { Selection } from '../selection/selection';
import type { DocumentStore } from '../store';
import { type ActiveCell, type ActiveCellCommands, createActiveCellCommands } from './active-cell';
import { createTableCommands, type TableCommands } from './api';

/** The parts of a mounted editor that its table commands need. */
export interface EditorTableParts {
  readonly store: DocumentStore;
  readonly selection: Selection;
  readonly activeCell: ActiveCell;
  /** `editing`: the id of the block being typed in, or null. `commit` ends that. */
  readonly editing: { readonly editing: string | null; commit(): void };
}

/**
 * Typing in a table ends before its rows or columns change; the active cell follows an insert or a
 * move. Making a cell active selects its table.
 */
export function createEditorTables(parts: EditorTableParts): TableCommands & ActiveCellCommands {
  const { store, selection, activeCell, editing } = parts;
  return {
    ...createTableCommands(
      store,
      (id) => {
        if (editing.editing === id) editing.commit();
      },
      {
        inserted: (id, axis, at) => activeCell.inserted(store.document, id, axis, at),
        moved: (move) => activeCell.follow(store.document, move),
      },
    ),
    ...createActiveCellCommands(
      activeCell,
      () => store.document,
      (id) => {
        if (selection.ids.length === 1 && selection.ids[0] === id) return;
        editing.commit();
        selection.set([id], store.document);
      },
    ),
  };
}
