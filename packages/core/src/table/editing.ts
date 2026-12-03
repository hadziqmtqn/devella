// Typing into a table cell, through the text blocks' editor (text/editing.ts): one edit target per
// cell. Cell text stays plain. Tab and Shift + Tab go to the next and previous cell, each cell's
// typing its own undo step, and Tab on the last cell adds a row.

import type { Element, TableElement } from '../model';
import type { Frozen } from '../store';
import type { EditTarget } from '../text/edit-target';
import { insertRow, nextCell } from './commands';
import { CELL_PAD_X, CELL_PAD_Y, type CellRef, cellBox, cellTextWidth } from './layout';
import { cellInk, cellPart } from './render';

type Table = Frozen<TableElement>;

const asTable = (el: Frozen<Element>): Table | null => (el.type === 'table' ? el : null);

/** Typing into cell `at` of a table. */
export function tableCellTarget(at: CellRef): EditTarget {
  const cell = { row: at.row, col: at.col };
  return {
    part: cellPart(cell),
    accepts: (el) => {
      const table = asTable(el);
      return table !== null && cellBox(table, cell) !== null;
    },
    label: (t) => t('table.cell', { row: cell.row + 1, column: cell.col + 1 }),
    read(el) {
      const text = asTable(el)?.cells[cell.row]?.[cell.col] ?? '';
      return { text, plain: text };
    },
    write(el, value) {
      const row = el.type === 'table' ? el.cells[cell.row] : undefined;
      if (row && cell.col < row.length) row[cell.col] = value;
    },
    frame(el) {
      const table = el as Table;
      const box = cellBox(table, cell) ?? { x: table.x, y: table.y, width: 0, height: 0 };
      return {
        x: box.x + CELL_PAD_X,
        y: box.y + CELL_PAD_Y,
        width: cellTextWidth(table, cell.col),
        style: table.style,
        wrap: true,
      };
    },
    ink: (el, palette) => cellInk(el as Table, cell.row, palette),
    // An empty table is kept: its grid is still there to fill.
    end: () => null,
    next(el, back) {
      const table = asTable(el);
      if (!table) return null;
      const { cell: to, addRow } = nextCell(table, cell, back ? -1 : 1);
      if (to.row === cell.row && to.col === cell.col) return null;
      const id = table.id;
      return {
        target: tableCellTarget(to),
        change: addRow ? (draft) => insertRow(draft, id) : undefined,
      };
    },
  };
}
