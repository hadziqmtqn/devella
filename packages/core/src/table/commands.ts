// Making and changing tables: Draft functions, so each runs inside one store change (one undo
// step). Rows inserted or removed keep lines attached to rows on the right row: an insert shifts
// the row numbers after it, a removed row lets go of its lines (they stay attached to the table),
// as the spec's line binding rule and the prototype's `shiftRowBindings`.

import { newId } from '../model/create';
import type { Point } from '../model/geometry';
import type { Sloppiness, TableElement, TextStyle } from '../model/types';
import { sheetOrigins } from '../pages';
import { maxZ, sheetAt } from '../selection/commands';
import type { Draft, Frozen } from '../store';
import { DEFAULT_TEXT_STYLE } from '../text/blocks';
import { type CellRef, isBodyRow, MIN_COLUMN_WIDTH } from './layout';

/** Width of a column added to a table, px (the prototype's). */
export const NEW_COLUMN_WIDTH = 140;
/** The header colour of new tables: the prototype's lilac. */
export const DEFAULT_HEADER_FILL = '#e8e2ff';

/** What a new table looks like. */
export interface TableDefaults {
  style: TextStyle;
  /** Rows, the header row included. */
  rows: number;
  columns: number;
  header: boolean;
  headerFill: string;
  /** Grid colour: hex or 'auto'. */
  stroke: string;
  strokeStyle: Sloppiness;
}

export const DEFAULT_TABLE: Readonly<TableDefaults> = Object.freeze({
  style: DEFAULT_TEXT_STYLE,
  rows: 3,
  columns: 3,
  header: true,
  headerFill: DEFAULT_HEADER_FILL,
  stroke: 'auto',
  strokeStyle: 'hand',
});

/** A table made with a click is this wide, px; a drag makes it at least `MIN_DRAG_WIDTH`. */
const CLICK_WIDTH = 450;
const MIN_DRAG_WIDTH = 180;

/**
 * Adds an empty table on top of the sheet under `at.point` (or on the canvas): a click puts a
 * 450 px wide table's corner just up and left of it, a drag makes one as wide as the drag. The
 * columns share the width. Returns its id.
 */
export function addTable(
  draft: Draft,
  at: { point: Point; to?: Point },
  defaults: TableDefaults,
): string {
  const doc = draft.document;
  const sheet = sheetAt(doc, at.point);
  const o = sheet ? (sheetOrigins(doc).get(sheet.id) ?? sheet) : { x: 0, y: 0 };
  const parentId = sheet?.id ?? null;
  const { point, to } = at;
  const columns = Math.max(1, Math.round(defaults.columns));
  const rows = Math.max(1, Math.round(defaults.rows));
  const width = to ? Math.max(MIN_DRAG_WIDTH, Math.abs(to.x - point.x)) : CLICK_WIDTH;
  const id = newId('el');
  const el: TableElement = {
    id,
    type: 'table',
    parentId,
    x: (to ? Math.min(point.x, to.x) : point.x - 20) - o.x,
    y: (to ? Math.min(point.y, to.y) : point.y - 20) - o.y,
    rotation: 0,
    z: maxZ(doc.elements, parentId) + 1,
    locked: false,
    cells: Array.from({ length: rows }, () => Array<string>(columns).fill('')),
    colWidths: Array<number>(columns).fill(Math.max(MIN_COLUMN_WIDTH, Math.round(width / columns))),
    header: defaults.header,
    headerFill: defaults.headerFill,
    stroke: defaults.stroke,
    strokeStyle: defaults.strokeStyle,
    seed: newSeed(),
    style: structuredClone(defaults.style) as TextStyle,
  };
  draft.addElement(el);
  return id;
}

/** A seed for a new table's hand-drawn lines. */
function newSeed(): number {
  return (crypto.getRandomValues(new Uint32Array(1))[0] as number) % 2147483647 || 1;
}

export const isIndex = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);

/** An unlocked table, or undefined: locked blocks keep their content as well as their place. */
export function editable(draft: Draft, id: string): Frozen<TableElement> | undefined {
  const el = draft.element(id);
  return el?.type === 'table' && !el.locked ? el : undefined;
}

/**
 * Edits the table, then moves the rows lines attach to by `remap` (null lets go of the row). A
 * row that is not a body row of the edited table (the header, or past the end) lets go too, so
 * the document stays valid.
 */
export function changeRows(
  draft: Draft,
  id: string,
  edit: (table: TableElement) => void,
  remap: (row: number) => number | null = (row) => row,
): boolean {
  if (!draft.updateElement(id, (el) => edit(el as TableElement))) return false;
  const table = draft.element(id) as Frozen<TableElement>;
  for (const el of draft.document.elements) {
    if (el.type !== 'shape') continue;
    const tied = [el.startBinding, el.endBinding].some(
      (b) => b?.elementId === id && b.row !== undefined,
    );
    if (!tied) continue;
    draft.updateElement(el.id, (line) => {
      if (line.type !== 'shape') return;
      for (const end of [line.startBinding, line.endBinding]) {
        if (end?.elementId !== id || end.row === undefined) continue;
        const row = remap(end.row);
        if (row === null || !isBodyRow(table, row)) delete end.row;
        else end.row = row;
      }
    });
  }
  return true;
}

/**
 * Inserts an empty row at index `at` (default: after the last row). Rows from `at` on move down,
 * and so do the lines attached to them. Returns false when `id` is not an unlocked table or `at`
 * is out of range.
 */
export function insertRow(draft: Draft, id: string, at?: number): boolean {
  const table = editable(draft, id);
  if (!table) return false;
  const index = at ?? table.cells.length;
  if (!isIndex(index) || index < 0 || index > table.cells.length) return false;
  return changeRows(
    draft,
    id,
    (el) => el.cells.splice(index, 0, Array<string>(el.colWidths.length).fill('')),
    (row) => (row >= index ? row + 1 : row),
  );
}

/**
 * Removes row `row`. Lines attached to it stay attached to the table, at its outline; lines on
 * rows below move up with them. A table keeps at least one row: returns false for its last one.
 */
export function deleteRow(draft: Draft, id: string, row: number): boolean {
  const table = editable(draft, id);
  if (!table || !isIndex(row) || row < 0 || row >= table.cells.length) return false;
  if (table.cells.length <= 1) return false;
  return changeRows(
    draft,
    id,
    (el) => el.cells.splice(row, 1),
    (r) => (r === row ? null : r > row ? r - 1 : r),
  );
}

/**
 * Inserts an empty column at index `at` (default: after the last column), `width` px wide
 * (default 140). Returns false when `id` is not an unlocked table or `at` is out of range.
 */
export function insertColumn(
  draft: Draft,
  id: string,
  at?: number,
  width: number = NEW_COLUMN_WIDTH,
): boolean {
  const table = editable(draft, id);
  if (!table) return false;
  const index = at ?? table.colWidths.length;
  if (!isIndex(index) || index < 0 || index > table.colWidths.length) return false;
  const w = columnWidth(width) ?? NEW_COLUMN_WIDTH;
  return draft.updateElement(id, (el) => {
    if (el.type !== 'table') return;
    el.colWidths.splice(index, 0, w);
    for (const row of el.cells) row.splice(index, 0, '');
  });
}

/** Removes column `col`. A table keeps at least one column: returns false for its last one. */
export function deleteColumn(draft: Draft, id: string, col: number): boolean {
  const table = editable(draft, id);
  if (!table || !isIndex(col) || col < 0 || col >= table.colWidths.length) return false;
  if (table.colWidths.length <= 1) return false;
  return draft.updateElement(id, (el) => {
    if (el.type !== 'table') return;
    el.colWidths.splice(col, 1);
    for (const row of el.cells) row.splice(col, 1);
  });
}

// A usable column width: at least MIN_COLUMN_WIDTH; null for something that is not a number.
function columnWidth(width: unknown): number | null {
  if (typeof width !== 'number' || !Number.isFinite(width)) return null;
  return Math.max(MIN_COLUMN_WIDTH, width);
}

/** Sets column `col`'s width (at least 40 px). The columns after it move with its right edge. */
export function setColumnWidth(draft: Draft, id: string, col: number, width: number): boolean {
  const table = editable(draft, id);
  const w = columnWidth(width);
  if (!table || w === null || !isIndex(col) || col < 0 || col >= table.colWidths.length) {
    return false;
  }
  return draft.updateElement(id, (el) => {
    if (el.type === 'table') el.colWidths[col] = w;
  });
}

/** Gives every column the same width, keeping the table's width. */
export function equalizeColumns(draft: Draft, id: string): boolean {
  const table = editable(draft, id);
  if (!table || table.colWidths.length === 0) return false;
  const total = table.colWidths.reduce((sum, w) => sum + w, 0);
  const each = Math.max(MIN_COLUMN_WIDTH, Math.round(total / table.colWidths.length));
  return draft.updateElement(id, (el) => {
    if (el.type === 'table') el.colWidths = el.colWidths.map(() => each);
  });
}

/** The header row: on or off, and its colour. */
export interface HeaderChange {
  header?: boolean;
  /** Any CSS colour; hex keeps the header text readable (dark or light ink by the fill). */
  fill?: string;
}

/**
 * Turns the header row on or off and sets its colour. Turning it on makes row 0 the header, so
 * a line attached to row 0 lets go of it (it stays attached to the table).
 */
export function setHeader(draft: Draft, id: string, change: HeaderChange): boolean {
  if (!editable(draft, id)) return false;
  const { header, fill } = change;
  if (header !== undefined && typeof header !== 'boolean') return false;
  if (fill !== undefined && (typeof fill !== 'string' || !fill)) return false;
  return changeRows(draft, id, (el) => {
    if (header !== undefined) el.header = header;
    if (fill !== undefined) el.headerFill = fill;
  });
}

/** Sets the plain text of cell `at`. */
export function setCell(draft: Draft, id: string, at: CellRef, text: string): boolean {
  const table = editable(draft, id);
  if (!table || typeof text !== 'string') return false;
  if (!isIndex(at.row) || !isIndex(at.col) || at.row < 0 || at.col < 0) return false;
  if (at.row >= table.cells.length || at.col >= table.colWidths.length) return false;
  return draft.updateElement(id, (el) => {
    const row = el.type === 'table' ? el.cells[at.row] : undefined;
    if (!row) return;
    while (row.length <= at.col) row.push('');
    row[at.col] = text;
  });
}

/**
 * Where Tab (`dir` 1) or Shift + Tab (−1) goes from cell `at`: along the row, then to the next
 * or previous row. Past the last cell it is the first cell of a new row (`addRow`); before the
 * first it stays there. As the prototype's `moveCell`.
 */
export function nextCell(
  table: Frozen<TableElement>,
  at: CellRef,
  dir: 1 | -1,
): { cell: CellRef; addRow: boolean } {
  const columns = Math.max(1, table.colWidths.length);
  let row = at.row;
  let col = at.col + dir;
  if (col >= columns) {
    col = 0;
    row += 1;
  }
  if (col < 0) {
    col = columns - 1;
    row -= 1;
  }
  if (row < 0) {
    row = 0;
    col = 0;
  }
  return { cell: { row, col }, addRow: row >= table.cells.length };
}
