// Properties of selected blocks: read from the blocks that have them, set through the editor's
// commands on each kind of block. One change that reaches several kinds (the ink of text and of
// shapes) runs its style commands under one gesture, so it is one undo step where the commands
// allow it. Only the public editor API is used.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { lineHeads, lineKindOf } from '../../lines/heads';
import type { Element, TextStyle } from '../../model';
import { isBoxShapeKind } from '../../shapes/geometry';
import type { Frozen } from '../../store';
import { shared } from '../context-menu/items/common';
import { type BlockType, blockType, type Prop, type PropScope, type PropValues } from './scope';

let changes = 0;

/** The label style a shape without words gets when it is given some (its tool's defaults). */
type LabelDefaults = (el: Frozen<Element>) => TextStyle | undefined;

type Read = (el: Frozen<Element>, labels: LabelDefaults) => unknown;

// A shape without a label shows the style its label will have; setting one keeps it for that
// label (`updateShapes` keeps the style for new shapes), as the prototype's defaults do.
const style = (el: Frozen<Element>, labels: LabelDefaults) =>
  el.type === 'shape' ? (el.label?.style ?? labels(el)) : 'style' in el ? el.style : undefined;

// Each property's value on one block, or undefined for blocks that don't have it.
const READ: { [P in Prop]?: Read } = {
  ink: (el) => {
    if (el.type === 'text' || el.type === 'note' || el.type === 'todo') return el.style.color;
    if (el.type === 'shape' || el.type === 'table') return el.stroke;
    return el.type === 'stroke' ? el.color : undefined;
  },
  fill: (el) => (blockType(el) === 'box' && el.type === 'shape' ? el.fill : undefined),
  fillStyle: (el) =>
    blockType(el) === 'box' && el.type === 'shape' ? (el.fillStyle ?? 'solid') : undefined,
  // Without a choice, a hand-drawn rectangle is drawn sharp and a neat one round (outline.ts).
  edges: (el) =>
    el.type === 'shape' && el.shape === 'rect'
      ? (el.edges ?? (el.strokeStyle === 'hand' ? 'sharp' : 'round'))
      : undefined,
  note: (el) => (el.type === 'note' ? el.color : undefined),
  pinned: (el) => (el.type === 'note' ? el.pinned === true : undefined),
  card: (el) => (el.type === 'todo' ? el.color : undefined),
  header: (el) => (el.type === 'table' ? el.header : undefined),
  headerFill: (el) => (el.type === 'table' ? el.headerFill : undefined),
  marker: (el) => (el.type === 'highlight' ? el.color : undefined),
  penSize: (el) => (el.type === 'stroke' ? el.size : undefined),
  markSize: (el) => (el.type === 'highlight' ? el.size : undefined),
  tapeColor: (el) => (el.type === 'tape' ? el.color : undefined),
  tapePattern: (el) => (el.type === 'tape' ? el.pattern : undefined),
  tapeSize: (el) => (el.type === 'tape' ? el.size : undefined),
  tapeCover: (el) => (el.type === 'tape' ? el.cover === true : undefined),
  font: (el, labels) => (blockType(el) === 'line' ? undefined : style(el, labels)?.font),
  fontSize: (el, labels) => (blockType(el) === 'line' ? undefined : style(el, labels)?.fontSize),
  natural: (el, labels) => {
    const s = blockType(el) === 'line' ? undefined : style(el, labels);
    return s ? s.natural === true : undefined;
  },
  align: (el, labels) =>
    el.type === 'todo' || blockType(el) === 'line' ? undefined : style(el, labels)?.align,
  checkStyle: (el) =>
    el.type === 'todo' || el.type === 'text' || el.type === 'note'
      ? (el.checkStyle ?? 'bullet')
      : undefined,
  textMark: (el) => (el.type === 'todo' ? (el.style.highlight ?? null) : undefined),
  strokeDash: (el) => (el.type === 'shape' ? (el.strokeDash ?? 'solid') : undefined),
  strokeStyle: (el) => (el.type === 'shape' || el.type === 'table' ? el.strokeStyle : undefined),
  route: (el) =>
    blockType(el) === 'line' && el.type === 'shape' ? (el.route ?? 'straight') : undefined,
  shapeKind: (el) => (blockType(el) === 'box' && el.type === 'shape' ? el.shape : undefined),
  // Null for a line with other heads than a plain line or an arrow.
  lineKind: (el) => (blockType(el) === 'line' && el.type === 'shape' ? lineKindOf(el) : undefined),
  startHead: (el) =>
    blockType(el) === 'line' && el.type === 'shape' ? lineHeads(el).start : undefined,
  endHead: (el) =>
    blockType(el) === 'line' && el.type === 'shape' ? lineHeads(el).end : undefined,
};

const LABEL_PROPS: ReadonlySet<Prop> = new Set(['font', 'fontSize', 'align', 'natural']);

/**
 * The scope of selected blocks `ids`. `changed` draws again after a change the document doesn't
 * show: the label style of a shape that has no words yet, kept for when it gets some.
 */
export function selectionScope(context: {
  editor: Editor;
  t: Translate;
  ids: readonly string[];
  elements: readonly Frozen<Element>[];
  changed?: () => void;
}): PropScope {
  const { editor, elements, changed } = context;
  const bare = elements.some((el) => blockType(el) === 'box' && el.type === 'shape' && !el.label);
  const types = new Set(elements.map(blockType));
  const labels: LabelDefaults = (el) =>
    blockType(el) === 'box' && el.type === 'shape' && isBoxShapeKind(el.shape)
      ? editor.getToolOptions(el.shape).label
      : undefined;
  const readAll = (read: Read) => elements.map((el) => read(el, labels));
  const idsOf = (...kinds: BlockType[]) =>
    elements.filter((el) => kinds.includes(blockType(el))).map((el) => el.id);
  const rich = () => idsOf('text', 'note');
  const value = <P extends Prop>(prop: P): PropValues[P] | undefined => {
    if (prop === 'list' || prop === 'textMark') {
      const ids = rich();
      const format = ids.length > 0 ? editor.getTextFormat(ids) : null;
      const values: unknown[] = [];
      if (format) values.push(prop === 'list' ? (format.list ?? undefined) : format.highlight);
      if (prop === 'textMark') values.push(...readAll(READ.textMark as Read));
      const known = values.filter((v) => v !== undefined);
      return (known.length > 0 ? shared(known) : undefined) as PropValues[P] | undefined;
    }
    const read = READ[prop];
    const values = read ? readAll(read).filter((v) => v !== undefined) : [];
    return (values.length > 0 ? shared(values) : undefined) as PropValues[P] | undefined;
  };
  return {
    ...context,
    kind: 'selection',
    tool: null,
    types,
    has: (type) => types.has(type),
    value,
    set: (prop, v, gesture) => {
      setProp(editor, idsOf, prop, v as never, gesture ?? `panel-change-${++changes}`);
      if (bare && LABEL_PROPS.has(prop)) changed?.();
    },
  };
}

type IdsOf = (...kinds: BlockType[]) => string[];

// Sets `prop` on the blocks that have it, each kind through its own command.
function setProp<P extends Prop>(
  editor: Editor,
  idsOf: IdsOf,
  prop: P,
  value: PropValues[P],
  gesture: string,
): void {
  const g = { gesture };
  const v = value as never;
  const some = (ids: string[], run: (ids: string[]) => unknown) => ids.length > 0 && run(ids);
  switch (prop) {
    case 'ink':
      some(idsOf('text', 'note', 'todo'), (ids) => editor.setTextStyle({ color: v }, ids, g));
      some(idsOf('box'), (ids) => editor.updateShapes({ stroke: v }, ids, g));
      some(idsOf('line'), (ids) => editor.updateLines({ stroke: v }, ids, g));
      some(idsOf('table'), (ids) => editor.setTableStyle({ color: v }, ids));
      some(idsOf('stroke'), (ids) => editor.setDrawingStyle({ color: v }, ids));
      return;
    case 'fill':
    case 'fillStyle':
    case 'edges':
      editor.updateShapes({ [prop]: v }, idsOf('box'), g);
      return;
    case 'shapeKind':
      editor.updateShapes({ shape: v }, idsOf('box'), g);
      return;
    case 'lineKind':
      editor.updateLines({ shape: v }, idsOf('line'), g);
      return;
    case 'route':
    case 'startHead':
    case 'endHead':
      editor.updateLines({ [prop]: v }, idsOf('line'), g);
      return;
    case 'note':
      editor.setNoteStyle({ color: v }, idsOf('note'));
      return;
    case 'pinned':
      editor.setNoteStyle({ pinned: v }, idsOf('note'));
      return;
    case 'card':
      editor.setTodoStyle({ color: v }, idsOf('todo'));
      return;
    case 'checkStyle':
      editor.setTodoStyle({ checkStyle: v }, idsOf('todo', 'text', 'note'));
      return;
    case 'header':
      for (const id of idsOf('table')) editor.setTableHeader(id, { header: v });
      return;
    case 'headerFill':
      for (const id of idsOf('table')) editor.setTableHeader(id, { fill: v });
      return;
    case 'marker':
      editor.setDrawingStyle({ color: v }, idsOf('highlight'));
      return;
    case 'penSize':
      editor.setDrawingStyle({ size: v }, idsOf('stroke'), g);
      return;
    case 'markSize':
      editor.setDrawingStyle({ size: v }, idsOf('highlight'), g);
      return;
    case 'tapeColor':
      editor.setDrawingStyle({ color: v }, idsOf('tape'));
      return;
    case 'tapePattern':
      editor.setDrawingStyle({ pattern: v }, idsOf('tape'));
      return;
    case 'tapeSize':
      editor.setDrawingStyle({ size: v }, idsOf('tape'), g);
      return;
    case 'tapeCover':
      editor.setDrawingStyle({ cover: v }, idsOf('tape'));
      return;
    case 'font':
    case 'fontSize':
      some(idsOf('text', 'note', 'todo', 'table'), (ids) =>
        editor.setTextStyle({ [prop]: v }, ids, g),
      );
      some(idsOf('box'), (ids) => editor.updateShapes({ [prop]: v }, ids, g));
      return;
    case 'align':
      some(idsOf('text', 'note', 'table'), (ids) => editor.setTextStyle({ align: v }, ids, g));
      some(idsOf('box'), (ids) => editor.updateShapes({ align: v }, ids, g));
      return;
    case 'natural':
      some(idsOf('text', 'note', 'todo', 'table'), (ids) => editor.setHandwriting(v, ids));
      // Shapes through their own command, which also keeps it for a label still to come.
      some(idsOf('box'), (ids) => editor.updateShapes({ natural: v }, ids, g));
      return;
    case 'textMark':
      some(idsOf('text', 'note'), (ids) => editor.formatText({ highlight: v }, ids));
      some(idsOf('todo'), (ids) => editor.setTodoStyle({ highlight: v }, ids));
      return;
    case 'list':
      editor.formatText({ list: v }, idsOf('text', 'note'));
      return;
    case 'strokeDash':
    case 'strokeStyle':
      some(idsOf('box'), (ids) => editor.updateShapes({ [prop]: v }, ids, g));
      some(idsOf('line'), (ids) => editor.updateLines({ [prop]: v }, ids, g));
      if (prop === 'strokeStyle')
        some(idsOf('table'), (ids) => editor.setTableStyle({ strokeStyle: v }, ids));
      return;
  }
}
