// The table tool: a click or drag makes a 3 × 3 table and starts typing in its first cell. Its
// options (`setTool('table', options)`) set what new tables look like.

import type { Gesture, PointerInfo, Tool } from '../input/controller';
import type { Box } from '../model/geometry';
import type { ToolOverlay } from '../selection/overlay';
import type { DocumentStore } from '../store';
import { positive, styleFrom, type TextToolOptions } from '../text/tool';
import { addTable, type TableDefaults } from './commands';
import type { CellRef } from './layout';

/** Screen px a press must travel to make a table of the dragged width instead of the default. */
const DRAG_PX = 8;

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

/** Defaults for new tables. */
export interface TableToolOptions extends TextToolOptions {
  /** Rows, the header row included. Default 3. */
  rows?: number;
  /** Default 3. */
  columns?: number;
  /** A header row. Default true. */
  header?: boolean;
  /** The header row's colour. Default lilac, `#e8e2ff`. */
  headerFill?: string;
  /** Grid colour: hex, or 'auto' (the default: dark on paper, light on a dark canvas). */
  stroke?: string;
  /** Straight lines (`neat`) or slightly hand-drawn ones (`hand`, the default). */
  strokeStyle?: 'neat' | 'hand';
}

/**
 * Options from `setTool('table', …)` merged into what new tables look like; values of the wrong
 * type are ignored, so a bad option can't make a document that fails to load.
 */
export function tableDefaults(base: TableDefaults, o: TableToolOptions): TableDefaults {
  const { rows, columns, header, headerFill, stroke, strokeStyle, ...text } = o;
  const count = (n: unknown, fallback: number) =>
    positive(n) && Number.isInteger(n) && n <= 100 ? n : fallback;
  const colour = (c: unknown, fallback: string) => (typeof c === 'string' && c ? c : fallback);
  return {
    style: styleFrom(base.style, text),
    rows: count(rows, base.rows),
    columns: count(columns, base.columns),
    header: typeof header === 'boolean' ? header : base.header,
    headerFill: colour(headerFill, base.headerFill),
    stroke: colour(stroke, base.stroke),
    strokeStyle: strokeStyle === 'neat' || strokeStyle === 'hand' ? strokeStyle : base.strokeStyle,
  };
}
