// Making and changing to-do lists: Draft functions, so each runs inside a store change and is
// part of one undo step.

import { newId } from '../model/create';
import type { CheckStyle, TextStyle, TodoElement } from '../model/types';
import { sheetOrigins } from '../pages';
import { maxZ, sheetAt } from '../selection/commands';
import type { Draft } from '../store';
import { DEFAULT_TEXT_STYLE, NOTE_COLORS } from '../text/blocks';
import type { Placement } from '../text/commands';
import { TODO_MIN_WIDTH } from './layout';

/** Card colours: white, then the sticky note pastels (the prototype's to-do palette). */
export const TODO_COLORS: Readonly<Record<string, string>> = Object.freeze({
  white: '#ffffff',
  ...NOTE_COLORS,
});

/** One line of a to-do list. */
export type TodoItem = TodoElement['items'][number];

/** What a new to-do list looks like. */
export interface TodoDefaults {
  style: TextStyle;
  /** Card colour, one of TODO_COLORS or any colour. */
  color: string;
  checkStyle: CheckStyle;
}

export const DEFAULT_TODO: Readonly<TodoDefaults> = Object.freeze({
  style: DEFAULT_TEXT_STYLE,
  color: TODO_COLORS.white as string,
  checkStyle: 'bullet',
});

/** A to-do list made with a click, px wide (the prototype's size). */
const CLICK_WIDTH = 280;

/**
 * Adds a to-do list titled `title`, without items, on top of the sheet under `at.point` (or on
 * the canvas): a click puts a 280 px wide card's corner just up and left of it, a drag makes one
 * as wide as the drag (at least 180 px). Returns its id.
 */
export function addTodo(
  draft: Draft,
  at: Placement,
  defaults: TodoDefaults,
  title: string,
): string {
  const doc = draft.document;
  const sheet = sheetAt(doc, at.point);
  const o = sheet ? (sheetOrigins(doc).get(sheet.id) ?? sheet) : { x: 0, y: 0 };
  const parentId = sheet?.id ?? null;
  const { point, to } = at;
  const id = newId('el');
  const el: TodoElement = {
    id,
    type: 'todo',
    parentId,
    x: (to ? Math.min(point.x, to.x) : point.x - 20) - o.x,
    y: (to ? Math.min(point.y, to.y) : point.y - 20) - o.y,
    rotation: 0,
    z: maxZ(doc.elements, parentId) + 1,
    locked: false,
    title,
    items: [],
    width: to ? Math.max(TODO_MIN_WIDTH, Math.abs(to.x - point.x)) : CLICK_WIDTH,
    color: defaults.color,
    style: structuredClone(defaults.style) as TextStyle,
    checkStyle: defaults.checkStyle,
  };
  draft.addElement(el);
  return id;
}

// Edits to-do `id` in the draft; false when it is not a to-do list or `edit` changes nothing.
function editTodo(
  draft: Draft,
  id: string,
  edit: (el: TodoElement) => boolean | undefined,
): boolean {
  let changed = false;
  draft.updateElement(id, (el) => {
    if (el.type === 'todo') changed = edit(el) !== false;
  });
  return changed;
}

const isIndex = (items: readonly unknown[], index: unknown): index is number =>
  Number.isInteger(index) && (index as number) >= 0 && (index as number) < items.length;

/**
 * Puts an item into to-do `id` at `index` (clamped to the list; default the end). Returns where
 * it went, or -1 when `id` is not a to-do list.
 */
export function insertTodoItem(
  draft: Draft,
  id: string,
  item: Partial<TodoItem> = {},
  index?: number,
): number {
  let at = -1;
  editTodo(draft, id, (el) => {
    at = Number.isInteger(index)
      ? Math.max(0, Math.min(el.items.length, index as number))
      : el.items.length;
    el.items.splice(at, 0, {
      text: typeof item.text === 'string' ? item.text : '',
      done: item.done === true,
    });
    return true;
  });
  return at;
}

/** Changes item `index`'s text or check. False when there is no such item or nothing changes. */
export function updateTodoItem(
  draft: Draft,
  id: string,
  index: number,
  change: Partial<TodoItem>,
): boolean {
  return editTodo(draft, id, (el) => {
    const item = isIndex(el.items, index) ? el.items[index] : undefined;
    if (!item) return false;
    const text = typeof change.text === 'string' ? change.text : item.text;
    const done = typeof change.done === 'boolean' ? change.done : item.done;
    if (text === item.text && done === item.done) return false;
    el.items[index] = { text, done };
    return true;
  });
}

/** Checks item `index` when it is open, opens it when it is checked. */
export function toggleTodoItem(draft: Draft, id: string, index: number): boolean {
  const el = draft.element(id);
  const item = el?.type === 'todo' && isIndex(el.items, index) ? el.items[index] : undefined;
  return item !== undefined && updateTodoItem(draft, id, index, { done: !item.done });
}

/** Takes item `index` out of the list. */
export function removeTodoItem(draft: Draft, id: string, index: number): boolean {
  return editTodo(draft, id, (el) => {
    if (!isIndex(el.items, index)) return false;
    el.items.splice(index, 1);
    return true;
  });
}

/** Checks every item, or with `done` false opens every item. */
export function checkAllTodoItems(draft: Draft, id: string, done: boolean): boolean {
  return editTodo(draft, id, (el) => {
    if (el.items.every((item) => item.done === done)) return false;
    el.items = el.items.map((item) => ({ ...item, done }));
    return true;
  });
}

/** Takes the checked items out. */
export function removeDoneTodoItems(draft: Draft, id: string): boolean {
  return editTodo(draft, id, (el) => {
    const open = el.items.filter((item) => !item.done);
    if (open.length === el.items.length) return false;
    el.items = open;
    return true;
  });
}

export function setTodoTitle(draft: Draft, id: string, title: string): boolean {
  return editTodo(draft, id, (el) => {
    if (typeof title !== 'string' || el.title === title) return false;
    el.title = title;
    return true;
  });
}

const HEX = /^#[0-9a-f]{6}$/i;

/** What `setTodoStyle` changes. */
export interface TodoStyle {
  /** Card colour: one of TODO_COLORS or any colour. */
  color?: string;
  /** Round (`bullet`) or square (`box`) checkboxes. */
  checkStyle?: CheckStyle;
  /** A highlight behind all the list's text (`#rrggbb`), or null for none. */
  highlight?: string | null;
}

/**
 * Sets the card colour or check style of the to-do lists among `ids`, and the check style of the
 * text boxes and sticky notes among them. True when any changed.
 */
export function styleTodos(draft: Draft, ids: Iterable<string>, style: TodoStyle): boolean {
  const color = typeof style.color === 'string' && style.color ? style.color : undefined;
  const checkStyle =
    style.checkStyle === 'bullet' || style.checkStyle === 'box' ? style.checkStyle : undefined;
  const highlight =
    style.highlight === null || (typeof style.highlight === 'string' && HEX.test(style.highlight))
      ? style.highlight
      : undefined;
  let changed = false;
  for (const id of ids) {
    const block = draft.element(id);
    // A text box's or note's checklist takes the check style too (the panel's Check style).
    if ((block?.type === 'text' || block?.type === 'note') && checkStyle) {
      if ((block.checkStyle ?? 'bullet') === checkStyle) continue;
      draft.updateElement(id, (el) => {
        if (el.type === 'text' || el.type === 'note') el.checkStyle = checkStyle;
      });
      changed = true;
      continue;
    }
    changed =
      editTodo(draft, id, (el) => {
        const look = () => `${el.color} ${el.checkStyle ?? 'bullet'} ${el.style.highlight ?? ''}`;
        const before = look();
        if (color) el.color = color;
        if (checkStyle) el.checkStyle = checkStyle;
        if (highlight === null) delete el.style.highlight;
        else if (highlight) el.style = { ...el.style, highlight };
        return look() !== before;
      }) || changed;
  }
  return changed;
}

/**
 * Tidies a to-do list after typing: items with no words are taken out, and a title left empty
 * gets `title` back.
 */
export function tidyTodo(draft: Draft, id: string, title: string): boolean {
  return editTodo(draft, id, (el) => {
    const items = el.items.filter((item) => item.text.trim() !== '');
    const empty = el.title.trim() === '';
    if (items.length === el.items.length && !empty) return false;
    el.items = items;
    if (empty) el.title = title;
    return true;
  });
}
