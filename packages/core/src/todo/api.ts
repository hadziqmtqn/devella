// To-do lists in the editor: the public commands (the context menu, bubble and panel of later
// issues call these) and where typing starts. What presses on a card do is in gestures.ts.

import type { Translate } from '../i18n';
import type { TodoElement } from '../model';
import type { Point } from '../model/geometry';
import { elementsById } from '../selection/hit';
import type { DocumentStore, Draft, Frozen } from '../store';
import type { EditTarget } from '../text/edit-target';
import { editKey } from '../text/editing';
import {
  checkAllTodoItems,
  insertTodoItem,
  removeDoneTodoItems,
  removeTodoItem,
  setTodoTitle,
  styleTodos,
  type TodoItem,
  type TodoStyle,
  toggleTodoItem,
  updateTodoItem,
} from './commands';
import { type TodoField, todoLineTarget } from './editing';
import { type BlockAction, type TodoGestureHost, todoAction, todoLineAt } from './gestures';

/** The editor's to-do commands. Each change is one undo step. */
export interface TodoCommands {
  /**
   * Adds an item to to-do list `id`, at `index` (default: the end). With `edit`, typing starts in
   * it, as "+ Add task" does; left empty, it is taken out again and leaves no undo step. Returns
   * the item's index, or -1 when `id` is not a to-do list (or, with `edit`, a locked one).
   */
  addTodoItem(
    id: string,
    options?: { text?: string; done?: boolean; index?: number; edit?: boolean },
  ): number;
  /** Changes item `index`'s text or check. */
  setTodoItem(id: string, index: number, change: Partial<TodoItem>): boolean;
  /** Checks an open item, or opens a checked one, as a click on its box does. */
  toggleTodoItem(id: string, index: number): boolean;
  removeTodoItem(id: string, index: number): boolean;
  /** Checks every item ("Check all"), or with `done` false opens every item ("Uncheck all"). */
  checkAllTodoItems(id: string, done?: boolean): boolean;
  /** Takes the checked items out ("Remove completed tasks"). */
  removeDoneTodoItems(id: string): boolean;
  setTodoTitle(id: string, title: string): boolean;
  /**
   * The card colour, check style or text highlight of to-do lists (default: the selected ones);
   * the check style also of text boxes' and sticky notes' checklists among them.
   */
  setTodoStyle(style: TodoStyle, ids?: Iterable<string>): boolean;
}

export interface TodoHost {
  readonly store: DocumentStore;
  readonly t: Translate;
  /** The selected ids. */
  selection(): readonly string[];
  /** The id of the block being typed in, or null. */
  editing(): string | null;
  /** Ends the edit in progress, if any. */
  commit(): void;
  /** Selects block `id` and starts typing into `target`. False when it can't be typed in. */
  startEdit(id: string, target: EditTarget, key?: string): boolean;
}

export class Todos {
  readonly #host: TodoHost;
  readonly commands: TodoCommands;
  readonly #gestures: TodoGestureHost;

  constructor(host: TodoHost) {
    this.#host = host;
    this.commands = this.#commands();
    this.#gestures = {
      t: host.t,
      toggle: (id, index) =>
        host.store.change((draft) => toggleTodoItem(draft, id, index), { origin: 'user' }),
      add: (id) => this.#add(id, {}, true, 'user'),
    };
  }

  /**
   * Starts typing into a line of to-do list `id`: `field` (default: the last item, or the title
   * when there is none), as Enter on a selected list does. `key` is the undo key the list (or the
   * line, with `added`) was just made under. False when there is no such list or line.
   */
  edit(id: string, field?: TodoField, key?: string, added = false): boolean {
    const host = this.#host;
    // An edit in progress ends first: it may take empty items out, which moves the others up.
    host.commit();
    const el = this.#todo(id);
    if (!el || el.locked) return false;
    const line = field ?? (el.items.length > 0 ? el.items.length - 1 : 'title');
    if (line !== 'title' && !(Number.isInteger(line) && line >= 0 && line < el.items.length)) {
      return false;
    }
    const options = { title: host.t('todo.title'), added: added ? el.items.length : undefined };
    return host.startEdit(id, todoLineTarget(line, options), key);
  }

  /** The line of `el` under world point `at`, for a double-click: undefined off its text. */
  lineAt(el: Frozen<TodoElement>, at: Point): TodoField | undefined {
    return todoLineAt(this.#host.store.document, el, at);
  }

  /** What a press at world point `at` on `el` does at once (a checkbox, "+ Add task"), or null. */
  action(el: Frozen<TodoElement>, at: Point): BlockAction | null {
    return todoAction(this.#gestures, this.#host.store.document, el, at);
  }

  /** A press at world point `at` on `el` that ticks a checkbox, or null (reading mode). */
  checkAction(el: Frozen<TodoElement>, at: Point): BlockAction | null {
    return todoAction(this.#gestures, this.#host.store.document, el, at, true);
  }

  #todo(id: string): Frozen<TodoElement> | undefined {
    const el = elementsById(this.#host.store.document).get(id);
    return el?.type === 'todo' ? el : undefined;
  }

  // Adds an item; with `edit`, under a new undo key that the typing then shares.
  #add(id: string, item: Partial<TodoItem>, edit: boolean, origin: 'user' | 'api', index?: number) {
    const host = this.#host;
    if (edit) host.commit();
    const el = this.#todo(id);
    if (!el || (edit && el.locked)) return -1;
    const key = edit ? editKey() : undefined;
    let at = -1;
    host.store.change(
      (draft) => {
        at = insertTodoItem(draft, id, item, index);
      },
      { origin, key },
    );
    if (edit && at >= 0) this.edit(id, at, key, !item.text);
    return at;
  }

  #commands(): TodoCommands {
    const host = this.#host;
    // One store change: one undo step. Typing in the same list ends first, so indexes hold.
    const run = <T>(id: string | null, command: (draft: Draft) => T, fallback: T): T => {
      if (id !== null && host.editing() === id) host.commit();
      let result = fallback;
      host.store.change(
        (draft) => {
          result = command(draft);
        },
        { origin: 'api' },
      );
      return result;
    };
    return {
      addTodoItem: (id, options = {}) => {
        const { text, done, index, edit } = options;
        if (!edit && host.editing() === id) host.commit();
        return this.#add(id, { text, done }, edit === true, 'api', index);
      },
      setTodoItem: (id, index, change) =>
        run(id, (draft) => updateTodoItem(draft, id, index, change ?? {}), false),
      toggleTodoItem: (id, index) => run(id, (draft) => toggleTodoItem(draft, id, index), false),
      removeTodoItem: (id, index) => run(id, (draft) => removeTodoItem(draft, id, index), false),
      checkAllTodoItems: (id, done = true) =>
        run(id, (draft) => checkAllTodoItems(draft, id, done !== false), false),
      removeDoneTodoItems: (id) => run(id, (draft) => removeDoneTodoItems(draft, id), false),
      setTodoTitle: (id, title) => run(id, (draft) => setTodoTitle(draft, id, title), false),
      // A new colour or check style moves no line, so typing can go on.
      setTodoStyle: (style, ids) =>
        run(null, (draft) => styleTodos(draft, [...(ids ?? host.selection())], style ?? {}), false),
    };
  }
}
