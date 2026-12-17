// Where a table's columns, rows and cells are, from its column widths and its wrapped cell text,
// as the prototype's `tableLayout`. Runs without a DOM: text is broken by core (text/layout.ts).
// Everything here is in the table's own frame before rotation, in its parent's coordinates
// unless a name says "offset" (from the table's top-left corner).

import type { Box } from '../model/geometry';
import type { TableElement } from '../model/types';
import type { Frozen } from '../store/freeze';
import { layoutText, type TextLayout, textLayoutGeneration } from '../text/layout';

/** Space between a cell's side and its text, px. */
export const CELL_PAD_X = 12;
/** Space between a cell's top or bottom and its text, px. */
export const CELL_PAD_Y = 8;
/** Narrowest a column gets from a drag or a resize, px. */
export const MIN_COLUMN_WIDTH = 40;

/** A cell, by its row (an index into `cells`, header included) and column. */
export interface CellRef {
  row: number;
  col: number;
}

export interface TableLayout {
  /** Left edge of each column and, last, the right edge of the table; offsets. */
  colX: readonly number[];
  /** Top of each row and, last, the bottom of the table; offsets. */
  rowY: readonly number[];
  /** Height of each row: its tallest cell, at least one line. */
  rowH: readonly number[];
  width: number;
  height: number;
  /** Each cell's text laid out at its column's inner width. */
  cells: readonly (readonly TextLayout[])[];
}

type Table = Frozen<TableElement>;

/** Inner width of column `col`: what its text wraps at. */
export function cellTextWidth(el: Table, col: number): number {
  return Math.max(10, (el.colWidths[col] ?? 0) - 2 * CELL_PAD_X);
}

// The same frozen table always lays out the same way, until fonts load and the text generation
// moves on. (`layoutText` keeps its own cache by text, width and style for edited copies.)
const byElement = new WeakMap<object, { generation: number; layout: TableLayout }>();

/** The table's grid: column edges, row heights from the wrapped text, and each cell's lines. */
export function tableLayout(el: Table): TableLayout {
  const generation = textLayoutGeneration();
  const cached = byElement.get(el);
  if (cached?.generation === generation) return cached.layout;

  const colX = [0];
  for (const w of el.colWidths) colX.push((colX[colX.length - 1] as number) + w);
  const line = el.style.fontSize * el.style.lineHeight;
  const cells = el.cells.map((row) =>
    el.colWidths.map((_, c) => layoutText(row[c] ?? '', el.style, cellTextWidth(el, c))),
  );
  const rowH = cells.map(
    (row) => Math.max(line, ...row.map((cell) => cell.height)) + 2 * CELL_PAD_Y,
  );
  const rowY = [0];
  for (const h of rowH) rowY.push((rowY[rowY.length - 1] as number) + h);
  const layout: TableLayout = {
    colX,
    rowY,
    rowH,
    width: colX[colX.length - 1] as number,
    height: rowY[rowY.length - 1] as number,
    cells,
  };
  // Only frozen tables: a draft copy can still change after it is measured.
  if (Object.isFrozen(el)) byElement.set(el, { generation, layout });
  return layout;
}

/** The table's box before rotation: its columns' widths by its rows' heights. */
export function tableBox(el: Table): Box {
  const layout = tableLayout(el);
  return { x: el.x, y: el.y, width: layout.width, height: layout.height };
}

/** The box of cell `at`, before rotation, or null when the table has no such cell. */
export function cellBox(el: Table, at: CellRef): Box | null {
  const layout = tableLayout(el);
  const x = layout.colX[at.col];
  const y = layout.rowY[at.row];
  const width = el.colWidths[at.col];
  const height = layout.rowH[at.row];
  if (x === undefined || y === undefined || width === undefined || height === undefined) {
    return null;
  }
  return { x: el.x + x, y: el.y + y, width, height };
}

/**
 * Row `row`'s box before rotation: the whole width of the table, from the row's top to its
 * bottom. Null when there is no such row. Lines attached to a row leave from its left or right
 * side at its middle (#15).
 */
export function rowBox(el: Table, row: number): Box | null {
  const layout = tableLayout(el);
  const y = layout.rowY[row];
  const height = layout.rowH[row];
  if (y === undefined || height === undefined) return null;
  return { x: el.x, y: el.y + y, width: layout.width, height };
}

/** Whether `row` is a body row a line end can attach to: it exists and is not the header. */
export function isBodyRow(el: Table, row: number): boolean {
  return Number.isInteger(row) && row >= 0 && row < el.cells.length && !(row === 0 && el.header);
}

/** The row at `y` px from the table's top: the last row for anything below it. */
export function rowIndexAt(layout: TableLayout, ly: number): number {
  let row = 0;
  while (row < layout.rowH.length - 1 && ly >= (layout.rowY[row + 1] as number)) row++;
  return row;
}

/** The column at `x` px from the table's left: the last column for anything right of it. */
export function colIndexAt(layout: TableLayout, lx: number): number {
  let col = 0;
  while (col < layout.colX.length - 2 && lx > (layout.colX[col + 1] as number)) col++;
  return col;
}
