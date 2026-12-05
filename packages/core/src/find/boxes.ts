// Where a find match is drawn, in world coordinates: the line, to-do item or table cell it is in,
// so a long text or a big table centres on the right spot. Laid out without a DOM. A turned block
// gives its whole box.

import type { Document, Element, NoteElement, TextElement, TodoElement } from '../model';
import { type Box, localBox, rotationOf, worldBox } from '../model/geometry';
import { originOf } from '../selection/hit';
import type { Frozen } from '../store';
import { cellBox } from '../table/layout';
import { blockLayout } from '../text/blocks';
import { todoLayout } from '../todo/layout';
import type { FindPart } from './search';

/** The world box of part `part` of `el`. */
export function partBox(doc: Frozen<Document>, el: Frozen<Element>, part: FindPart): Box {
  const origin = originOf(doc, el);
  if (rotationOf(el)) return worldBox(el, origin);
  const local = localPartBox(el, part) ?? localBox(el);
  return { ...local, x: local.x + (origin?.x ?? 0), y: local.y + (origin?.y ?? 0) };
}

function localPartBox(el: Frozen<Element>, part: FindPart): Box | null {
  if (part.kind === 'text' && (el.type === 'text' || el.type === 'note')) {
    return textLineBox(el, part.block);
  }
  if (el.type === 'todo' && (part.kind === 'title' || part.kind === 'item')) {
    return todoPartBox(el, part.kind === 'title' ? -1 : part.index);
  }
  if (el.type === 'table' && part.kind === 'cell') return cellBox(el, part);
  return null;
}

// The lines paragraph `block` was laid out on, across the block's width.
function textLineBox(el: Frozen<TextElement> | Frozen<NoteElement>, block: number): Box | null {
  const lines = blockLayout(el).lines.filter((line) => line.block === block);
  const first = lines[0];
  const last = lines[lines.length - 1];
  if (!first || !last) return null;
  const box = localBox(el);
  const pad = el.type === 'note' ? el.padding : 0;
  return {
    x: box.x,
    y: box.y + pad + first.y,
    width: box.width,
    height: last.y + last.height - first.y,
  };
}

// The title (`index` -1) or item `index` of a to-do list, across the card.
function todoPartBox(el: Frozen<TodoElement>, index: number): Box | null {
  const layout = todoLayout(el);
  const top = index < 0 ? layout.titleTop : layout.items[index]?.top;
  const text = index < 0 ? layout.title : layout.items[index]?.text;
  if (top === undefined || !text) return null;
  return { x: el.x, y: el.y + top, width: el.width, height: Math.max(text.height, 1) };
}
