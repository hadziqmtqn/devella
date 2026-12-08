// The panel's sections for selected blocks (spec table "Bubble menu, strip alat, dan panel"):
// everything the bubble has for the kind of block, then what only the panel has, for example
// Handwriting feel for text and notes, Edges, Stroke style and Sloppiness for shapes, check style
// for to-do lists, tape width. Several blocks also get Align, Distribute and Group. Pure.

import type { DistributeAxis } from '../../../arrange/align';
import { INK_SWATCHES } from '../../../color';
import { TAPE_SIZES } from '../../../drawing/settings';
import type { LineStyle } from '../../../lines/commands';
import type { Element, NoteElement, ShapeElement, TextElement, TodoElement } from '../../../model';
import { HIGHLIGHTS } from '../../../richtext/highlights';
import type { Frozen } from '../../../store';
import { sharedKind } from '../../bubble/contents';
import { lineGroups, shapeGroups, tableGroups, todoGroups } from '../../bubble/contents/blocks';
import {
  type BubbleContext,
  colorChip,
  fontChip,
  fontSizeChip,
  shared,
  sizeChip,
} from '../../bubble/contents/chips';
import { strokeGroups, tapeGroups } from '../../bubble/contents/ink';
import { textGroups } from '../../bubble/contents/text';
import type { BarButton } from '../../bubble/model';
import {
  chipRow,
  groupRows,
  type PanelRow,
  type PanelSection,
  section,
  sizeRow,
  textChoices,
} from '../model';
import { imageRows } from './image';

type Shape = Frozen<ShapeElement>;
type TextBlock = Frozen<TextElement> | Frozen<NoteElement>;
type Dash = NonNullable<ShapeElement['strokeDash']>;
type OutlineChange = Pick<LineStyle, 'strokeDash' | 'strokeStyle' | 'font' | 'fontSize'>;

/** The sections for the selected blocks in `context`. */
export function blockSections(context: BubbleContext): PanelSection[] {
  const kind = sharedKind(context.elements);
  const els = context.elements as never[];
  let rows: PanelRow[] = [];
  switch (kind) {
    case 'text':
    case 'note':
      rows = textRows(context, els);
      break;
    case 'shape':
      rows = [...groupRows(shapeGroups(context, els)), ...outlineRows(context, els, true)];
      break;
    case 'line':
      // The bubble's label size is the panel's Text size row, further down.
      rows = [
        ...groupRows(lineGroups(context, els)).filter((row) => row.id !== 'size'),
        ...outlineRows(context, els, false),
      ];
      break;
    case 'todo':
      rows = todoRows(context, els);
      break;
    case 'table':
      rows = [...groupRows(tableGroups(context, els)), ...fontRows(context)];
      break;
    case 'stroke':
    case 'highlight':
      rows = strokeRows(context, els, kind);
      break;
    case 'tape':
      rows = [...groupRows(tapeGroups(context, els)), tapeWidth(context)];
      break;
    case 'image':
      rows = imageRows({ ...context, elements: els });
      break;
    default:
      break;
  }
  return [
    ...section('block', labelled(context, rows)),
    ...section('arrange', arrangeRows(context)),
  ];
}

// The bubble's plain buttons have no label of their own; in the panel their row gets one, found by
// its first button.
const BUTTON_ROWS: Readonly<Record<string, string>> = {
  'shape-rect': 'panel.shape',
  'line-line': 'panel.lineType',
  label: 'panel.lineLabel',
  pin: 'panel.attached',
  bold: 'panel.format',
  'add-task': 'panel.tasks',
  'add-row': 'panel.tableStructure',
  cover: 'bubble.cover',
};

function labelled(context: BubbleContext, rows: readonly PanelRow[]): PanelRow[] {
  return rows.map((row) => {
    const key = BUTTON_ROWS[row.entries[0]?.id ?? ''];
    return row.label || !key ? row : { ...row, label: context.t(key) };
  });
}

function textRows(context: BubbleContext, blocks: readonly TextBlock[]): PanelRow[] {
  const { editor, t, ids } = context;
  const rows = groupRows(textGroups(context, blocks));
  // A note's ink is panel-only; the bubble gives a note its colour instead.
  if (blocks.some((el) => el.type === 'note')) {
    const ink = colorChip(
      context,
      'ink',
      t('bubble.ink'),
      INK_SWATCHES,
      shared(blocks.map((el) => el.style.color)),
      (color) => color && editor.setTextStyle({ color }, ids),
    );
    const at = rows.findIndex((row) => row.id === 'size');
    rows.splice(at < 0 ? rows.length : at + 1, 0, chipRow(ink));
  }
  rows.push(
    textChoices(
      'handwriting',
      t('menu.handwriting'),
      [
        [false, t('menu.handwriting.uniform')],
        [true, t('menu.handwriting.natural')],
      ],
      shared(blocks.map((el) => el.style.natural === true)),
      (natural) => editor.setHandwriting(natural, ids),
    ),
  );
  const format = editor.getTextFormat(ids);
  rows.push(
    chipRow(
      colorChip(
        context,
        'highlight',
        t('panel.highlight'),
        [null, ...Object.values(HIGHLIGHTS)],
        format ? format.highlight : undefined,
        (highlight) => editor.formatText({ highlight }, ids),
      ),
    ),
  );
  return rows;
}

// The bubble's colour and thickness; the panel names the thickness after the tool (the prototype's
// "Pen thickness", "Highlighter thickness").
function strokeRows(
  context: BubbleContext,
  strokes: readonly never[],
  kind: 'stroke' | 'highlight',
): PanelRow[] {
  const label = context.t(kind === 'stroke' ? 'panel.penThickness' : 'panel.markerThickness');
  return groupRows(strokeGroups(context, strokes)).map((row) =>
    row.id === 'thickness' ? { ...row, label } : row,
  );
}

// Edges (rectangles), Stroke style, Sloppiness, and the label's font and size: the same for shapes
// (`boxes`) and lines, through their own commands.
function outlineRows(context: BubbleContext, shapes: readonly Shape[], boxes: boolean): PanelRow[] {
  const { editor, t, ids } = context;
  const update = (change: OutlineChange, gesture?: string) =>
    boxes
      ? editor.updateShapes(change, ids, { gesture })
      : editor.updateLines(change, ids, { gesture });
  const rows: PanelRow[] = [];
  if (boxes && shapes.every((el) => el.shape === 'rect')) {
    rows.push(
      textChoices(
        'edges',
        t('menu.edges'),
        (['sharp', 'round'] as const).map((v) => [v, t(`menu.edges.${v}`)] as const),
        shared(shapes.map((el) => el.edges ?? 'sharp')),
        (edges) => editor.updateShapes({ edges }, ids),
      ),
    );
  }
  rows.push(
    textChoices(
      'stroke-style',
      t('menu.strokeStyle'),
      (['solid', 'dashed', 'dotted'] as const).map((v) => [v, t(`menu.strokeStyle.${v}`)] as const),
      shared(shapes.map((el): Dash => el.strokeDash ?? 'solid')),
      (strokeDash) => update({ strokeDash }),
    ),
    textChoices(
      'sloppiness',
      t('menu.sloppiness'),
      (['neat', 'hand'] as const).map((v) => [v, t(`menu.sloppiness.${v}`)] as const),
      shared(shapes.map((el) => el.strokeStyle)),
      (strokeStyle) => update({ strokeStyle }),
    ),
    chipRow(
      fontChip(context, shared(shapes.map((el) => el.label?.style.font)), (font) =>
        update({ font }),
      ),
    ),
    sizeRow(
      fontSizeChip(
        context,
        shared(shapes.map((el) => el.label?.style.fontSize)),
        (fontSize, gesture) => update({ fontSize }, gesture),
      ),
    ),
  );
  return rows;
}

function todoRows(context: BubbleContext, todos: readonly Frozen<TodoElement>[]): PanelRow[] {
  const { editor, t, ids } = context;
  return [
    ...groupRows(todoGroups(context, todos)),
    textChoices(
      'check-style',
      t('menu.checkStyle'),
      (['bullet', 'box'] as const).map((v) => [v, t(`menu.checkStyle.${v}`)] as const),
      shared(todos.map((el) => el.checkStyle ?? 'bullet')),
      (checkStyle) => editor.setTodoStyle({ checkStyle }, ids),
    ),
    ...fontRows(context),
  ];
}

// Font and size of to-do lists and tables (and of text blocks among them).
function fontRows(context: BubbleContext): PanelRow[] {
  const { editor, t, ids, elements } = context;
  const styles = elements.map((el) => ('style' in el ? el.style : undefined));
  return [
    chipRow(
      fontChip(context, shared(styles.map((s) => s?.font)), (font) =>
        editor.setTextStyle({ font }, ids),
      ),
    ),
    sizeRow(
      fontSizeChip(context, shared(styles.map((s) => s?.fontSize)), (fontSize, gesture) =>
        editor.setTextStyle({ fontSize }, ids, { gesture }),
      ),
    ),
  ];
}

function tapeWidth(context: BubbleContext): PanelRow {
  const { editor, t, ids, elements } = context;
  return chipRow(
    sizeChip(
      context,
      'tape-width',
      t('panel.tapeWidth'),
      TAPE_SIZES,
      shared(elements.map((el) => (el.type === 'tape' ? el.size : undefined))),
      (size) => editor.setDrawingStyle({ size }, ids),
    ),
  );
}

const EDGES = ['left', 'center', 'right', 'top', 'middle', 'bottom'] as const;
const AXES: readonly DistributeAxis[] = ['horizontal', 'vertical'];

// Align (two or more), Distribute (three or more), Group or Ungroup (two or more).
function arrangeRows(context: BubbleContext): PanelRow[] {
  const { editor, t, ids, elements } = context;
  if (elements.length < 2) return [];
  const button = (id: string, label: string, run: () => void): BarButton => ({
    kind: 'button',
    id,
    label,
    face: { text: label },
    run,
  });
  const rows: PanelRow[] = [
    {
      id: 'align',
      label: t('menu.align'),
      segmented: true,
      entries: EDGES.slice(0, 3).map((e) =>
        button(`align-${e}`, t(`menu.align.${e}`), () => editor.alignElements(e, ids)),
      ),
    },
    {
      id: 'align-y',
      segmented: true,
      entries: EDGES.slice(3).map((e) =>
        button(`align-${e}`, t(`menu.align.${e}`), () => editor.alignElements(e, ids)),
      ),
    },
  ];
  if (elements.length >= 3) {
    rows.push({
      id: 'distribute',
      label: t('menu.distribute'),
      segmented: true,
      entries: AXES.map((axis) =>
        button(`distribute-${axis}`, t(`menu.distribute.${axis}`), () =>
          editor.distributeElements(axis, ids),
        ),
      ),
    });
  }
  const group = elements[0]?.groupId;
  const grouped =
    group !== undefined && elements.every((el: Frozen<Element>) => el.groupId === group);
  rows.push({
    id: 'group',
    label: t('panel.groupBlocks'),
    segmented: true,
    entries: [
      grouped
        ? button('ungroup', t('menu.ungroup'), () => editor.ungroupElements(ids))
        : button('group', t('menu.group'), () => editor.groupElements(ids)),
    ],
  });
  return rows;
}
