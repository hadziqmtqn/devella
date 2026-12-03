// The editor's tools, and what the blocks they place look like. `setTool(tool, options)` merges
// the options into that tool's defaults, which are kept for the next time. Each feature merges its
// own options (text/tool.ts, shapes/commands.ts, table/tool.ts, todo/tool.ts), ignoring values of
// the wrong type, so a bad option can't make a document that fails to load.

import { DEFAULT_SHAPE, type ShapeDefaults, shapeDefaults } from './shapes/commands';
import { isBoxShapeKind } from './shapes/geometry';
import type { BoxShapeKind } from './shapes/paths';
import type { ShapeToolOptions } from './shapes/tool';
import { DEFAULT_TABLE, type TableDefaults } from './table/commands';
import { type TableToolOptions, tableDefaults } from './table/tool';
import { DEFAULT_NOTE, DEFAULT_TEXT, type NoteDefaults, type TextDefaults } from './text/commands';
import {
  type NoteToolOptions,
  noteDefaults,
  type TextToolOptions,
  textDefaults,
} from './text/tool';
import { DEFAULT_TODO, type TodoDefaults } from './todo/commands';
import { type TodoToolOptions, todoDefaults } from './todo/tool';

/** The tools this build has. */
export type ToolId = 'select' | 'text' | 'note' | BoxShapeKind | 'table' | 'todo';

/** The options any tool takes. */
export type ToolOptions =
  | TextToolOptions
  | NoteToolOptions
  | ShapeToolOptions
  | TableToolOptions
  | TodoToolOptions;

const TOOLS: readonly unknown[] = ['select', 'text', 'note', 'table', 'todo'];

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
  table: TableDefaults = DEFAULT_TABLE;
  todo: TodoDefaults = DEFAULT_TODO;

  /** Merges the options of `setTool(tool, options)` into `tool`'s defaults. */
  apply(tool: ToolId, options: ToolOptions | undefined): void {
    if (!options) return;
    if (tool === 'todo') this.todo = todoDefaults(this.todo, options as TodoToolOptions);
    if (tool === 'text') this.text = textDefaults(this.text, options as TextToolOptions);
    if (tool === 'note') this.note = noteDefaults(this.note, options as NoteToolOptions);
    if (isBoxShapeKind(tool)) this.shape = shapeDefaults(this.shape, options as ShapeToolOptions);
    if (tool === 'table') this.table = tableDefaults(this.table, options as TableToolOptions);
  }
}
