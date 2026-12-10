// The panel's rows for particular blocks, the prototype's: Rotation, washi tape (Recall cover,
// colour, Pattern, Tape width), Pen and Highlighter thickness, a to-do list's Tasks, and a table's
// structure, Header row and hint. Pure.

import { MARKER_SIZES, PEN_SIZES, TAPE_PATTERNS, TAPE_SIZES } from '../../../drawing/settings';
import { canRotate, rotationOf } from '../../../model/geometry';
import type { Prop, PropScope, PropValues } from '../../props/scope';
import { hintRow, type PanelRow } from '../model';
import type { PaletteContext } from '../palette/row';
import { tapeColorRow } from './colors';
import { button, choiceRow, propRow } from './common';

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
    steps(scope, 'tapeSize', 'tape-width', t('panel.tapeWidth'), TAPE_SIZES, 'panel.widthStep'),
  ];
}

/** Pen thickness and Highlighter thickness, as S, M, L, XL. */
export function thicknessRows(scope: PropScope): PanelRow[] {
  const { t } = scope;
  const rows: PanelRow[] = [];
  if (scope.has('stroke')) {
    rows.push(steps(scope, 'penSize', 'thickness', t('panel.penThickness'), PEN_SIZES));
  }
  if (scope.has('highlight')) {
    rows.push(
      steps(scope, 'markSize', 'marker-thickness', t('panel.markerThickness'), MARKER_SIZES),
    );
  }
  return rows;
}

function steps<P extends Prop>(
  scope: PropScope,
  prop: P,
  id: string,
  label: string,
  sizes: Readonly<Record<string, number>>,
  name = 'bubble.thicknessStep',
): PanelRow {
  const options = Object.entries(sizes).map(([size, px]) => ({
    value: px as PropValues[P],
    label: scope.t(name, { size }),
    face: { text: size },
  }));
  const row = propRow(scope, prop, id, label, options);
  // The steps' ids are their names (size-M), not their px.
  return {
    ...row,
    entries: row.entries.map((e, i) => ({ ...e, id: `size-${Object.keys(sizes)[i]}` })),
  };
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

/** Add a row or column, show or hide the header row, and the hint, for one selected table. */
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
