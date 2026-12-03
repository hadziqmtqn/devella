// Typing into a to-do list, one line at a time: the title or one item, in the textarea that text
// boxes use (text/editing.ts). The keys follow the prototype, where the whole list was one
// textarea with a line per item:
// - Enter starts the next item, with the words after the caret; on the title it starts the first.
//   A paste with line breaks makes an item per line.
// - Enter on an empty item ends the edit (as Esc does); the empty item is then taken out.
// - Backspace at the start of an item joins it to the item above (an empty one is removed);
//   Delete at the end of an item joins the next one to it.
// - Up and Down move between the title and the items.
// Items left empty are removed when the edit ends, and an empty title gets the default back.

import type { Translate } from '../i18n';
import type { Element, TodoElement } from '../model';
import { elementsById } from '../selection/hit';
import type { Draft, Frozen } from '../store';
import type { EditContext, EditFrame, EditTarget } from '../text/editing';
import { layoutText } from '../text/layout';
import { insertTodoItem, removeTodoItem, setTodoTitle, tidyTodo, updateTodoItem } from './commands';
import { todoLayout } from './layout';
import { todoInk } from './render';

/** A line of a to-do list: its title, or the item at an index. */
export type TodoField = 'title' | number;

export interface TodoTargetOptions {
  /** What an emptied title becomes when the edit ends. */
  title: string;
  /**
   * The item the edit starts in was just added for it (under the edit's undo key), to an existing
   * list: if nothing is typed, the edit leaves no undo step behind.
   */
  added?: boolean;
}

export class TodoTarget implements EditTarget {
  readonly id: string;
  #field: TodoField;
  readonly #title: string;
  readonly #added: boolean;
  #typed = false;

  constructor(id: string, field: TodoField, options: TodoTargetOptions) {
    this.id = id;
    this.#field = field;
    this.#title = options.title;
    this.#added = options.added === true;
  }

  /** The line being typed into. */
  get field(): TodoField {
    return this.#field;
  }

  label(t: Translate): string {
    return this.#field === 'title'
      ? t('todo.titleLabel')
      : t('todo.itemLabel', { number: this.#field + 1 });
  }

  read(el: Frozen<Element>): string | null {
    if (el.type !== 'todo') return null;
    if (this.#field === 'title') return el.title;
    return el.items[this.#field]?.text ?? null;
  }

  frame(el: Frozen<Element>, _value: string): EditFrame {
    const todo = el as Frozen<TodoElement>;
    const L = todoLayout(todo);
    const common = { wrap: true, ink: todoInk(todo), background: todo.color };
    if (this.#field === 'title') {
      return {
        ...common,
        x: todo.x + L.pad,
        y: todo.y + L.titleTop,
        width: L.inner,
        style: { ...L.titleStyle, align: 'left' },
      };
    }
    const item = L.items[this.#field];
    return {
      ...common,
      x: todo.x + L.pad + L.indent,
      y: todo.y + (item?.top ?? L.itemsTop),
      width: Math.max(10, L.inner - L.indent),
      style: { ...L.itemStyle, align: 'left' },
    };
  }

  input(edit: EditContext): void {
    this.#typed = true;
    const { area } = edit;
    const value = area.value.replace(/\r/g, '');
    if (!value.includes('\n')) {
      edit.change((draft) => this.#write(draft, value));
      return;
    }
    // A line break (Enter, or a paste): the first line stays here, each other line is a new item
    // after this one, and typing goes on in the last, where the caret was.
    const lines = value.split('\n');
    const caret = area.selectionStart ?? value.length;
    const lastStart = value.lastIndexOf('\n', Math.max(0, caret - 1)) + 1;
    const first = this.#field === 'title' ? 0 : this.#field + 1;
    edit.change((draft) => {
      this.#write(draft, lines[0] as string);
      lines.slice(1).forEach((text, i) => {
        insertTodoItem(draft, this.id, { text }, first + i);
      });
    });
    this.#field = first + lines.length - 2;
    edit.show(lines.at(-1) as string, Math.max(0, caret - lastStart));
  }

  key(event: KeyboardEvent, edit: EditContext): boolean {
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    const { area } = edit;
    const value = area.value;
    const start = area.selectionStart ?? value.length;
    const collapsed = start === (area.selectionEnd ?? start);
    const field = this.#field;
    const el = this.#todo(edit);
    if (!el) return false;
    const items = el.items;
    const handled = () => {
      event.preventDefault();
      return true;
    };

    switch (event.key) {
      case 'Enter':
        // An empty item ends the list, as Enter on an empty list line ends a list.
        if (field !== 'title' && value.trim() === '') {
          handled();
          edit.end();
          return true;
        }
        return false; // the newline is typed, and `input` starts the next item
      case 'Backspace': {
        if (field === 'title' || !collapsed || start !== 0) return false;
        if (field === 0 && value !== '') return false;
        this.#typed = true;
        const above = field === 0 ? el.title : (items[field - 1]?.text ?? '');
        edit.change((draft) => {
          if (field > 0) updateTodoItem(draft, this.id, field - 1, { text: above + value });
          removeTodoItem(draft, this.id, field);
        });
        this.#field = field === 0 ? 'title' : field - 1;
        edit.show(field === 0 ? above : above + value, above.length);
        return handled();
      }
      case 'Delete': {
        if (field === 'title' || !collapsed || start !== value.length) return false;
        const below = items[field + 1];
        if (!below) return false;
        this.#typed = true;
        edit.change((draft) => {
          updateTodoItem(draft, this.id, field, { text: value + below.text });
          removeTodoItem(draft, this.id, field + 1);
        });
        edit.show(value + below.text, value.length);
        return handled();
      }
      case 'ArrowUp':
      case 'ArrowDown': {
        if (event.shiftKey || !collapsed) return false;
        const up = event.key === 'ArrowUp';
        const next: TodoField | null = up
          ? field === 'title'
            ? null
            : field === 0
              ? 'title'
              : field - 1
          : field === 'title'
            ? items.length > 0
              ? 0
              : null
            : field + 1 < items.length
              ? field + 1
              : null;
        // Only from the first line up, or the last line down: within a wrapped item the caret
        // moves line by line as usual.
        if (next === null || !this.#onEdgeLine(edit, value, start, up)) return false;
        this.#field = next;
        const text = next === 'title' ? el.title : (items[next]?.text ?? '');
        edit.show(text, Math.min(text.length, up ? text.length : start));
        return handled();
      }
      default:
        return false;
    }
  }

  finish(edit: EditContext): boolean {
    // Only an item added for this edit, and nothing typed: as if the edit never happened.
    if (this.#added && !this.#typed && edit.store.discard(edit.key, 'user')) return true;
    edit.change((draft) => tidyTodo(draft, this.id, this.#title));
    return true;
  }

  #write(draft: Draft, text: string): void {
    if (this.#field === 'title') setTodoTitle(draft, this.id, text);
    else updateTodoItem(draft, this.id, this.#field, { text });
  }

  #todo(edit: EditContext): Frozen<TodoElement> | null {
    const el = elementsById(edit.store.document).get(this.id);
    return el?.type === 'todo' ? el : null;
  }

  // Whether the caret is on the first (or last) line the text wraps into.
  #onEdgeLine(edit: EditContext, value: string, caret: number, first: boolean): boolean {
    const el = this.#todo(edit);
    if (!el) return true;
    const { width, style } = this.frame(el, value);
    const lines = layoutText(value, style, width).lines;
    if (lines.length <= 1) return true;
    if (first) return caret <= (lines[0]?.text.length ?? 0);
    return caret >= value.length - (lines.at(-1)?.text.length ?? 0);
  }
}
