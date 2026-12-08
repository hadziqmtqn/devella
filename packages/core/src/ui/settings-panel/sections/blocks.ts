// The panel's sections for selected blocks or a tool's defaults, in the prototype's order
// (`renderPanel`): Shape, Ink or Stroke, Background, Edges, Fill style, Attached with, the block
// colours, Rotation, the picture's rows, washi tape, Highlighter color, writing (font, size,
// handwriting feel, alignment), Format, List, Check style, Text highlight, Tasks, the table's
// rows, the line's, Stroke style, Sloppiness, thickness; then Align, Distribute and Group, and
// the footer. A mixed selection shows every row any of its kinds has. Pure.

import type { ImageElement } from '../../../model';
import type { Frozen } from '../../../store';
import type { PropScope } from '../../props/scope';
import { type PanelRow, type PanelSection, section } from '../model';
import { arrangeRows, footerRow } from '../rows/arrange';
import { rotationRow, tableRows, tapeRows, tasksRow, thicknessRows } from '../rows/blocks';
import {
  backgroundRow,
  cardColorRow,
  headerColorRow,
  inkRow,
  markerColorRow,
  noteColorRow,
  textHighlightRow,
} from '../rows/colors';
import {
  edgesRow,
  fillStyleRow,
  lineShapeRows,
  lineTypeRow,
  shapeKindRow,
  sloppinessRow,
  strokeStyleRow,
} from '../rows/outline';
import {
  attachedRow,
  checkStyleRow,
  formatRow,
  listRow,
  type TextExtras,
  writingRows,
} from '../rows/text';
import { imageRows } from './image';

/** The sections for `scope`: its style, then (for a selection) arranging and the footer. */
export function styleSections(scope: PropScope, extras: TextExtras): PanelSection[] {
  const style: (PanelRow | null)[] = [
    shapeKindRow(scope),
    inkRow(scope),
    backgroundRow(scope),
    edgesRow(scope),
    fillStyleRow(scope),
    attachedRow(scope),
    noteColorRow(scope),
    cardColorRow(scope),
    headerColorRow(scope),
    rotationRow(scope),
    ...pictureRows(scope),
    ...tapeRows(scope),
    markerColorRow(scope),
    ...writingRows(scope),
    formatRow(scope, extras),
    listRow(scope, extras),
    checkStyleRow(scope),
    textHighlightRow(scope),
    tasksRow(scope),
    ...tableRows(scope),
    lineTypeRow(scope),
    ...lineShapeRows(scope),
    strokeStyleRow(scope),
    sloppinessRow(scope),
    ...thicknessRows(scope),
  ];
  return [
    ...section('block', style),
    ...section('arrange', arrangeRows(scope, extras.mac)),
    ...section('footer', [footerRow(scope, extras.mac)]),
  ];
}

// Caption, Tint and Picture, for selected pictures.
function pictureRows(scope: PropScope): PanelRow[] {
  if (scope.kind !== 'selection' || !scope.has('image')) return [];
  const pictures = scope.elements.filter((el): el is Frozen<ImageElement> => el.type === 'image');
  const ids = pictures.map((el) => el.id);
  return imageRows({ editor: scope.editor, t: scope.t, ids, elements: pictures });
}
