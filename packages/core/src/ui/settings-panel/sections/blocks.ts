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
import type { PaletteContext } from '../palette/row';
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
  lineHeadRows,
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
export function styleSections(
  scope: PropScope,
  extras: TextExtras,
  palette: PaletteContext,
): PanelSection[] {
  const style: (PanelRow | null)[] = [
    shapeKindRow(scope),
    inkRow(scope, palette),
    backgroundRow(scope, palette),
    edgesRow(scope),
    fillStyleRow(scope),
    attachedRow(scope),
    noteColorRow(scope, palette),
    cardColorRow(scope, palette),
    headerColorRow(scope, palette),
    rotationRow(scope),
    ...pictureRows(scope, palette),
    ...tapeRows(scope, palette),
    markerColorRow(scope, palette),
    ...writingRows(scope),
    formatRow(scope, extras),
    listRow(scope, extras),
    checkStyleRow(scope),
    textHighlightRow(scope, palette),
    tasksRow(scope),
    ...tableRows(scope),
    lineTypeRow(scope),
    ...lineHeadRows(scope),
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
function pictureRows(scope: PropScope, palette: PaletteContext): PanelRow[] {
  if (scope.kind !== 'selection' || !scope.has('image')) return [];
  const pictures = scope.elements.filter((el): el is Frozen<ImageElement> => el.type === 'image');
  const ids = pictures.map((el) => el.id);
  return imageRows({ editor: scope.editor, t: scope.t, ids, elements: pictures }, palette);
}
