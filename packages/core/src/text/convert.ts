// Convert to: a text box, sticky note or to-do list becomes one of the others, keeping its id (so
// attached lines stay), place, text style and words. A Draft function, so it runs inside one store
// change.
//
// Text and notes keep compact Markdown. A to-do list's items become checklist lines (☐ or ☑ and a
// space), which rich text (#20) shows as a checklist; its title becomes the first line. The other
// way, checklist, bullet and numbered lines become items, and a first line that is none of those
// becomes the title when more lines follow.

import type { Element, NoteElement, TextElement, TodoElement } from '../model';
import { localBox } from '../model/geometry';
import type { Draft, Frozen } from '../store';
import { DEFAULT_TODO, TODO_COLORS } from '../todo/commands';
import { TODO_MIN_WIDTH } from '../todo/layout';
import { NOTE_PADDING } from './blocks';
import { DEFAULT_NOTE } from './commands';
import { markdownToPlain, plainToMarkdown } from './markdown';

/** The kinds of block `convertBlock` turns into one another. */
export type BlockKind = 'text' | 'note' | 'todo';

const KINDS: readonly unknown[] = ['text', 'note', 'todo'];

/** Whether `kind` is a `BlockKind`. */
export function isBlockKind(kind: unknown): kind is BlockKind {
  return KINDS.includes(kind);
}

/** A note made from a text box or a to-do list is at least this tall, px. */
const NOTE_MIN_HEIGHT = 100;
const CHECK_OPEN = '☐';
const CHECK_DONE = '☑';
/** A list line in compact Markdown: checklist, bullet or number, then its words. */
const LIST_LINE = /^(?:([☐☑])\s?|•\s?|\d{1,3}\.\s)(.*)$/;

type Block = Frozen<TextElement> | Frozen<NoteElement> | Frozen<TodoElement>;

/**
 * Turns block `id` (a text box, sticky note or to-do list, not locked) into `to`. `title` names a
 * to-do list made from a single line. Returns whether it changed.
 */
export function convertBlock(draft: Draft, id: string, to: BlockKind, title: string): boolean {
  const el = draft.element(id);
  if (!isBlock(el) || el.locked || el.type === to || !isBlockKind(to)) return false;
  const next =
    to === 'todo' ? toTodo(el as Exclude<Block, Frozen<TodoElement>>, title) : toTextBlock(el, to);
  return draft.replaceElement(next);
}

function isBlock(el: Frozen<Element> | undefined): el is Block {
  return el?.type === 'text' || el?.type === 'note' || el?.type === 'todo';
}

// What every block keeps: where it is, how it is stacked, locked and grouped.
function base(el: Block) {
  const out = {
    id: el.id,
    parentId: el.parentId,
    x: el.x,
    y: el.y,
    rotation: el.rotation,
    z: el.z,
    locked: el.locked,
    style: structuredClone(el.style) as TextElement['style'],
  };
  return el.groupId === undefined ? out : { ...out, groupId: el.groupId };
}

function toTextBlock(el: Block, to: 'text' | 'note'): TextElement | NoteElement {
  const text =
    el.type === 'todo'
      ? [
          plainToMarkdown(el.title),
          ...el.items.map(
            (item) => `${item.done ? CHECK_DONE : CHECK_OPEN} ${plainToMarkdown(item.text)}`,
          ),
        ].join('\n')
      : el.text;
  const width = localBox(el).width;
  const check = el.checkStyle === undefined ? {} : { checkStyle: el.checkStyle };
  if (to === 'text') {
    // The words stay where they were inside the note or card.
    const inset = el.type === 'note' ? el.padding : NOTE_PADDING;
    return {
      ...base(el),
      ...check,
      type: 'text',
      x: el.x + inset,
      y: el.y + inset,
      text,
      width: Math.max(40, width - 2 * inset),
      autoWidth: false,
    };
  }
  const color =
    el.type === 'todo' && el.color !== TODO_COLORS.white ? el.color : DEFAULT_NOTE.color;
  const fromText = el.type === 'text';
  return {
    ...base(el),
    ...check,
    type: 'note',
    x: fromText ? el.x - NOTE_PADDING : el.x,
    y: fromText ? el.y - NOTE_PADDING : el.y,
    text,
    width: Math.max(160, width + (fromText ? 2 * NOTE_PADDING : 0)),
    minHeight: NOTE_MIN_HEIGHT,
    color,
    padding: NOTE_PADDING,
  };
}

function toTodo(el: Frozen<TextElement> | Frozen<NoteElement>, title: string): TodoElement {
  const lines = el.text.split('\n').filter((line) => markdownToPlain(line).trim() !== '');
  const first = lines[0];
  const named = first !== undefined && !LIST_LINE.test(first) && lines.length > 1;
  const items = (named ? lines.slice(1) : lines).map((line) => {
    const list = LIST_LINE.exec(line);
    return {
      text: markdownToPlain(list ? (list[2] as string) : line).trim(),
      done: list?.[1] === CHECK_DONE,
    };
  });
  const fromText = el.type === 'text';
  return {
    ...base(el),
    type: 'todo',
    x: fromText ? el.x - NOTE_PADDING : el.x,
    y: fromText ? el.y - NOTE_PADDING : el.y,
    title: named ? markdownToPlain(first as string).trim() : title,
    items,
    width: Math.max(TODO_MIN_WIDTH, localBox(el).width + (fromText ? 2 * NOTE_PADDING : 0)),
    color: el.type === 'note' ? el.color : DEFAULT_TODO.color,
    checkStyle: el.checkStyle ?? DEFAULT_TODO.checkStyle,
  };
}
