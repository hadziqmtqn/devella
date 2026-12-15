// Gestures on a selected table, which the select tool runs: dragging a column border changes that
// column's width.

import type { Gesture, PointerInfo } from '../input/controller';
import type { Document, Element, TableElement } from '../model/types';
import { elementsById, originOf } from '../selection/hit';
import type { DocumentStore, Frozen } from '../store';
import type { ActiveCell } from './active-cell';
import { setColumnWidth } from './commands';
import { columnBorderAt, tableCellAt } from './hit';

/** Screen px either side of a column border that still grabs it, as the prototype. */
const BORDER_PX = 5;

export interface ColumnDragHost {
  readonly store: DocumentStore;
  /** The selected element ids. */
  selection(): readonly string[];
}

/**
 * The column border under the pointer, when exactly one unlocked table is selected and it is not
 * turned: the table and the column left of the border.
 */
export function columnUnder(
  host: ColumnDragHost,
  pointer: PointerInfo,
): { table: Frozen<TableElement>; col: number } | null {
  const ids = host.selection();
  if (ids.length !== 1) return null;
  const doc = host.store.document;
  const el = elementsById(doc).get(ids[0] as string);
  if (el?.type !== 'table' || el.locked) return null;
  const border = columnBorderAt(
    el,
    originOf(doc, el),
    pointer.world,
    BORDER_PX / doc.viewport.zoom,
  );
  return border === null ? null : { table: el, col: border - 1 };
}

/**
 * A press on table `el`, now selected: the cell under the pointer becomes the active cell. A press
 * on anything else leaves the active cell to the selection (another selection clears it).
 */
export function pressCell(
  cell: ActiveCell,
  doc: Frozen<Document>,
  pointer: PointerInfo,
  el: Frozen<Element>,
): void {
  if (el.type !== 'table') return;
  const at = tableCellAt(el, originOf(doc, el), pointer.world);
  cell.set(doc, at ? el.id : null, at ?? undefined);
}

let drags = 0;

/**
 * Dragging a selected table's column border: the column left of it grows or shrinks (at least
 * 40 px) and the columns right of it move along. One undo step per drag; Esc takes it back.
 */
export function columnDrag(host: ColumnDragHost, start: PointerInfo): Gesture | null {
  const under = columnUnder(host, start);
  if (!under) return null;
  const { table, col } = under;
  const { store } = host;
  const from = table.colWidths[col] as number;
  const key = `table-column-${++drags}`;
  let changed = false;
  return {
    cursor: 'col-resize',
    move: (p) => {
      const width = Math.round(from + p.world.x - start.world.x);
      changed =
        store.change((draft) => setColumnWidth(draft, table.id, col, width), {
          origin: 'user',
          key,
        }) || changed;
    },
    end: () => {},
    cancel: () => {
      if (changed) store.discard(key, 'user');
    },
  };
}
