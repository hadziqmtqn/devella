// Presses on a to-do card with the select tool: a checkbox ticks or opens its item, "+ Add task"
// adds an item to type in, and a double-click types into the line under the pointer.

import type { Translate } from '../i18n';
import type { Document, TodoElement } from '../model';
import { type Point, toLocal } from '../model/geometry';
import { originOf } from '../selection/hit';
import type { Frozen } from '../store';
import { layoutText } from '../text/layout';
import type { TodoField } from './editing';
import { todoLayout, todoPartAt } from './layout';

/** Screen px around a checkbox that still hits it. */
const HIT_PX = 4;

/** What a press on part of a block does at once, instead of selecting it. */
export interface BlockAction {
  cursor: string;
  run(): void;
}

export interface TodoGestureHost {
  readonly t: Translate;
  /** Checks or opens item `index` of list `id`, as one undo step. */
  toggle(id: string, index: number): void;
  /** Adds an item at the end of list `id` and starts typing into it. */
  add(id: string): void;
}

/**
 * What a press at world point `at` on to-do list `el` does: on a checkbox it checks or opens the
 * item, on "+ Add task" it adds one (unless `checksOnly`, as in reading mode). Null elsewhere, and
 * on a locked list.
 */
export function todoAction(
  host: TodoGestureHost,
  doc: Frozen<Document>,
  el: Frozen<TodoElement>,
  at: Point,
  checksOnly = false,
): BlockAction | null {
  if (el.locked) return null;
  const L = todoLayout(el);
  // "+ Add task" is drawn in the editor's words, so it is as wide as they are.
  const addWidth = layoutText(host.t('todo.addItem'), L.footStyle, null).width;
  const local = toLocal(el, originOf(doc, el), at);
  const part = todoPartAt(el, local, HIT_PX / doc.viewport.zoom, addWidth);
  if (part?.kind === 'check') {
    const { index } = part;
    return { cursor: 'pointer', run: () => host.toggle(el.id, index) };
  }
  if (part?.kind === 'add' && !checksOnly) return { cursor: 'pointer', run: () => host.add(el.id) };
  return null;
}

/** The line of `el` under world point `at`, for a double-click: undefined off its text. */
export function todoLineAt(
  doc: Frozen<Document>,
  el: Frozen<TodoElement>,
  at: Point,
): TodoField | undefined {
  const part = todoPartAt(el, toLocal(el, originOf(doc, el), at), 0, 0);
  if (part?.kind === 'title') return 'title';
  if (part?.kind === 'item' || part?.kind === 'check') return part.index;
  return undefined;
}
