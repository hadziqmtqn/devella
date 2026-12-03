// A to-do list's card laid out without a DOM: a title, a progress bar, the items with their
// checkboxes, and a row for "+ Add task" at the bottom. The numbers follow the prototype's
// `todoLayout`. Text is broken into lines by core (text/layout.ts), so the card's height follows
// its content and the editor, hit tests and an export all agree on it.

import type { Box, Point } from '../model/geometry';
import type { TodoElement } from '../model/types';
import type { Frozen } from '../store/freeze';
import {
  type LayoutStyle,
  layoutText,
  type TextLayout,
  textLayoutGeneration,
} from '../text/layout';

/** Space between the card's edge and its content, px. */
export const TODO_PAD = 18;
/** Narrowest a to-do list gets, px (as a resize allows). */
export const TODO_MIN_WIDTH = 180;
/** The green of a checked box and of the progress bar. */
export const CHECK_COLOR = '#2f8a72';

/** Where one item sits on the card. Offsets are from the card's top-left corner. */
export interface TodoItemLayout {
  /** Top of the item's first line. */
  top: number;
  /** Its text, wrapped beside the checkbox. */
  text: TextLayout;
  /** The checkbox: a square of side `size`, on the first line. */
  check: { x: number; y: number; size: number };
  done: boolean;
}

export interface TodoLayout {
  /** The text column: from `pad` to `pad + inner`. */
  pad: number;
  inner: number;
  /** Item text starts this far right of the column, after its checkbox. */
  indent: number;
  titleStyle: LayoutStyle;
  itemStyle: LayoutStyle;
  /** The progress count and "+ Add task". */
  footStyle: LayoutStyle;
  title: TextLayout;
  titleTop: number;
  /** The progress bar: 6 px tall, `barWidth` long; the count is right-aligned after it. */
  barTop: number;
  barWidth: number;
  itemsTop: number;
  items: TodoItemLayout[];
  /** The "+ Add task" row. */
  footTop: number;
  footHeight: number;
  /** The whole card. */
  height: number;
  done: number;
  total: number;
}

// Same frozen element, same layout, until fonts load and the generation moves on.
const byElement = new WeakMap<object, { generation: number; layout: TodoLayout }>();

/** The card's content laid out at its width. */
export function todoLayout(el: Frozen<TodoElement>): TodoLayout {
  const generation = textLayoutGeneration();
  const cached = byElement.get(el);
  if (cached?.generation === generation) return cached.layout;

  const { font, fontSize, lineHeight } = el.style;
  const pad = TODO_PAD;
  const inner = Math.max(40, (Number.isFinite(el.width) ? el.width : 0) - 2 * pad);
  const itemStyle = { font, fontSize, lineHeight };
  const titleStyle = { font, fontSize: Math.round(fontSize * 1.25), lineHeight };
  const footStyle = { font, fontSize: Math.max(12, Math.round(fontSize * 0.78)), lineHeight };
  const indent = fontSize * 1.05;

  const title = layoutText(el.title, titleStyle, inner);
  const titleTop = pad;
  const barTop = titleTop + title.height + 6;
  const itemsTop = barTop + 20;
  const size = fontSize * 0.62;
  let y = 0;
  const items = el.items.map((item): TodoItemLayout => {
    const text = layoutText(item.text, itemStyle, Math.max(10, inner - indent));
    // The box sits on the first line, centred a little above its baseline (on the x-height).
    const middle = itemsTop + y + text.baseline - fontSize * 0.3;
    const at = { top: itemsTop + y, text, done: item.done === true };
    y += text.height;
    return { ...at, check: { x: pad + fontSize * 0.06, y: middle - size / 2, size } };
  });
  const footTop = itemsTop + y + 4;
  const footHeight = footStyle.fontSize * 1.7;
  const done = items.filter((item) => item.done).length;
  const layout: TodoLayout = {
    pad,
    inner,
    indent,
    titleStyle,
    itemStyle,
    footStyle,
    title,
    titleTop,
    barTop,
    barWidth: Math.max(20, inner - 46),
    itemsTop,
    items,
    footTop,
    footHeight,
    height: footTop + footHeight + 8,
    done,
    total: items.length,
  };
  // Only frozen elements: a draft copy can still change after it is measured.
  if (Object.isFrozen(el)) byElement.set(el, { generation, layout });
  return layout;
}

/** A to-do list, before rotation: its width, and as tall as its content. */
export function todoBox(el: Frozen<TodoElement>): Box {
  return { x: el.x, y: el.y, width: el.width, height: todoLayout(el).height };
}

/** A part of a to-do card that a press or a double-click acts on. */
export type TodoPart =
  | { kind: 'title' }
  | { kind: 'item'; index: number }
  | { kind: 'check'; index: number }
  | { kind: 'add' };

/**
 * The part of the card under `p`, a point in the card's own frame (its parent's coordinates with
 * the rotation undone, see `toLocal`). `tolerance` widens the checkboxes (world units, a few
 * screen px); `addWidth` is how wide "+ Add task" is drawn, or 0 when it is not.
 */
export function todoPartAt(
  el: Frozen<TodoElement>,
  p: Point,
  tolerance: number,
  addWidth: number,
): TodoPart | null {
  const L = todoLayout(el);
  const x = p.x - el.x;
  const y = p.y - el.y;
  if (x < -tolerance || x > el.width + tolerance || y < -tolerance || y > L.height + tolerance) {
    return null;
  }
  for (let index = 0; index < L.items.length; index++) {
    const { check } = L.items[index] as TodoItemLayout;
    if (
      x >= check.x - tolerance &&
      x <= check.x + check.size + tolerance &&
      y >= check.y - tolerance &&
      y <= check.y + check.size + tolerance
    ) {
      return { kind: 'check', index };
    }
  }
  if (addWidth > 0 && y >= L.footTop && y <= L.footTop + L.footHeight) {
    if (x >= L.pad - 4 && x <= L.pad + addWidth + 8) return { kind: 'add' };
  }
  if (y >= L.titleTop && y < L.barTop) return { kind: 'title' };
  for (let index = 0; index < L.items.length; index++) {
    const item = L.items[index] as TodoItemLayout;
    if (y >= item.top && y < item.top + item.text.height) return { kind: 'item', index };
  }
  return null;
}
