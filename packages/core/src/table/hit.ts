// Which row, cell or column border of a table is under a point. World points are brought into
// the table's own frame first (its sheet's origin, its turn undone).

import { type Origin, type Point, rotationOf, toLocal } from '../model/geometry';
import type { TableElement } from '../model/types';
import type { Frozen } from '../store/freeze';
import { type CellRef, isBodyRow, rowIndexAt, tableLayout } from './layout';

type Table = Frozen<TableElement>;

/** How far (px) beside a table a line end still picks one of its rows, as the prototype. */
export const ROW_REACH = 24;

/**
 * The body row at world point `world`, for a line end dropped there: the row whose height it is
 * in, up to `reach` px left or right of the table. Null over the header, outside the table, and
 * on a turned table, which takes line ends at its outline like any block (see the spec).
 */
export function tableRowAt(
  el: Table,
  origin: Origin,
  world: Point,
  reach: number = ROW_REACH,
): number | null {
  if (rotationOf(el) !== 0) return null;
  const layout = tableLayout(el);
  const p = toLocal(el, origin, world);
  const lx = p.x - el.x;
  const ly = p.y - el.y;
  if (lx < -reach || lx > layout.width + reach || ly < 0 || ly > layout.height) return null;
  const row = rowIndexAt(layout, ly);
  return isBodyRow(el, row) ? row : null;
}

/** The cell at world point `world` (on a turned table too), or null outside the table. */
export function tableCellAt(el: Table, origin: Origin, world: Point): CellRef | null {
  const layout = tableLayout(el);
  const p = toLocal(el, origin, world);
  const lx = p.x - el.x;
  const ly = p.y - el.y;
  if (lx < 0 || ly < 0 || lx > layout.width || ly > layout.height) return null;
  if (el.cells.length === 0 || el.colWidths.length === 0) return null;
  let col = 0;
  while (col < el.colWidths.length - 1 && lx > (layout.colX[col + 1] as number)) col++;
  return { row: rowIndexAt(layout, ly), col };
}

/**
 * The column border at world point `world`, within `tolerance` px: the index of the column to
 * its right (1 to columns − 1). Only borders between columns, and only on a table that is not
 * turned (the spec: a turned table's columns can't be dragged).
 */
export function columnBorderAt(
  el: Table,
  origin: Origin,
  world: Point,
  tolerance: number,
): number | null {
  if (rotationOf(el) !== 0) return null;
  const layout = tableLayout(el);
  const lx = world.x - (origin?.x ?? 0) - el.x;
  const ly = world.y - (origin?.y ?? 0) - el.y;
  if (ly < -tolerance || ly > layout.height + tolerance) return null;
  let best: number | null = null;
  let distance = tolerance;
  for (let i = 1; i < layout.colX.length - 1; i++) {
    const d = Math.abs(lx - (layout.colX[i] as number));
    if (d <= distance) {
      best = i;
      distance = d;
    }
  }
  return best;
}
