// Dragging a selected table's row or column by its grip (grips.ts): a line shows the gap it will
// land in, and on release it moves there through the table's move commands (one undo step). Esc
// takes the drag back before anything moved. Works on a turned table: the pointer is brought into
// the table's own frame.

import type { Gesture, PointerInfo } from '../input/controller';
import { type Point, toLocal } from '../model/geometry';
import type { TableElement } from '../model/types';
import { originOf } from '../selection/hit';
import type { DocumentStore, Frozen } from '../store';
import type { TableMove } from './api';
import { type GripAxis, gripAt, gripTable } from './grips';
import { tableLayout } from './layout';

type Table = Frozen<TableElement>;

/** A grip drag under way: row or column `from` of table `id` lands in gap `gap`. */
export interface TableDrop {
  id: string;
  axis: GripAxis;
  from: number;
  /**
   * The gap it lands in: 0 before the first row or column, `n` after the last. While the table
   * has a header, row gaps start at 1.
   */
  gap: number;
}

export interface GripDragHost {
  readonly store: DocumentStore;
  /** The selected element ids. */
  selection(): readonly string[];
  /** Shows the drop under way, or nothing (null). */
  show(drop: TableDrop | null): void;
  /** Moves the row or column (the editor's `moveTableRow` / `moveTableColumn`). */
  move(move: TableMove): boolean;
}

/** Whether a press is a finger's or a stylus's, which reach further than a mouse. */
export function isTouch(pointer: PointerInfo): boolean {
  const type = pointer.event?.pointerType;
  return type === 'touch' || type === 'pen';
}

/** The grip under the pointer on the one selected table, or null. */
export function gripUnder(
  host: Pick<GripDragHost, 'store' | 'selection'>,
  pointer: PointerInfo,
): { table: Table; axis: GripAxis; index: number } | null {
  const doc = host.store.document;
  const table = gripTable(doc, host.selection());
  if (!table) return null;
  const grip = gripAt(
    table,
    originOf(doc, table),
    pointer.world,
    doc.viewport.zoom,
    isTouch(pointer),
  );
  return grip && { table, ...grip };
}

/**
 * The gap nearest local point `p` (the table's frame) along `axis`: rows by height, columns by
 * width. Row gaps above the header aren't offered.
 */
export function dropGap(el: Table, axis: GripAxis, p: Point): number {
  const layout = tableLayout(el);
  const edges = axis === 'row' ? layout.rowY : layout.colX;
  const at = axis === 'row' ? p.y - el.y : p.x - el.x;
  const first = axis === 'row' && el.header ? 1 : 0;
  let best = first;
  for (let gap = first; gap < edges.length; gap++) {
    if (Math.abs(at - (edges[gap] as number)) < Math.abs(at - (edges[best] as number))) best = gap;
  }
  return best;
}

/** The index row or column `from` moves to when it lands in gap `gap`. */
export function gapIndex(from: number, gap: number): number {
  return gap > from ? gap - 1 : gap;
}

/** A press on a grip of the one selected table: drag its row or column; null elsewhere. */
export function gripDrag(host: GripDragHost, start: PointerInfo): Gesture | null {
  const under = gripUnder(host, start);
  if (!under) return null;
  const { table, axis, index: from } = under;
  const origin = originOf(host.store.document, table);
  let drop: TableDrop = { id: table.id, axis, from, gap: from };
  host.show(drop);
  return {
    cursor: 'grabbing',
    move: (p) => {
      const gap = dropGap(table, axis, toLocal(table, origin, p.world));
      if (gap === drop.gap) return;
      drop = { ...drop, gap };
      host.show(drop);
    },
    end: () => {
      host.show(null);
      const to = gapIndex(from, drop.gap);
      if (to !== from) host.move({ id: table.id, axis, from, to });
    },
    cancel: () => host.show(null),
  };
}
