// Moving a whole row or column of a table to another place: Draft functions, so each runs inside
// one store change (one undo step). A row takes its cells along (its height follows its text); a
// column its cells and width. Lines attached to rows stay on their rows. While the table has a
// header, row 0 stays the header: it can't move and nothing moves above it.

import type { TableElement } from '../model/types';
import type { Draft, Frozen } from '../store';
import { changeRows, editable, isIndex } from './commands';

/** Where index `index` is after the item at `from` moved to `to` (the others close up). */
export function movedIndex(index: number, from: number, to: number): number {
  if (index === from) return to;
  if (from < to && index > from && index <= to) return index - 1;
  if (to < from && index >= to && index < from) return index + 1;
  return index;
}

// `list` with its item at `from` moved to `to`.
function reorder<T>(list: T[], from: number, to: number): void {
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item as T);
}

/** Whether row `from` of `table` can move to `to`: both in range, and neither is the header. */
export function canMoveTableRow(table: Frozen<TableElement>, from: number, to: number): boolean {
  const first = table.header ? 1 : 0;
  const last = table.cells.length - 1;
  return (
    isIndex(from) &&
    isIndex(to) &&
    from !== to &&
    from >= first &&
    to >= first &&
    from <= last &&
    to <= last
  );
}

/** Whether column `from` of `table` can move to `to`: both in range. */
export function canMoveTableColumn(table: Frozen<TableElement>, from: number, to: number): boolean {
  const last = table.colWidths.length - 1;
  return (
    isIndex(from) &&
    isIndex(to) &&
    from !== to &&
    from >= 0 &&
    to >= 0 &&
    from <= last &&
    to <= last
  );
}

/**
 * Moves row `from` to index `to`; the rows between close up. Lines attached to rows stay on
 * theirs. Returns false when `id` is not an unlocked table or the move is not allowed.
 */
export function moveRow(draft: Draft, id: string, from: number, to: number): boolean {
  const table = editable(draft, id);
  if (!table || !canMoveTableRow(table, from, to)) return false;
  return changeRows(
    draft,
    id,
    (el) => reorder(el.cells, from, to),
    (row) => movedIndex(row, from, to),
  );
}

/**
 * Moves column `from` to index `to` with its cells and width; the columns between close up.
 * Returns false when `id` is not an unlocked table or the move is not allowed.
 */
export function moveColumn(draft: Draft, id: string, from: number, to: number): boolean {
  const table = editable(draft, id);
  if (!table || !canMoveTableColumn(table, from, to)) return false;
  return draft.updateElement(id, (el) => {
    if (el.type !== 'table') return;
    reorder(el.colWidths, from, to);
    for (const row of el.cells) {
      while (row.length < el.colWidths.length) row.push('');
      reorder(row, from, to);
    }
  });
}
