// To-do lists in the editor: the public commands (the context menu, bubble and panel of later
// issues call these), what a press on a checkbox or on "+ Add task" does, and where typing starts.

import type { Translate } from '../i18n';
import type { CheckStyle, TodoElement } from '../model';
import { type Point, toLocal } from '../model/geometry';
import { elementsById, originOf } from '../selection/hit';
import type { DocumentStore, Draft, Frozen } from '../store';
import { type EditTarget, editKey } from '../text/editing';
import { layoutText } from '../text/layout';
import {
  checkAllTodoItems,
  insertTodoItem,
  removeDoneTodoItems,
  removeTodoItem,
  setTodoTitle,
  styleTodos,
  type TodoDefaults,
  type TodoItem,
  type TodoStyle,
  toggleTodoItem,
  updateTodoItem,
} from './commands';
import { type TodoField, TodoTarget } from './editing';
import { todoLayout, todoPartAt } from './layout';

/** Screen px around a checkbox that still hits it. */
const HIT_PX = 4;

/** Defaults for new to-do lists, as `setTool('todo', options)`. */
export interface TodoToolOptions {
  /** Card colour: one of `TODO_COLORS` (default white) or any hex. */
  color?: string;
  /** Round (`bullet`, the default) or square (`box`) checkboxes. */
  checkStyle?: CheckStyle;
  /** Font family, for example 'Patrick Hand' (the default) or 'Caveat'. */
  font?: string;
  /** Item text size, px (the title is 1.25 times it). Default 24. */
  fontSize?: number;
  /** Text colour: hex, or 'auto' (the default: dark on a light card, light on a dark one). */
  ink?: string;
  lineHeight?: number;
}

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
  /** The card colour or check style of to-do lists (default: the selected ones). */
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
  /** Selects the target's block and starts typing into it. False when it can't be typed in. */
  startEdit(target: EditTarget, key?: string): boolean;
}

/** What a press on part of a block does at once, instead of selecting it. */
export interface BlockAction {
  cursor: string;
  run(): void;
}

export class Todos {
  readonly #host: TodoHost;
  readonly commands: TodoCommands;

  constructor(host: TodoHost) {
    this.#host = host;
    this.commands = this.#commands();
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
    const title = host.t('todo.title');
    return host.startEdit(new TodoTarget(id, line, { title, added }), key);
  }

  /** The line of `el` under world point `at`, for a double-click: undefined off its text. */
  fieldAt(el: Frozen<TodoElement>, at: Point): TodoField | undefined {
    const doc = this.#host.store.document;
    const part = todoPartAt(el, toLocal(el, originOf(doc, el), at), 0, 0);
    if (part?.kind === 'title') return 'title';
    if (part?.kind === 'item' || part?.kind === 'check') return part.index;
    return undefined;
  }

  /**
   * What a press at world point `at` on to-do list `el` does: on a checkbox it checks or opens
   * the item (one undo step), on "+ Add task" it adds an item and types into it. Null elsewhere,
   * and on a locked list.
   */
  action(el: Frozen<TodoElement>, at: Point): BlockAction | null {
    if (el.locked) return null;
    const { store, t } = this.#host;
    const doc = store.document;
    const L = todoLayout(el);
    const addWidth = layoutText(t('todo.addItem'), L.footStyle, null).width;
    const local = toLocal(el, originOf(doc, el), at);
    const part = todoPartAt(el, local, HIT_PX / doc.viewport.zoom, addWidth);
    if (part?.kind === 'check') {
      const { index } = part;
      return {
        cursor: 'pointer',
        run: () => store.change((draft) => toggleTodoItem(draft, el.id, index), { origin: 'user' }),
      };
    }
    if (part?.kind === 'add') {
      return { cursor: 'pointer', run: () => this.#add(el.id, {}, true, 'user') };
    }
    return null;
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

/** Options from `setTool('todo', …)` merged into what new lists look like; bad values are ignored. */
export function todoDefaults(base: TodoDefaults, o: TodoToolOptions): TodoDefaults {
  const style = { ...base.style };
  if (typeof o.font === 'string' && o.font) style.font = o.font;
  if (positive(o.fontSize)) style.fontSize = o.fontSize;
  if (typeof o.ink === 'string' && o.ink) style.color = o.ink;
  if (positive(o.lineHeight)) style.lineHeight = o.lineHeight;
  return {
    style,
    color: typeof o.color === 'string' && o.color ? o.color : base.color,
    checkStyle:
      o.checkStyle === 'bullet' || o.checkStyle === 'box' ? o.checkStyle : base.checkStyle,
  };
}

const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
