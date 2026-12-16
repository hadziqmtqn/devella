// The bubble for shapes, lines, to-do lists and tables (spec table):
// - shape: rectangle, ellipse or diamond; stroke colour; fill (shown as the canvas draws it);
//   fill style (when filled);
// - line and arrow: line or arrow; line shape; colour; a single line's label, and its size;
// - to-do: card colour; add task;
// - table: add row and column, or with an active cell a row above or below and a column left or
//   right of it (one table); header row colour.

import { FILL_SWATCHES, INK_SWATCHES } from '../../../color';
import type { LineKind } from '../../../lines/commands';
import type { LineRoute, ShapeElement, TableElement, TodoElement } from '../../../model';
import type { BoxShapeKind, FillStyle } from '../../../shapes/paths';
import type { Frozen } from '../../../store';
import { NOTE_COLORS } from '../../../text/blocks';
import { TODO_COLORS } from '../../../todo/commands';
import { shownFill } from '../../props/fill-shown';
import { activeCellOf, tableInserts } from '../../props/table-inserts';
import type { BubbleIconName } from '../icons';
import type { BarEntry } from '../model';
import {
  action,
  type BubbleContext,
  choiceChip,
  favoriteColorChip,
  fontSizeChip,
  shared,
  toggle,
} from './chips';

type Shape = Frozen<ShapeElement>;

const BOXES: readonly BoxShapeKind[] = ['rect', 'ellipse', 'diamond'];
const FILL_STYLES: readonly FillStyle[] = ['solid', 'hachure', 'cross', 'dots'];
const ROUTES: readonly LineRoute[] = ['straight', 'curve', 'elbow', 'smooth'];

export function shapeGroups(context: BubbleContext, shapes: readonly Shape[]): BarEntry[][] {
  const { editor, t, ids } = context;
  const kind = shared(shapes.map((el) => el.shape));
  const fill = shared(shapes.map((el) => el.fill));
  const kinds = BOXES.map((shape) =>
    toggle(`shape-${shape}`, t(`menu.kind.${shape}`), { icon: shape }, kind === shape, () =>
      editor.updateShapes({ shape }, ids),
    ),
  );
  const colors: BarEntry[] = [
    favoriteColorChip(
      context,
      'stroke',
      t('bubble.stroke'),
      INK_SWATCHES,
      shared(shapes.map((el) => el.stroke)),
      (stroke) => stroke && editor.updateShapes({ stroke }, ids),
    ),
    favoriteColorChip(
      context,
      'fill',
      t('bubble.fill'),
      FILL_SWATCHES,
      fill,
      (f) => editor.updateShapes({ fill: f }, ids),
      shownFill(editor, shapes),
    ),
  ];
  if (shapes.every((el) => el.fill !== null)) {
    colors.push(
      choiceChip(
        'fill-style',
        t('menu.fillStyle'),
        FILL_STYLES.map((style) => ({
          value: style,
          label: t(`menu.fillStyle.${style}`),
          face: { icon: `fill-${style}` as const },
        })),
        shared(shapes.map((el) => el.fillStyle ?? 'solid')),
        (fillStyle) => editor.updateShapes({ fillStyle }, ids),
      ),
    );
  }
  return [kinds, colors];
}

export function lineGroups(context: BubbleContext, lines: readonly Shape[]): BarEntry[][] {
  const { editor, t, ids } = context;
  const kind = shared(lines.map((el) => el.shape as LineKind));
  const kinds = (['line', 'arrow'] as const).map((shape) =>
    toggle(`line-${shape}`, t(`menu.kind.${shape}`), { icon: shape }, kind === shape, () =>
      editor.updateLines({ shape }, ids),
    ),
  );
  const route = choiceChip(
    'route',
    t('menu.lineShape'),
    ROUTES.map((value) => ({
      value,
      label: t(`menu.lineShape.${value}`),
      face: { icon: `route-${value}` as BubbleIconName },
    })),
    shared(lines.map((el) => el.route ?? 'straight')),
    (value) => editor.updateLines({ route: value }, ids),
  );
  const color = favoriteColorChip(
    context,
    'stroke',
    t('bubble.stroke'),
    INK_SWATCHES,
    shared(lines.map((el) => el.stroke)),
    (stroke) => stroke && editor.updateLines({ stroke }, ids),
  );
  const groups: BarEntry[][] = [kinds, [route, color]];
  const only = lines.length === 1 ? lines[0] : undefined;
  if (only && !only.locked) {
    const label: BarEntry[] = [
      action('label', t(only.label ? 'menu.editLabel' : 'bubble.addLabel'), { icon: 'label' }, () =>
        editor.editText(only.id),
      ),
    ];
    // A labelled line gets the label's size next to it (the prototype's).
    if (only.label) {
      label.push(
        fontSizeChip(context, only.label.style.fontSize, (fontSize, gesture) =>
          editor.updateLines({ fontSize }, ids, { gesture }),
        ),
      );
    }
    groups.push(label);
  }
  return groups;
}

export function todoGroups(
  context: BubbleContext,
  todos: readonly Frozen<TodoElement>[],
): BarEntry[][] {
  const { editor, t, ids } = context;
  const group: BarEntry[] = [
    favoriteColorChip(
      context,
      'card-color',
      t('bubble.cardColor'),
      Object.values(TODO_COLORS),
      shared(todos.map((el) => el.color)),
      (color) => color && editor.setTodoStyle({ color }, ids),
    ),
  ];
  const only = todos.length === 1 ? todos[0] : undefined;
  if (only && !only.locked) {
    group.push(
      action('add-task', t('menu.addTask'), { icon: 'add-task' }, () =>
        editor.addTodoItem(only.id, { edit: true }),
      ),
    );
  }
  return [group];
}

// Rows, columns and the header are per table (each change one undo step), so one table at a time.
export function tableGroups(
  context: BubbleContext,
  tables: readonly Frozen<TableElement>[],
): BarEntry[][] {
  const { editor, t } = context;
  const only = tables.length === 1 ? tables[0] : undefined;
  if (!only) return [];
  const header = favoriteColorChip(
    context,
    'header-color',
    t('bubble.headerColor'),
    [null, ...Object.values(NOTE_COLORS)],
    only.header ? only.headerFill : null,
    (fill) =>
      editor.setTableHeader(only.id, fill === null ? { header: false } : { header: true, fill }),
  );
  if (only.locked) return [[header]];
  const cell = activeCellOf(editor, only);
  if (cell) {
    const inserts = tableInserts(editor, t, only, cell).map(
      (insert): BarEntry => ({
        kind: 'button',
        id: insert.id,
        label: insert.tip,
        face: { icon: insert.icon },
        disabled: insert.disabled,
        run: insert.run,
      }),
    );
    return [inserts, [header]];
  }
  return [
    [
      action('add-row', t('bubble.addRow'), { icon: 'add-row' }, () =>
        editor.insertTableRow(only.id),
      ),
      action('add-column', t('bubble.addColumn'), { icon: 'add-column' }, () =>
        editor.insertTableColumn(only.id),
      ),
    ],
    [header],
  ];
}
