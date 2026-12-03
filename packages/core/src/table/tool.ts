// Pointer tools for tables: the table tool (a click or drag makes a 3 × 3 table and starts typing
// in its first cell), and dragging a selected table's column border to change that column's width.

import type { Gesture, PointerInfo, Tool } from '../input/controller';
import type { Box } from '../model/geometry';
import type { TableElement } from '../model/types';
import { elementsById, originOf } from '../selection/hit';
import type { ToolOverlay } from '../selection/overlay';
import type { DocumentStore, Frozen } from '../store';
import { addTable, setColumnWidth, type TableDefaults } from './commands';
import { columnBorderAt } from './hit';
import type { CellRef } from './layout';

/** Screen px a press must travel to make a table of the dragged width instead of the default. */
const DRAG_PX = 8;
/** Screen px either side of a column border that still grabs it, as the prototype. */
const BORDER_PX = 5;

export interface TableToolHost {
  readonly store: DocumentStore;
  /** Shows the box being dragged. */
  show(state: ToolOverlay): void;
  defaults(): TableDefaults;
  /** A new undo key: making the table and typing its first cell are one step. */
  editKey(): string;
  /** Starts typing in cell `cell` of table `id`, made under undo key `key`. */
  edit(id: string, key: string, cell: CellRef): void;
  /** A table was placed: the editor goes back to the select tool. */
  placed(): void;
}

export class TableTool implements Tool {
  readonly id = 'table';
  readonly cursor = 'crosshair';
  readonly #host: TableToolHost;

  constructor(host: TableToolHost) {
    this.#host = host;
  }

  deactivate(): void {
    this.#host.show({});
  }

  down(start: PointerInfo): Gesture {
    const host = this.#host;
    let to: PointerInfo | null = null;
    const box = (p: PointerInfo): Box => ({
      x: Math.min(start.world.x, p.world.x),
      y: Math.min(start.world.y, p.world.y),
      width: Math.abs(p.world.x - start.world.x),
      height: Math.abs(p.world.y - start.world.y),
    });
    return {
      cursor: this.cursor,
      move: (p) => {
        if (!to && travelled(start, p) < DRAG_PX) return;
        to = p;
        host.show({ place: box(p) });
      },
      end: () => {
        host.show({});
        const key = host.editKey();
        let id = '';
        host.store.change(
          (draft) => {
            id = addTable(draft, { point: start.world, to: to?.world }, host.defaults());
          },
          { origin: 'user', key },
        );
        host.placed();
        host.edit(id, key, { row: 0, col: 0 });
      },
      cancel: () => host.show({}),
    };
  }
}

function travelled(start: PointerInfo, p: PointerInfo): number {
  return Math.hypot(p.screen.x - start.screen.x, p.screen.y - start.screen.y);
}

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
