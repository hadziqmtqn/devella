// The panel's colour rows, as the prototype names them: Ink color, Stroke, or Line and text color
// (with the colour picker as a 7th swatch), Background (with the picker), Sticky note color, Card
// color, Header row color, Highlighter color, Tape color and Text highlight. Pure.

import { FILL_SWATCHES, INK_SWATCHES, TAPE_SWATCHES } from '../../../color';
import { HIGHLIGHTS } from '../../../richtext/highlights';
import { NOTE_COLORS } from '../../../text/blocks';
import { TODO_COLORS } from '../../../todo/commands';
import { shownFill } from '../../props/fill-shown';
import type { PropScope } from '../../props/scope';
import type { PanelRow } from '../model';
import { colorRow } from './common';

/** Ink, the outline of shapes and lines, or a table's grid and text. */
export function inkRow(scope: PropScope): PanelRow | null {
  const { t, has } = scope;
  if (!['text', 'note', 'box', 'line', 'stroke', 'todo', 'table'].some((k) => has(k as never))) {
    return null;
  }
  const label =
    has('box') || has('line')
      ? t('bubble.stroke')
      : has('table')
        ? t('panel.lineTextColor')
        : t('bubble.ink');
  return colorRow(scope, 'ink', 'ink', label, INK_SWATCHES, true);
}

/** Background, its swatches as the canvas draws the selected shapes (dark tones on a dark desk). */
export function backgroundRow(scope: PropScope): PanelRow | null {
  if (!scope.has('box')) return null;
  const shown = scope.kind === 'selection' ? shownFill(scope.editor, scope.elements) : undefined;
  return colorRow(scope, 'fill', 'fill', scope.t('bubble.fill'), FILL_SWATCHES, true, shown);
}

export function noteColorRow(scope: PropScope): PanelRow | null {
  if (!scope.has('note')) return null;
  const colors = Object.values(NOTE_COLORS);
  return colorRow(scope, 'note', 'note-color', scope.t('bubble.noteColor'), colors);
}

export function cardColorRow(scope: PropScope): PanelRow | null {
  if (!scope.has('todo')) return null;
  const colors = Object.values(TODO_COLORS);
  return colorRow(scope, 'card', 'card-color', scope.t('bubble.cardColor'), colors);
}

/** The header row's colour; whether it shows is the Header row row's. */
export function headerColorRow(scope: PropScope): PanelRow | null {
  if (!scope.has('table')) return null;
  const colors = Object.values(NOTE_COLORS);
  return colorRow(scope, 'headerFill', 'header-color', scope.t('bubble.headerColor'), colors);
}

export function markerColorRow(scope: PropScope): PanelRow | null {
  if (!scope.has('highlight')) return null;
  const colors = Object.values(HIGHLIGHTS);
  return colorRow(scope, 'marker', 'marker-color', scope.t('bubble.markerColor'), colors);
}

export function tapeColorRow(scope: PropScope): PanelRow {
  return colorRow(scope, 'tapeColor', 'tape-color', scope.t('bubble.tapeColor'), TAPE_SWATCHES);
}

/**
 * Text highlight of text boxes, sticky notes and to-do lists. A tool has no highlight to keep for
 * the next block, so the row is for selected blocks only.
 */
export function textHighlightRow(scope: PropScope): PanelRow | null {
  const { has } = scope;
  if (scope.kind !== 'selection' || !(has('text') || has('note') || has('todo'))) return null;
  const colors = [null, ...Object.values(HIGHLIGHTS)];
  return colorRow(scope, 'textMark', 'highlight', scope.t('panel.highlight'), colors);
}
