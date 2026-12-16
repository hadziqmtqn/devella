// The editor's table commands: rows, columns, column widths, the header row and cell text. Each
// is one store change, so one undo step, and runs with origin `api`. The context menu (#19), the
// bubble (#24), the panel and the keyboard call these.

import type { DocumentStore, Draft } from '../store';
import {
  deleteColumn,
  deleteRow,
  equalizeColumns,
  type HeaderChange,
  insertColumn,
  insertRow,
  setCell,
  setColumnWidth,
  setHeader,
} from './commands';
import { moveColumn, moveRow } from './move';
import { styleTables, type TableStyleChange } from './style';

/** A row or column of table `id` that moved from index `from` to `to`. */
export interface TableMove {
  readonly id: string;
  readonly axis: 'row' | 'column';
  readonly from: number;
  readonly to: number;
}

/** Table commands on the editor. Each returns whether the table changed. */
export interface TableCommands {
  /**
   * Inserts an empty row at `at` (default: at the end). Lines attached to rows from `at` on stay
   * on their rows, which move down.
   */
  insertTableRow(id: string, at?: number): boolean;
  /**
   * Removes row `row`. Lines attached to it stay attached to the table; lines on rows below stay
   * on theirs. The last row can't be removed.
   */
  deleteTableRow(id: string, row: number): boolean;
  /** Inserts an empty column at `at` (default: at the end), `width` px wide (default 140). */
  insertTableColumn(id: string, at?: number, width?: number): boolean;
  /** Removes column `col`. The last column can't be removed. */
  deleteTableColumn(id: string, col: number): boolean;
  /**
   * Moves row `from` to index `to` with its cells; the rows between close up. Lines attached to
   * rows stay on theirs, and the active cell moves with its row. While the table has a header,
   * row 0 can't move and nothing moves above it.
   */
  moveTableRow(id: string, from: number, to: number): boolean;
  /**
   * Moves column `from` to index `to` with its cells and width; the columns between close up.
   * The active cell moves with its column.
   */
  moveTableColumn(id: string, from: number, to: number): boolean;
  /** Sets column `col`'s width in px, at least 40. */
  setTableColumnWidth(id: string, col: number, width: number): boolean;
  /** Gives every column the same width, keeping the table's width. */
  equalizeTableColumns(id: string): boolean;
  /**
   * Turns the header row on or off and sets its colour, for example `{ header: true, fill:
   * '#dcecfb' }`. A line attached to row 0 lets go of it when row 0 becomes the header.
   */
  setTableHeader(id: string, change: HeaderChange): boolean;
  /** Sets the plain text of the cell at `row`, `col` (row 0 is the header row when it is on). */
  setTableCell(id: string, row: number, col: number, text: string): boolean;
  /**
   * Restyles tables `ids`: `color` for the grid and the text together, `strokeStyle` for neat or
   * hand-drawn lines. One undo step. Returns the ids that changed.
   */
  setTableStyle(change: TableStyleChange, ids: Iterable<string>): string[];
}

/** What the editor hears after a row or column is inserted or moved. */
export interface TableChangesHeard {
  inserted?: (id: string, axis: 'row' | 'col', at: number) => void;
  moved?: (move: TableMove) => void;
}

/**
 * The table commands for an editor's store. `settle(id)` runs first: the editor ends typing in
 * that table, so its rows and columns don't move under the textarea. `heard.inserted` hears of
 * each row or column inserted and `heard.moved` of each one moved (the active cell follows both).
 */
export function createTableCommands(
  store: DocumentStore,
  settle: (id: string) => void,
  heard: TableChangesHeard = {},
): TableCommands {
  const run = (id: string, command: (draft: Draft) => boolean): boolean => {
    settle(id);
    let ok = false;
    const changed = store.change(
      (draft) => {
        ok = command(draft);
      },
      { origin: 'api' },
    );
    return ok && changed;
  };
  return {
    insertTableRow(id, at) {
      const ok = run(id, (draft) => insertRow(draft, id, at));
      if (ok && at !== undefined) heard.inserted?.(id, 'row', at);
      return ok;
    },
    deleteTableRow: (id, row) => run(id, (draft) => deleteRow(draft, id, row)),
    insertTableColumn(id, at, width) {
      const ok = run(id, (draft) => insertColumn(draft, id, at, width));
      if (ok && at !== undefined) heard.inserted?.(id, 'col', at);
      return ok;
    },
    deleteTableColumn: (id, col) => run(id, (draft) => deleteColumn(draft, id, col)),
    moveTableRow(id, from, to) {
      const ok = run(id, (draft) => moveRow(draft, id, from, to));
      if (ok) heard.moved?.({ id, axis: 'row', from, to });
      return ok;
    },
    moveTableColumn(id, from, to) {
      const ok = run(id, (draft) => moveColumn(draft, id, from, to));
      if (ok) heard.moved?.({ id, axis: 'column', from, to });
      return ok;
    },
    setTableColumnWidth: (id, col, width) =>
      run(id, (draft) => setColumnWidth(draft, id, col, width)),
    equalizeTableColumns: (id) => run(id, (draft) => equalizeColumns(draft, id)),
    setTableHeader: (id, change) => run(id, (draft) => setHeader(draft, id, change ?? {})),
    setTableCell: (id, row, col, text) =>
      run(id, (draft) => setCell(draft, id, { row, col }, text)),
    setTableStyle(change, ids) {
      const targets = [...(ids ?? [])];
      for (const id of targets) settle(id);
      let changed: string[] = [];
      store.change(
        (draft) => {
          changed = styleTables(draft, targets, change ?? {});
        },
        { origin: 'api' },
      );
      return changed;
    },
  };
}
