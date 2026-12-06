// The blocks that can be typed into, by type: text boxes and sticky notes (their targets are here),
// shape labels (shapes/editing.ts), line and arrow labels (lines/editing.ts), table cells
// (table/editing.ts), to-do lines (todo/editing.ts) and picture captions (image/editing.ts).

import { imageCaptionTarget } from '../image/editing';
import { lineLabelTarget } from '../lines/editing';
import type { Element, ElementType, NoteElement } from '../model';
import { isLine, localBox } from '../model/geometry';
import { noteInk } from '../render/text';
import { layoutRichText } from '../richtext/layout';
import { shapeLabelTarget } from '../shapes/editing';
import type { Frozen } from '../store';
import { tableCellTarget } from '../table/editing';
import { todoLineTarget } from '../todo/editing';
import type { EditTarget, EditText } from './edit-target';
import { markdownToPlain } from './markdown';

type TextBlock = Frozen<Extract<Element, { type: 'text' | 'note' }>>;

const markdownText = (el: TextBlock): EditText => ({
  text: el.text,
  plain: markdownToPlain(el.text),
});

// The rich text surface types compact Markdown.
function writeMarkdown(el: Element, value: string): void {
  if (el.type !== 'text' && el.type !== 'note') return;
  el.text = value;
}

const textTarget: EditTarget = {
  rich: true,
  read: (el) => markdownText(el as TextBlock),
  write: writeMarkdown,
  frame(el, value) {
    const block = el as Frozen<Extract<Element, { type: 'text' }>>;
    const { style } = block;
    const box = localBox(block);
    if (!block.autoWidth) return { x: box.x, y: box.y, width: box.width, style, wrap: true };
    // Room for the next letter, so the line does not break before the block grows.
    const width = layoutRichText(value, style, null).width + style.fontSize;
    const shift =
      style.align === 'center'
        ? (width - box.width) / 2
        : style.align === 'right'
          ? width - box.width
          : 0;
    return { x: box.x - shift, y: box.y, width, style, wrap: false };
  },
  ink: (el, palette) => {
    const color = (el as TextBlock).style.color;
    return color === 'auto' ? null : palette.ink(color);
  },
  end: (el) => (markdownToPlain((el as TextBlock).text).trim() ? null : 'remove'),
};

const noteTarget: EditTarget = {
  rich: true,
  read: (el) => markdownText(el as TextBlock),
  write: writeMarkdown,
  frame(el) {
    const note = el as Frozen<Extract<Element, { type: 'note' }>>;
    const box = localBox(note);
    const pad = note.padding;
    return {
      x: box.x + pad,
      y: box.y + pad,
      width: Math.max(10, box.width - 2 * pad),
      style: note.style,
      wrap: true,
    };
  },
  // Notes carry their own card, so automatic ink follows the card as drawn.
  ink: (el, palette) => noteInk(el as Frozen<NoteElement>, palette),
  end: () => null,
};

/**
 * The blocks that can be typed into, by type (a table: its first cell; a to-do list: its title,
 * though the editor picks the line, see `Todos.edit`; a shape: a rectangle's, ellipse's or
 * diamond's label, while lines and arrows take `lineLabelTarget`, see `editTargetOf`).
 */
export const editTargets: { [K in ElementType]?: EditTarget } = {
  text: textTarget,
  note: noteTarget,
  shape: shapeLabelTarget,
  table: tableCellTarget({ row: 0, col: 0 }),
  todo: todoLineTarget('title'),
  image: imageCaptionTarget,
};

/** `target`, when it can type into `el`. */
export function usable(
  target: EditTarget | undefined,
  el: Frozen<Element> | undefined,
): EditTarget | undefined {
  return el && target && (!target.accepts || target.accepts(el)) ? target : undefined;
}

/** How `el`'s text is typed into, or undefined when it has none. */
export function editTargetOf(el: Frozen<Element> | undefined): EditTarget | undefined {
  if (el && isLine(el)) return usable(lineLabelTarget, el);
  return usable(el && editTargets[el.type], el);
}
