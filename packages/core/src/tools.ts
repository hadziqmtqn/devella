// The editor's tools: which there are, picking one, and what the blocks they place look like.
// `setTool(tool, options)` merges the options into that tool's defaults, which are kept for the
// next time. Each feature merges its own options (text/tool.ts, shapes/commands.ts, table/tool.ts,
// todo/tool.ts, drawing/settings.ts), ignoring values of the wrong type, so a bad option can't make
// a document that fails to load. After placing a block, a tool goes back to `select`; the pen,
// highlighter, eraser, washi tape and hand stay picked, ready for the next stroke or pan.

import type { Connector } from './connect/api';
import { connectCursor, connectPress } from './connect/gesture';
import type { ConnectSide } from './connect/placement';
import { type DrawingChange, DrawingDefaults, type DrawingSettings } from './drawing/settings';
import type { Translate } from './i18n';
import { InkTool } from './ink/draw-tool';
import { EraserTool } from './ink/eraser-tool';
import { LiveInk } from './ink/live';
import type { InputController, Tool } from './input/controller';
import { HandTool } from './input/hand-tool';
import { LassoTool } from './lasso/tool';
import { DEFAULT_LINE, type LineDefaults, type LineKind, lineDefaults } from './lines/commands';
import { lineHandleDrag } from './lines/gestures';
import { LineTool, type LineToolOptions } from './lines/tool';
import type { Element } from './model';
import type { Box, Point } from './model/geometry';
import type { SpatialIndex } from './render/spatial';
import type { SceneView } from './render/view';
import type { RichTextActions } from './richtext/api';
import { moveOnRules, textSpot } from './ruled/gesture';
import type { ToolOverlay } from './selection/overlay';
import type { Selection } from './selection/selection';
import { SelectTool } from './selection/tool';
import { DEFAULT_SHAPE, type ShapeDefaults, shapeDefaults } from './shapes/commands';
import { BOX_SHAPES, isBoxShapeKind } from './shapes/geometry';
import type { BoxShapeKind } from './shapes/paths';
import { ShapeTool, type ShapeToolOptions } from './shapes/tool';
import type { DocumentStore, Frozen } from './store';
import type { ActiveCell } from './table/active-cell';
import type { TableCommands, TableMove } from './table/api';
import { DEFAULT_TABLE, type TableDefaults } from './table/commands';
import { columnDrag, columnUnder, pressCell } from './table/gestures';
import { gripDrag, gripUnder, type TableDrop } from './table/grip-drag';
import type { TableGrips } from './table/grips';
import { TableTool, type TableToolOptions, tableDefaults } from './table/tool';
import { TapeTool } from './tape/tool';
import { DEFAULT_NOTE, DEFAULT_TEXT, type NoteDefaults, type TextDefaults } from './text/commands';
import { editKey } from './text/editing';
import {
  type NoteToolOptions,
  noteDefaults,
  PlaceTool,
  type TextToolOptions,
  textDefaults,
} from './text/tool';
import type { Typing } from './text/typing';
import type { Todos } from './todo/api';
import { DEFAULT_TODO, type TodoDefaults } from './todo/commands';
import { TodoTool, type TodoToolOptions, todoDefaults } from './todo/tool';

/** The tools this build has. */
export type ToolId =
  | 'select'
  | 'lasso'
  | 'hand'
  | 'text'
  | 'note'
  | BoxShapeKind
  | LineKind
  | 'table'
  | 'todo'
  | InkToolId
  | 'eraser'
  | 'washi';

/** The tools that draw freehand ink. Their options are the drawing settings (colour, size). */
export type InkToolId = 'pen' | 'highlighter';

export interface ToolChangeEvent {
  tool: ToolId;
}

/** The options any tool takes. */
export type ToolOptions =
  | TextToolOptions
  | NoteToolOptions
  | ShapeToolOptions
  | LineToolOptions
  | TableToolOptions
  | TodoToolOptions
  | DrawingChange;

const TOOLS: readonly unknown[] = [
  'select',
  'lasso',
  'hand',
  'text',
  'note',
  'line',
  'arrow',
  'table',
  'todo',
  'pen',
  'highlighter',
  'eraser',
  'washi',
];
const LINES: readonly LineKind[] = ['line', 'arrow'];

/** Whether `tool` is one of this build's tools. */
export function isToolId(tool: unknown): tool is ToolId {
  return TOOLS.includes(tool) || isBoxShapeKind(tool);
}

/** What the next block each tool places looks like. */
export class ToolDefaults {
  text: TextDefaults = DEFAULT_TEXT;
  note: NoteDefaults = DEFAULT_NOTE;
  /** Rectangles, ellipses and diamonds share these. */
  shape: ShapeDefaults = DEFAULT_SHAPE;
  /** Lines and arrows share these. */
  line: LineDefaults = DEFAULT_LINE;
  table: TableDefaults = DEFAULT_TABLE;
  todo: TodoDefaults = DEFAULT_TODO;
  /** Pen, highlighter and washi tape (the tool strip sets these). */
  readonly drawing: DrawingDefaults = new DrawingDefaults();

  /** What `tool` places next, frozen; null for `select`, `lasso`, `hand` and the eraser. */
  get(tool: ToolId): unknown {
    if (tool === 'pen' || tool === 'highlighter' || tool === 'washi') return this.drawing.get(tool);
    let found: object | null = null;
    if (tool === 'text') found = this.text;
    else if (tool === 'note') found = this.note;
    else if (tool === 'table') found = this.table;
    else if (tool === 'todo') found = this.todo;
    else if (tool === 'line' || tool === 'arrow') found = this.line;
    else if (isBoxShapeKind(tool)) found = this.shape;
    return found && Object.freeze(structuredClone(found));
  }

  /** Merges the options of `setTool(tool, options)` into `tool`'s defaults. */
  apply(tool: ToolId, options: ToolOptions | undefined): void {
    if (!options) return;
    if (tool === 'todo') this.todo = todoDefaults(this.todo, options as TodoToolOptions);
    if (tool === 'text') this.text = textDefaults(this.text, options as TextToolOptions);
    if (tool === 'note') this.note = noteDefaults(this.note, options as NoteToolOptions);
    if (isBoxShapeKind(tool)) this.shape = shapeDefaults(this.shape, options as ShapeToolOptions);
    if (tool === 'line' || tool === 'arrow') {
      this.line = lineDefaults(this.line, options as LineToolOptions);
    }
    if (tool === 'table') this.table = tableDefaults(this.table, options as TableToolOptions);
    if (tool === 'pen' || tool === 'highlighter' || tool === 'washi') {
      this.drawing.set(tool, options as DrawingChange);
    }
  }
}

/** What the editor's tool methods are made from; `Editor` declares their overloads. */
export interface ToolCommands {
  setTool(tool: ToolId, options?: ToolOptions): void;
  getTool(): ToolId;
  /** `never`: the editor's overloads say what each tool returns. */
  getToolOptions(tool: ToolId): never;
  hasTool(tool: unknown): tool is ToolId;
}

export interface ToolboxHost {
  readonly store: DocumentStore;
  readonly selection: Selection;
  readonly input: InputController;
  readonly t: Translate;
  /** Where typing starts in a block a tool placed, or one double-clicked. */
  readonly typing: Typing;
  readonly todos: Todos;
  /** Adds connected blocks: a selected shape's or note's + buttons. */
  readonly connector: Connector;
  /** Rich text on the canvas: checklist boxes tick, Ctrl/Cmd + click follows links. */
  readonly richText: RichTextActions;
  /** The spatial index, in step with the current document. */
  index(): SpatialIndex;
  /** The part of the world on screen, or null when the canvas size is not known. */
  visibleWorld(): Box | null;
  /** Shows what a tool is doing in the overlay. */
  show(state: ToolOverlay): void;
  /** The scene: a stroke being drawn shows in its active layer, ink to erase fades in it. */
  readonly view: SceneView;
  /** Opens or closes recall cover `el`; false when it is not one (tape/peek.ts). */
  peek(el: Frozen<Element> | null): boolean;
  /** The selected table's active cell: a press on a cell makes it active. */
  readonly activeCell: ActiveCell;
  /** The selected table's grips, over the row and column under the pointer. */
  readonly grips: TableGrips;
  /** A grip dragged moves its table's row or column. */
  readonly tables: Pick<TableCommands, 'moveTableRow' | 'moveTableColumn'>;
}

/** The tools of one editor, registered with its input, and the one picked. */
export class Toolbox {
  readonly defaults: ToolDefaults = new ToolDefaults();
  readonly #input: InputController;
  readonly #listeners = new Set<(event: ToolChangeEvent) => void>();
  readonly #live: LiveInk;

  constructor(host: ToolboxHost) {
    this.#input = host.input;
    this.#live = new LiveInk(host.view, () => host.store.document);
    for (const tool of this.#make(host)) host.input.register(tool);
    host.input.setTool('select');
  }

  /** The picked tool. */
  get tool(): ToolId {
    return (this.#input.tool ?? 'select') as ToolId;
  }

  /** `setTool`: keeps `options` for what `tool` places next, and picks it. */
  set(tool: ToolId, options?: ToolOptions): void {
    if (!isToolId(tool)) throw new Error(`Unknown tool: ${String(tool)}`);
    this.defaults.apply(tool, options);
    this.pick(tool);
  }

  /** Picks `tool` (a key, or back to select after placing a block); listeners hear of a change. */
  pick(tool: ToolId): void {
    if (this.#input.tool === tool) return;
    this.#input.setTool(tool);
    const event = { tool };
    for (const listener of [...this.#listeners]) listener(event);
  }

  /** The editor's tool methods; api.ts says what each does. */
  commands(): ToolCommands {
    return {
      setTool: (tool: ToolId, options?: ToolOptions) => this.set(tool, options),
      getTool: () => this.tool,
      // The editor's overloads say what each tool returns.
      getToolOptions: (tool: ToolId) => this.defaults.get(tool) as never,
      hasTool: (tool: unknown): tool is ToolId => isToolId(tool),
    };
  }

  on(listener: (event: ToolChangeEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** The editor is going: listeners and the stroke being drawn go too. */
  destroy(): void {
    this.#listeners.clear();
    this.#live.destroy();
  }

  #make(host: ToolboxHost): Tool[] {
    const { store, selection, typing, todos, connector, index, show, grips, tables } = host;
    const defaults = this.defaults;
    const placed = () => this.pick('select');
    // Column border drags on the one selected table.
    const tableHost = { store, selection: () => selection.ids };
    // Row and column grips on the one selected table: drag one to move its row or column.
    const gripHost = {
      ...tableHost,
      show: (drop: TableDrop | null) => show(drop ? { mode: 'reorder', drop } : {}),
      move: ({ id, axis, from, to }: TableMove) =>
        axis === 'row' ? tables.moveTableRow(id, from, to) : tables.moveTableColumn(id, from, to),
    };
    const connectHost = {
      store,
      selection: () => selection.ids,
      index,
      show,
      add: (id: string, side: ConnectSide, at?: Point) => connector.add(id, side, at),
      join: (id: string, to: string) => connector.join(id, to),
    };
    const select = new SelectTool({
      store,
      selection,
      index,
      visibleWorld: () => host.visibleWorld(),
      show,
      // A recall cover peeks open or closes; on a block, typing starts.
      doubleClick: (pointer, el) => {
        if (!host.peek(el)) typing.doubleClick(pointer, el);
      },
      // A selected shape's or note's + button: a click or drag adds a connected block. A
      // selected table's grip moves its row or column; its column border changes a width.
      press: (pointer) =>
        connectPress(connectHost, pointer) ??
        gripDrag(gripHost, pointer) ??
        columnDrag(tableHost, pointer),
      pressCursor: (pointer) =>
        connectCursor(connectHost, pointer) ??
        (gripUnder(tableHost, pointer) ? 'grab' : null) ??
        (columnUnder(tableHost, pointer) ? 'col-resize' : null),
      hover: (pointer) => grips.hover(store.document, selection.ids, pointer?.world ?? null),
      // A press on a table cell makes it the active cell, and shows its grips (for a finger).
      pressed: (pointer, el) => {
        pressCell(host.activeCell, store.document, pointer, el);
        grips.pressed(host.activeCell.cell);
      },
      // A to-do's checkbox or "+ Add task": a press acts at once.
      // A text box's or note's checklist box, or a link with Ctrl/Cmd.
      action: (pointer, el) =>
        el.type === 'todo'
          ? todos.action(el, pointer.world)
          : host.richText.action(el, pointer.world, pointer.mod),
      // A line's ends attach to the block they are dropped on; its bend handle bends it.
      handleDrag: (el, handle, pointer, snapTargets) =>
        lineHandleDrag({ store, index, show }, el, handle, pointer, snapTargets),
      // A text box moved onto ruled paper sits on the rules.
      moveSnap: (els, dx, dy, alt) => moveOnRules(store.document, els, dx, dy, alt),
    });
    // The lasso hands presses on the selection to the select tool: move, scale, turn.
    const lasso = new LassoTool({
      store,
      selection,
      index,
      show,
      grab: (pointer) => select.grab(pointer),
      grabCursor: (pointer) => select.grabCursor(pointer),
    });
    const tools: Tool[] = [select, lasso, new HandTool(host.input)];
    for (const kind of ['text', 'note'] as const) {
      tools.push(
        new PlaceTool(kind, {
          store,
          index,
          show,
          text: () => defaults.text,
          note: () => defaults.note,
          editKey,
          edit: (id, key) => typing.edit(id, key),
          editAt: (pointer, el) => typing.editAt(pointer, el),
          placed,
          spot: (p) => textSpot(store.document, p, defaults.text.style.fontSize),
        }),
      );
    }
    for (const kind of BOX_SHAPES) {
      tools.push(
        new ShapeTool(kind, {
          store,
          defaults: () => defaults.shape,
          made: (id) => {
            selection.set([id], store.document);
            this.pick('select');
          },
        }),
      );
    }
    for (const kind of LINES) {
      tools.push(
        new LineTool(kind, {
          store,
          index,
          show,
          defaults: () => defaults.line,
          made: (id) => {
            selection.set([id], store.document);
            this.pick('select');
          },
        }),
      );
    }
    tools.push(
      new TableTool({
        store,
        show,
        defaults: () => defaults.table,
        editKey,
        edit: (id, key, cell) => typing.edit(id, key, cell),
        placed,
      }),
      new TodoTool({
        store,
        show,
        defaults: () => defaults.todo,
        title: () => host.t('todo.title'),
        editKey,
        editItem: (id, index, key) => todos.edit(id, index, key),
        placed,
      }),
      ...inkTools(host, defaults.drawing, this.#live),
    );
    return tools;
  }
}

// The pen and highlighter draw with the tool strip's settings; the eraser fades what it will take.
function inkTools(host: ToolboxHost, drawing: DrawingDefaults, live: LiveInk): Tool[] {
  const { store, index, view } = host;
  const settings = (tool: InkToolId) => (): Readonly<DrawingSettings> => drawing.get(tool);
  return [
    new InkTool('pen', { store, live, index, settings: settings('pen') }),
    new InkTool('highlighter', { store, live, index, settings: settings('highlighter') }),
    new EraserTool({ store, index, fade: (ids) => view.setFaded(ids) }),
    new TapeTool({ store, settings: () => drawing.get('washi') }),
  ];
}
