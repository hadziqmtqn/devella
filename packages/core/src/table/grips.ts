// A selected table's grips: a small handle left of a body row and above a column, which drags it
// to another place (grip-drag.ts). Which grips show is view state, like the active cell: the row
// and column the pointer is over, or the cell a press (a finger has no hover) made active.
// Sizes are screen px; points are in the table's own frame (see `toLocal`), so the grips follow a
// turned table at any zoom.

import type { Document } from '../model';
import { type Origin, type Point, toLocal } from '../model/geometry';
import type { TableElement } from '../model/types';
import { elementsById, originOf } from '../selection/hit';
import type { Frozen } from '../store';
import type { TableCell } from './active-cell';
import { colIndexAt, isBodyRow, rowIndexAt, tableLayout } from './layout';

type Table = Frozen<TableElement>;

export type GripAxis = 'row' | 'column';

/** A row's or column's grip. */
export interface Grip {
  axis: GripAxis;
  index: number;
}

/** Screen px from the table's edge to a grip's middle: clear of its side handles. */
export const GRIP_OFFSET = 18;
/** A grip's long side (along its row or column) and its short side, screen px. */
export const GRIP_LONG = 16;
export const GRIP_SHORT = 10;
/** Screen px around a grip that still grabs it, with a mouse and with a finger or stylus. */
const REACH = 4;
const TOUCH_REACH = 10;
/** Screen px left of or above the table where the pointer still shows its row's or column's grip. */
const ZONE = 32;

/** The grips that show: on table `id`, row `row`'s and column `col`'s (null: none). */
export interface GripsShown {
  readonly id: string;
  readonly row: number | null;
  readonly col: number | null;
}

/** The one selected table, when it is not locked: the only table that shows grips. */
export function gripTable(doc: Frozen<Document>, ids: readonly string[]): Table | null {
  if (ids.length !== 1) return null;
  const el = elementsById(doc).get(ids[0] as string);
  return el?.type === 'table' && !el.locked ? el : null;
}

/** Whether `grip` is one of table `el`'s: a body row (the header stays put) or a column. */
export function hasGrip(el: Table, grip: Grip): boolean {
  return grip.axis === 'row'
    ? isBodyRow(el, grip.index)
    : Number.isInteger(grip.index) && grip.index >= 0 && grip.index < el.colWidths.length;
}

/** The middle of `grip` at `zoom`, in the table's frame; null when the table has no such grip. */
export function gripCenter(el: Table, grip: Grip, zoom: number): Point | null {
  if (!hasGrip(el, grip)) return null;
  const layout = tableLayout(el);
  const out = GRIP_OFFSET / zoom;
  const i = grip.index;
  return grip.axis === 'row'
    ? { x: el.x - out, y: el.y + (layout.rowY[i] as number) + (layout.rowH[i] as number) / 2 }
    : { x: el.x + (layout.colX[i] as number) + (el.colWidths[i] as number) / 2, y: el.y - out };
}

/**
 * The grip at world point `world`, of any row or column of `el` (the pointer over it shows it).
 * `touch` reaches further, for a finger or a stylus.
 */
export function gripAt(
  el: Table,
  origin: Origin,
  world: Point,
  zoom: number,
  touch = false,
): Grip | null {
  const p = toLocal(el, origin, world);
  const layout = tableLayout(el);
  const reach = (touch ? TOUCH_REACH : REACH) / zoom;
  const across = GRIP_SHORT / 2 / zoom + reach;
  const along = GRIP_LONG / 2 / zoom + reach;
  const candidates: Grip[] = [
    { axis: 'row', index: rowIndexAt(layout, p.y - el.y) },
    { axis: 'column', index: colIndexAt(layout, p.x - el.x) },
  ];
  for (const grip of candidates) {
    const c = gripCenter(el, grip, zoom);
    if (!c) continue;
    const [dx, dy] = [Math.abs(p.x - c.x), Math.abs(p.y - c.y)];
    if (grip.axis === 'row' ? dx <= across && dy <= along : dx <= along && dy <= across) {
      return grip;
    }
  }
  return null;
}

/**
 * The row and column whose grips show for the pointer at world point `world`: the ones it is
 * over, or beside on the grips' side (left of a row, above a column).
 */
export function gripsAt(el: Table, origin: Origin, world: Point, zoom: number): GripsShown {
  const p = toLocal(el, origin, world);
  const layout = tableLayout(el);
  const lx = p.x - el.x;
  const ly = p.y - el.y;
  const zone = ZONE / zoom;
  const inX = lx >= 0 && lx <= layout.width;
  const inY = ly >= 0 && ly <= layout.height;
  const row = inY && lx >= -zone && lx <= layout.width ? rowIndexAt(layout, ly) : null;
  const col = inX && ly >= -zone && ly <= layout.height ? colIndexAt(layout, lx) : null;
  return {
    id: el.id,
    row: row !== null && isBodyRow(el, row) ? row : null,
    col,
  };
}

/** Which grips show, with listeners for the overlay. */
export class TableGrips {
  #shown: GripsShown | null = null;
  readonly #listeners = new Set<() => void>();

  /** The grips that show; a new object each time they change. */
  get shown(): GripsShown | null {
    return this.#shown;
  }

  /** The pointer at world point `world` with selection `ids`; null: the pointer is gone. */
  hover(doc: Frozen<Document>, ids: readonly string[], world: Point | null): void {
    const el = world ? gripTable(doc, ids) : null;
    const next = el && world ? gripsAt(el, originOf(doc, el), world, doc.viewport.zoom) : null;
    this.#put(next && (next.row !== null || next.col !== null) ? next : null);
  }

  /** A press made `cell` active: its row's and column's grips show, for a finger too. */
  pressed(cell: TableCell | null): void {
    if (cell) this.#put({ id: cell.id, row: cell.row, col: cell.col });
  }

  /** Hides the grips. */
  clear(): void {
    this.#put(null);
  }

  on(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #put(next: GripsShown | null): void {
    const last = this.#shown;
    if (last === next) return;
    if (last && next && last.id === next.id && last.row === next.row && last.col === next.col) {
      return;
    }
    this.#shown = next;
    for (const listener of this.#listeners) listener();
  }
}
