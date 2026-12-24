// Typing into a to-do list, one line at a time: the title or one item, through the textarea that
// every block's text uses (text/editing.ts). The keys follow the prototype, where the whole list
// was one textarea with a line per item:
// - Enter starts the next item, with the words after the caret; on the title it starts the first.
//   A paste with line breaks makes an item per line.
// - Enter on an empty item ends the edit (as Esc does); the empty item is then taken out.
// - Backspace at the start of an item joins it to the item above (an empty one is removed);
//   Delete at the end of an item joins the next one to it.
// - Up and Down move between the title and the items.
// All of it is one undo step. Items left empty are removed when the edit ends, and an empty title
// gets the default back.

import type { Element, TodoElement } from '../model';
import type { Frozen } from '../store';
import type { EditFrame, EditKey, EditMove, EditTarget } from '../text/edit-target';
import { layoutText } from '../text/layout';
import { todoLayout } from './layout';
import { todoInk, todoPart } from './render';

/** A line of a to-do list: its title, or the item at an index. */
export type TodoField = 'title' | number;

export interface TodoLineOptions {
  /** What an emptied title becomes when the edit ends. Default: it stays empty. */
  title?: string;
  /**
   * For an item that was just added for this edit, under its undo key ("+ Add task"): how many
   * items the list has with it. Left empty, it is taken out again, and nothing else is tidied, so
   * that no undo step is left. When the number is another one by then, the item is gone already
   * (undone), and the list stays as it is.
   */
  added?: number;
}

const isTodo = (el: Frozen<Element> | Element): el is TodoElement => el.type === 'todo';

/** How typing reads, places and stores line `field` of a to-do list. */
export function todoLineTarget(field: TodoField, options: TodoLineOptions = {}): EditTarget {
  const { title = '', added } = options;
  // Where the edit goes on: another line of the same list, in the same undo step.
  const go = (next: TodoField, caret?: number, change?: EditMove['change']): EditMove => ({
    target: todoLineTarget(next, { title }),
    sameStep: true,
    caret,
    change,
  });
  const textOf = (el: Frozen<TodoElement>, at: TodoField) =>
    at === 'title' ? el.title : (el.items[at]?.text ?? '');
  const frame = (el: Frozen<Element>): EditFrame => {
    const todo = el as Frozen<TodoElement>;
    const L = todoLayout(todo);
    if (field === 'title') {
      return {
        x: todo.x + L.pad,
        y: todo.y + L.titleTop,
        width: L.inner,
        style: { ...todo.style, fontSize: L.titleStyle.fontSize, align: 'left' },
        wrap: true,
      };
    }
    return {
      x: todo.x + L.pad + L.indent,
      y: todo.y + (L.items[field]?.top ?? L.itemsTop),
      width: Math.max(10, L.inner - L.indent),
      style: { ...todo.style, align: 'left' },
      wrap: true,
    };
  };

  return {
    part: todoPart(field),
    accepts: (el) =>
      isTodo(el) &&
      (field === 'title' || (Number.isInteger(field) && field >= 0 && field < el.items.length)),
    label: (t) =>
      field === 'title' ? t('todo.titleLabel') : t('todo.itemLabel', { number: field + 1 }),
    read(el) {
      const text = isTodo(el) ? textOf(el, field) : '';
      return { text, plain: text };
    },
    write(el, value) {
      if (!isTodo(el)) return;
      if (field === 'title') el.title = value;
      else if (el.items[field]) el.items[field] = { ...el.items[field], text: value };
    },
    frame,
    ink: (el, palette) => todoInk(el as Frozen<TodoElement>, palette),
    end(el) {
      if (!isTodo(el)) return null;
      if (added !== undefined && field !== 'title' && !el.items[field]?.text.trim()) {
        if (el.items.length !== added) return null;
        return (draft) => {
          if (isTodo(draft)) draft.items.splice(field, 1);
        };
      }
      return (draft) => {
        if (!isTodo(draft)) return;
        draft.items = draft.items.filter((item) => item.text.trim() !== '');
        if (!draft.title.trim() && title) draft.title = title;
      };
    },

    // Enter, or a paste: the first line stays here, each other line is a new item after this one,
    // and typing goes on in the last, where the caret was.
    lineBreak(el, value, caret) {
      if (!isTodo(el)) return null;
      const lines = value.replace(/\r/g, '').split('\n');
      const first = field === 'title' ? 0 : field + 1;
      const lastStart = value.lastIndexOf('\n', Math.max(0, caret - 1)) + 1;
      return go(first + lines.length - 2, Math.max(0, caret - lastStart), (draft) =>
        draft.updateElement(el.id, (copy) => {
          if (!isTodo(copy)) return;
          if (field === 'title') copy.title = lines[0] as string;
          else if (copy.items[field]) copy.items[field].text = lines[0] as string;
          const rest = lines.slice(1).map((text) => ({ text, done: false }));
          copy.items.splice(first, 0, ...rest);
        }),
      );
    },

    key(el, key: EditKey) {
      if (!isTodo(el)) return null;
      const { value, start } = key;
      const collapsed = start === key.end;
      const items = el.items;
      switch (key.key) {
        // An empty item ends the list, as Enter on an empty list line ends a list. Otherwise the
        // line break is typed, and `lineBreak` starts the next item.
        case 'Enter':
          return field !== 'title' && !key.shiftKey && value.trim() === '' ? 'end' : null;
        case 'Backspace': {
          if (field === 'title' || !collapsed || start !== 0) return null;
          if (field === 0 && value !== '') return null;
          const above = textOf(el, field === 0 ? 'title' : field - 1);
          return go(field === 0 ? 'title' : field - 1, above.length, (draft) =>
            draft.updateElement(el.id, (copy) => {
              if (!isTodo(copy)) return;
              const prev = copy.items[field - 1];
              if (prev) prev.text = above + value;
              copy.items.splice(field, 1);
            }),
          );
        }
        case 'Delete': {
          const below = field === 'title' ? undefined : items[field + 1];
          if (field === 'title' || !below || !collapsed || start !== value.length) return null;
          return go(field, value.length, (draft) =>
            draft.updateElement(el.id, (copy) => {
              if (!isTodo(copy) || !copy.items[field]) return;
              copy.items[field].text = value + below.text;
              copy.items.splice(field + 1, 1);
            }),
          );
        }
        case 'ArrowUp':
        case 'ArrowDown': {
          if (key.shiftKey || !collapsed) return null;
          const up = key.key === 'ArrowUp';
          const next = up ? lineAbove(field) : lineBelow(field, items.length);
          // Only from the first line up, or the last line down: within a wrapped line the caret
          // moves as usual.
          if (next === null || !onEdgeLine(frame(el), value, start, up)) return null;
          const text = textOf(el, next);
          return go(next, up ? text.length : Math.min(start, text.length));
        }
        default:
          return null;
      }
    },
  };
}

const lineAbove = (field: TodoField): TodoField | null =>
  field === 'title' ? null : field === 0 ? 'title' : field - 1;

const lineBelow = (field: TodoField, count: number): TodoField | null => {
  const next = field === 'title' ? 0 : field + 1;
  return next < count ? next : null;
};

// Whether the caret is on the first (or last) line that `value` wraps into.
function onEdgeLine(frame: EditFrame, value: string, caret: number, first: boolean): boolean {
  const lines = layoutText(value, frame.style, frame.width).lines;
  if (lines.length <= 1) return true;
  if (first) return caret <= (lines[0]?.text.length ?? 0);
  return caret >= value.length - (lines.at(-1)?.text.length ?? 0);
}
