// The words on a line or arrow: centred half-way along its path, upright whatever the line's
// angle, wrapped at 220 px, with a gap around them where the stroke is cut (the prototype's
// `lineLabelBox`). Laid out with the text blocks' line breaking; plain text, as shape labels.

import { AS_CHOSEN, type Palette } from '../color';
import type { ShapeElement, TextStyle } from '../model';
import type { Box } from '../model/geometry';
import type { Frozen } from '../store';
import { DEFAULT_TEXT_STYLE } from '../text/blocks';
import { layoutText, type TextLayout } from '../text/layout';
import { type LineShape, lineMidpoint } from './route';

/** Widest a line's label gets before it wraps, px. */
export const LINE_LABEL_MAX = 220;
/** Room between a label's words and the cut ends of the stroke, px (half of it above and below). */
export const LINE_LABEL_PAD = 6;

/** Text style of a new line label: the text default at 18 px, centred. */
export const DEFAULT_LINE_LABEL_STYLE: Readonly<TextStyle> = Object.freeze({
  ...DEFAULT_TEXT_STYLE,
  fontSize: 18,
  align: 'center',
});

export interface LineLabelLayout {
  layout: TextLayout;
  /** The words: its left and width, and the top of the first line. */
  box: Box;
  /** Where the stroke is cut. */
  gap: Box;
}

/** Whether `el` has a label with words in it. */
export function hasLineLabel(el: Frozen<ShapeElement>): boolean {
  return Boolean(el.label?.text.trim());
}

/**
 * `text` laid out at the middle of line `el`'s path in `style` (default: the label's own), in the
 * line's parent coordinates. An empty text still takes one line, where typing starts.
 */
export function lineLabelLayout(
  el: LineShape & Pick<Frozen<ShapeElement>, 'label'>,
  text: string = el.label?.text ?? '',
  style: Frozen<TextStyle> = el.label?.style ?? DEFAULT_LINE_LABEL_STYLE,
): LineLabelLayout {
  const layout = layoutText(text || ' ', style, LINE_LABEL_MAX);
  const width = Math.max(layout.width, style.fontSize * 0.6);
  const height = Math.max(layout.height, layout.lineHeight);
  const mid = lineMidpoint(el);
  const box = { x: mid.x - width / 2, y: mid.y - height / 2, width, height };
  return {
    layout,
    box,
    gap: {
      x: box.x - LINE_LABEL_PAD,
      y: box.y - LINE_LABEL_PAD / 2,
      width: width + 2 * LINE_LABEL_PAD,
      height: height + LINE_LABEL_PAD,
    },
  };
}

/** The label's style as `palette` draws it: a chosen colour through `palette.ink`, `auto` kept. */
export function lineLabelStyle(style: Frozen<TextStyle>, palette: Palette = AS_CHOSEN): TextStyle {
  return style.color === 'auto'
    ? (style as TextStyle)
    : { ...(style as TextStyle), color: palette.ink(style.color) };
}
