// The active table cell: the one cell of a selected table that the panel's Delete row / Delete
// column act on and the arrow keys move. View state like the selection: never saved, never an
// undo step. It belongs to the one selected table; another selection, or the table going away,
// clears it, and a row or column taken away moves it to the nearest cell left.

import type { Document, TableElement } from '../model';
import { elementsById } from '../selection/hit';
import type { Frozen } from '../store';
import type { TableMove } from './api';
import type { CellRef } from './layout';
import { movedIndex } from './move';
import { partCell } from './render';

/** A table's active cell: table `id`, row `row` (0 is the header when it is on), column `col`. */
export interface TableCell {
  readonly id: string;
  readonly row: number;
  readonly col: number;
}

const same = (a: TableCell | null, b: TableCell | null) =>
  a === b || (a !== null && b !== null && a.id === b.id && a.row === b.row && a.col === b.col);

// The table `id` in `doc`, or undefined.
function tableIn(doc: Frozen<Document>, id: string): Frozen<TableElement> | undefined {
  const el = elementsById(doc).get(id);
  return el?.type === 'table' ? el : undefined;
}

export class ActiveCell {
  #cell: TableCell | null = null;
  readonly #listeners = new Set<(cell: TableCell | null) => void>();

  get cell(): TableCell | null {
    return this.#cell;
  }

  /**
   * Makes cell `at` of table `id` active, or clears it (null). Out of range or not a table:
   * cleared. Returns whether it changed.
   */
  set(doc: Frozen<Document>, id: string | null, at?: CellRef): boolean {
    const table = id === null ? undefined : tableIn(doc, id);
    const fits =
      table !== undefined &&
      at !== undefined &&
      Number.isInteger(at.row) &&
      Number.isInteger(at.col) &&
      at.row >= 0 &&
      at.col >= 0 &&
      at.row < table.cells.length &&
      at.col < table.colWidths.length;
    return this.#put(fits ? Object.freeze({ id: table.id, row: at.row, col: at.col }) : null);
  }

  /**
   * Typing started in `part` of block `id`: a table cell typed in becomes the active cell, so it
   * stays active when typing ends (Tab moves it along).
   */
  typing(doc: Frozen<Document>, id: string, part: string | undefined): void {
    const at = partCell(part);
    if (at && tableIn(doc, id)) this.set(doc, id, at);
  }

  /**
   * Moves the active cell by `rows`, `cols`, stopping at the table's edges. Returns false when
   * there is no active cell (the key then does what it did before).
   */
  move(doc: Frozen<Document>, rows: number, cols: number): boolean {
    const cell = this.#cell;
    const table = cell && tableIn(doc, cell.id);
    if (!cell || !table) return false;
    const row = Math.min(Math.max(cell.row + rows, 0), table.cells.length - 1);
    const col = Math.min(Math.max(cell.col + cols, 0), table.colWidths.length - 1);
    this.set(doc, cell.id, { row, col });
    return true;
  }

  /** A row or column of its table moved: the active cell goes along with its row or column. */
  follow(doc: Frozen<Document>, move: TableMove): boolean {
    const cell = this.#cell;
    if (!cell || cell.id !== move.id) return false;
    const { axis, from, to } = move;
    return this.set(doc, cell.id, {
      row: axis === 'row' ? movedIndex(cell.row, from, to) : cell.row,
      col: axis === 'column' ? movedIndex(cell.col, from, to) : cell.col,
    });
  }

  /**
   * A row (`axis` 'row') or column was inserted at `at` in table `id`: the active cell stays on
   * the same cell, one further down or right when the insert came before it.
   */
  inserted(doc: Frozen<Document>, id: string, axis: 'row' | 'col', at: number): void {
    const cell = this.#cell;
    if (!cell || cell.id !== id) return;
    const row = axis === 'row' && at <= cell.row ? cell.row + 1 : cell.row;
    const col = axis === 'col' && at <= cell.col ? cell.col + 1 : cell.col;
    this.set(doc, id, { row, col });
  }

  /**
   * After the selection or the document changed: cleared unless its table is the one element
   * selected; kept in the table when a row or column went (the nearest cell left).
   */
  prune(doc: Frozen<Document>, selected: readonly string[]): boolean {
    const cell = this.#cell;
    if (!cell) return false;
    const table = selected.length === 1 && selected[0] === cell.id && tableIn(doc, cell.id);
    if (!table) return this.#put(null);
    return this.set(doc, cell.id, {
      row: Math.min(cell.row, table.cells.length - 1),
      col: Math.min(cell.col, table.colWidths.length - 1),
    });
  }

  on(listener: (cell: TableCell | null) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  clearListeners(): void {
    this.#listeners.clear();
  }

  #put(cell: TableCell | null): boolean {
    if (same(cell, this.#cell)) return false;
    this.#cell = cell;
    for (const listener of [...this.#listeners]) listener(cell);
    return true;
  }
}

/** The active table cell on the editor. */
export interface ActiveCellCommands {
  /**
   * The selected table's active cell (a click on a cell, or the arrow keys, make one), or null.
   * The panel's Delete row and Delete column act on it.
   */
  getActiveTableCell(): TableCell | null;
  /**
   * Selects table `id` and makes cell `row`, `col` active; null clears the active cell. Returns
   * false when there is no such table or cell.
   */
  setActiveTableCell(id: string | null, row?: number, col?: number): boolean;
}

/** `getActiveTableCell` and `setActiveTableCell` for `cell`, selecting tables with `select`. */
export function createActiveCellCommands(
  cell: ActiveCell,
  doc: () => Frozen<Document>,
  select: (id: string) => void,
): ActiveCellCommands {
  return {
    getActiveTableCell: () => cell.cell,
    setActiveTableCell(id, row = 0, col = 0) {
      if (id === null) {
        cell.set(doc(), null);
        return true;
      }
      if (typeof id !== 'string' || !tableIn(doc(), id)) return false;
      select(id);
      cell.set(doc(), id, { row, col });
      const now = cell.cell;
      return now !== null && now.id === id && now.row === row && now.col === col;
    },
  };
}
