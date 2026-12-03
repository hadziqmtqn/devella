// Adding a block at a point without its tool: what "Insert here" in the context menu does. The
// block is made as a click with its tool makes it, selected, and typing starts in it; the block
// and what is typed in it are one undo step.

import type { Translate } from '../i18n';
import type { Point } from '../model/geometry';
import type { DocumentStore } from '../store';
import { addTable } from '../table/commands';
import { addNote, addTextBlock } from '../text/commands';
import { editKey } from '../text/editing';
import type { Typing } from '../text/typing';
import type { Todos } from '../todo/api';
import { addTodo, insertTodoItem } from '../todo/commands';
import type { ToolDefaults } from '../tools';

/** The blocks `addBlock` makes. */
export type InsertKind = 'text' | 'note' | 'todo' | 'table';

const KINDS: readonly unknown[] = ['text', 'note', 'todo', 'table'];

/** Whether `kind` is an `InsertKind`. */
export function isInsertKind(kind: unknown): kind is InsertKind {
  return KINDS.includes(kind);
}

/** Insert commands on the editor. */
export interface InsertCommands {
  /**
   * Adds an empty text box, sticky note, to-do list (with one empty item) or table at world point
   * `at`, on the page under it or on the canvas, as a click with that tool does, in the tool's
   * current style. The block is selected and typing starts in it: a text box left empty is taken
   * out again. Returns its id, or null for an unknown kind or point.
   */
  addBlock(kind: InsertKind, at: Point): string | null;
}

export interface InsertHost {
  readonly store: DocumentStore;
  readonly t: Translate;
  readonly typing: Typing;
  readonly todos: Todos;
  /** What each tool's next block looks like. */
  defaults(): ToolDefaults;
  /** Ends the edit in progress, if any. */
  commit(): void;
}

/** The insert commands for an editor. */
export function createInsertCommands(host: InsertHost): InsertCommands {
  return {
    addBlock(kind, at) {
      if (!isInsertKind(kind) || !Number.isFinite(at?.x) || !Number.isFinite(at?.y)) return null;
      host.commit();
      const point = { x: at.x, y: at.y };
      const key = editKey();
      let id = '';
      host.store.change(
        (draft) => {
          const defaults = host.defaults();
          if (kind === 'text') id = addTextBlock(draft, { point }, defaults.text);
          else if (kind === 'note') id = addNote(draft, { point }, defaults.note);
          else if (kind === 'table') id = addTable(draft, { point }, defaults.table);
          else {
            id = addTodo(draft, { point }, defaults.todo, host.t('todo.title'));
            insertTodoItem(draft, id);
          }
        },
        { origin: 'api', key },
      );
      if (kind === 'todo') host.todos.edit(id, 0, key);
      else host.typing.edit(id, key, kind === 'table' ? { row: 0, col: 0 } : undefined);
      return id;
    },
  };
}
