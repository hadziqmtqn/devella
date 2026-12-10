// The panel's colour rows, as the prototype names them: Ink color, Stroke, or Line and text color,
// Background, Sticky note color, Card color, Header row color, Highlighter color, Tape color and
// Text highlight. Each is a palette row (palette/row.ts). Pure.

import { FILL_SWATCHES, INK_SWATCHES, TAPE_SWATCHES } from '../../../color';
import { HIGHLIGHTS } from '../../../richtext/highlights';
import { NOTE_COLORS } from '../../../text/blocks';
import { TODO_COLORS } from '../../../todo/commands';
import { shownFill } from '../../props/fill-shown';
import type { PropScope } from '../../props/scope';
import type { PanelRow } from '../model';
import type { PaletteContext } from '../palette/row';
import { colorRow } from './common';

/** Ink, the outline of shapes and lines, or a table's grid and text. */
export function inkRow(scope: PropScope, palette: PaletteContext): PanelRow | null {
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
  return colorRow(scope, palette, 'ink', 'ink', label, INK_SWATCHES);
}

/** Background, its swatches as the canvas draws the selected shapes (dark tones on a dark desk). */
export function backgroundRow(scope: PropScope, palette: PaletteContext): PanelRow | null {
  if (!scope.has('box')) return null;
  const shown = scope.kind === 'selection' ? shownFill(scope.editor, scope.elements) : undefined;
  return colorRow(scope, palette, 'fill', 'fill', scope.t('bubble.fill'), FILL_SWATCHES, shown);
}

export function noteColorRow(scope: PropScope, palette: PaletteContext): PanelRow | null {
  if (!scope.has('note')) return null;
  const colors = Object.values(NOTE_COLORS);
  return colorRow(scope, palette, 'note', 'note-color', scope.t('bubble.noteColor'), colors);
}

export function cardColorRow(scope: PropScope, palette: PaletteContext): PanelRow | null {
  if (!scope.has('todo')) return null;
  const colors = Object.values(TODO_COLORS);
  return colorRow(scope, palette, 'card', 'card-color', scope.t('bubble.cardColor'), colors);
}

/** The header row's colour; whether it shows is the Header row row's. */
export function headerColorRow(scope: PropScope, palette: PaletteContext): PanelRow | null {
  if (!scope.has('table')) return null;
  const colors = Object.values(NOTE_COLORS);
  return colorRow(
    scope,
    palette,
    'headerFill',
    'header-color',
    scope.t('bubble.headerColor'),
    colors,
  );
}

export function markerColorRow(scope: PropScope, palette: PaletteContext): PanelRow | null {
  if (!scope.has('highlight')) return null;
  const colors = Object.values(HIGHLIGHTS);
  return colorRow(scope, palette, 'marker', 'marker-color', scope.t('bubble.markerColor'), colors);
}

export function tapeColorRow(scope: PropScope, palette: PaletteContext): PanelRow {
  const label = scope.t('bubble.tapeColor');
  return colorRow(scope, palette, 'tapeColor', 'tape-color', label, TAPE_SWATCHES);
}

/**
 * Text highlight of text boxes, sticky notes and to-do lists. A tool has no highlight to keep for
 * the next block, so the row is for selected blocks only.
 */
export function textHighlightRow(scope: PropScope, palette: PaletteContext): PanelRow | null {
  const { has } = scope;
  if (scope.kind !== 'selection' || !(has('text') || has('note') || has('todo'))) return null;
  const colors = [null, ...Object.values(HIGHLIGHTS)];
  return colorRow(scope, palette, 'textMark', 'highlight', scope.t('panel.highlight'), colors);
}
