// The panel's rows for particular blocks, the prototype's: Rotation, washi tape (Recall cover,
// colour, Pattern, Tape width), Pen and Highlighter thickness, a to-do list's Tasks, and a table's
// structure, Header row and hint. Pure.

import { type DrawingTool, TAPE_PATTERNS } from '../../../drawing/settings';
import { canRotate, rotationOf } from '../../../model/geometry';
import type { TableElement } from '../../../model/types';
import type { Frozen } from '../../../store';
import { thicknessChip } from '../../bubble/contents/chips';
import type { PropScope } from '../../props/scope';
import { activeCellOf, tableInserts } from '../../props/table-inserts';
import { hintRow, type PanelRow, sizeRow } from '../model';
import type { PaletteContext } from '../palette/row';
import { tapeColorRow } from './colors';
import { button, choiceRow, propRow } from './common';
import { tableMoveRow } from './table-move';

/** Turn by 15° either way or 90°, or stand upright; the label shows the angle in use. */
export function rotationRow(scope: PropScope): PanelRow | null {
  const { editor, t, ids } = scope;
  const turning = scope.elements.find(canRotate);
  if (scope.kind !== 'selection' || !turning) return null;
  const angle = Math.round(rotationOf(turning));
  const degrees = (n: number) => t('panel.degrees', { angle: n });
  return {
    id: 'rotation',
    label: t('panel.rotation', { angle }),
    segmented: true,
    entries: [
      button('rotate-left', t('panel.rotateLeft'), { icon: 'rotate-left', text: degrees(15) }, () =>
        editor.rotateElements(-15, ids),
      ),
      button(
        'rotate-reset',
        t('panel.rotateReset'),
        { text: degrees(0) },
        () => editor.setElementRotation(0, ids),
        { pressed: angle === 0 },
      ),
      button(
        'rotate-right',
        t('panel.rotateRight'),
        { icon: 'rotate-right', text: degrees(15) },
        () => editor.rotateElements(15, ids),
      ),
      button('rotate-90', t('panel.rotate90'), { icon: 'rotate-right', text: degrees(90) }, () =>
        editor.rotateElements(90, ids),
      ),
    ],
  };
}

/** Recall cover first, then colour, pattern and width (the prototype's order). */
export function tapeRows(scope: PropScope, palette: PaletteContext): PanelRow[] {
  const { t } = scope;
  if (!scope.has('tape')) return [];
  const cover =
    scope.kind === 'selection'
      ? scope.elements.some((el) => el.type === 'tape' && el.cover === true)
      : scope.value('tapeCover') === true;
  return [
    choiceRow(
      'cover',
      t('bubble.cover'),
      [
        { value: false, label: t('panel.cover.offTip'), face: { text: t('panel.cover.off') } },
        { value: true, label: t('panel.cover.onTip'), face: { text: t('panel.cover.on') } },
      ],
      cover,
      (value) => scope.set('tapeCover', value),
    ),
    tapeColorRow(scope, palette),
    propRow(
      scope,
      'tapePattern',
      'pattern',
      t('bubble.pattern'),
      TAPE_PATTERNS.map((pattern) => ({
        value: pattern,
        label: t(`bubble.pattern.${pattern}`),
        face: { icon: `pattern-${pattern}` as const },
      })),
    ),
    thicknessRow(scope, 'tapeSize', 'tape-width', 'washi', t('panel.tapeWidth')),
  ];
}

/** Pen thickness and Highlighter thickness, as px sliders. */
export function thicknessRows(scope: PropScope): PanelRow[] {
  const { t } = scope;
  const rows: PanelRow[] = [];
  if (scope.has('stroke')) {
    rows.push(thicknessRow(scope, 'penSize', 'thickness', 'pen', t('panel.penThickness')));
  }
  if (scope.has('highlight')) {
    rows.push(
      thicknessRow(
        scope,
        'markSize',
        'marker-thickness',
        'highlighter',
        t('panel.markerThickness'),
      ),
    );
  }
  return rows;
}

/** A thickness (tape: width) row: the px control over `tool`'s range (prototype `thickStepper`). */
function thicknessRow(
  scope: PropScope,
  prop: 'penSize' | 'markSize' | 'tapeSize',
  id: string,
  tool: DrawingTool,
  label: string,
): PanelRow {
  const { editor, t, ids, elements } = scope;
  const chip = thicknessChip(
    { editor, t, ids, elements },
    tool,
    label,
    label,
    scope.value(prop),
    (size, gesture) => scope.set(prop, size, gesture),
  );
  return sizeRow({ ...chip, id });
}

/** Add a task and clear the done ones, for one selected to-do list. */
export function tasksRow(scope: PropScope): PanelRow | null {
  const { editor, t } = scope;
  const only = scope.elements.length === 1 ? scope.elements[0] : undefined;
  if (scope.kind !== 'selection' || only?.type !== 'todo') return null;
  return {
    id: 'tasks',
    label: t('panel.tasks'),
    segmented: true,
    entries: [
      button('add-task', t('menu.addTask'), { icon: 'plus', text: t('panel.tasks.add') }, () =>
        editor.addTodoItem(only.id, { edit: true }),
      ),
      button(
        'clear-done',
        t('menu.removeDone'),
        { icon: 'trash', text: t('panel.tasks.clearDone') },
        () => editor.removeDoneTodoItems(only.id),
      ),
    ],
  };
}

/**
 * Add a row or column; insert one beside the active cell; delete the active cell's row or column
 * (red, off with no active cell); move them (table-move.ts); show or hide the header row; and the
 * hint. For one selected table.
 */
export function tableRows(scope: PropScope): PanelRow[] {
  const { editor, t } = scope;
  const only = scope.elements.length === 1 ? scope.elements[0] : undefined;
  if (scope.kind !== 'selection' || only?.type !== 'table') return [];
  return [
    {
      id: 'table-structure',
      label: t('panel.tableStructure'),
      segmented: true,
      entries: [
        button('add-row', t('bubble.addRow'), { icon: 'add-row', text: t('panel.table.row') }, () =>
          editor.insertTableRow(only.id),
        ),
        button(
          'add-column',
          t('bubble.addColumn'),
          { icon: 'add-column', text: t('panel.table.column') },
          () => editor.insertTableColumn(only.id),
        ),
      ],
    },
    tableInsertRow(scope, only),
    tableDeleteRow(scope, only),
    tableMoveRow(scope, only),
    choiceRow(
      'header-row',
      t('menu.headerRow'),
      [
        { value: true, label: t('panel.header.showTip'), face: { text: t('panel.header.show') } },
        { value: false, label: t('panel.header.hideTip'), face: { text: t('panel.header.hide') } },
      ],
      only.header,
      (header) => editor.setTableHeader(only.id, { header }),
    ),
    hintRow('table-hint', t('panel.tableHint')),
  ];
}

// The structure row's second line: a row above or below, a column left or right, of the active
// cell (off with none; nothing goes above the header row). Icons only: four with text don't fit.
function tableInsertRow(scope: PropScope, table: Frozen<TableElement>): PanelRow {
  const { editor, t } = scope;
  return {
    id: 'table-insert',
    continues: true,
    segmented: true,
    entries: tableInserts(editor, t, table, activeCellOf(editor, table)).map((insert) =>
      button(insert.id, insert.tip, { icon: insert.icon }, insert.run, {
        disabled: insert.disabled,
      }),
    ),
  };
}

// The structure row's third line: the active cell's row or column goes (the prototype's red
// Row and Column). A table keeps one row and one column.
function tableDeleteRow(scope: PropScope, table: Frozen<TableElement>): PanelRow {
  const { editor, t } = scope;
  const cell = activeCellOf(editor, table);
  return {
    id: 'table-delete',
    continues: true,
    segmented: true,
    entries: [
      button(
        'delete-row',
        t('panel.table.deleteRowTip'),
        { icon: 'delete-row', text: t('panel.table.row') },
        () => cell && editor.deleteTableRow(table.id, cell.row),
        { danger: true, disabled: !cell || table.cells.length <= 1 },
      ),
      button(
        'delete-column',
        t('panel.table.deleteColumnTip'),
        { icon: 'delete-column', text: t('panel.table.column') },
        () => cell && editor.deleteTableColumn(table.id, cell.col),
        { danger: true, disabled: !cell || table.colWidths.length <= 1 },
      ),
    ],
  };
}
