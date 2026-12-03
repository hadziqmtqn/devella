// The text inside a rectangle, ellipse or diamond: laid out with the text blocks' line breaking
// (text/layout.ts), wrapped to the label area, at the top or in the middle. Labels are plain
// text (spec: "Label shape … tetap teks biasa"), not Markdown.

import { AS_CHOSEN, type Palette } from '../color';
import type { ShapeElement, TextStyle } from '../model';
import type { Box } from '../model/geometry';
import type { Frozen } from '../store';
import { DEFAULT_TEXT_STYLE } from '../text/blocks';
import { layoutText, type TextLayout } from '../text/layout';
import { labelInk } from './color';
import { type BoxShape, labelArea } from './geometry';

export type ShapeLabel = NonNullable<ShapeElement['label']>;

/** Text style of a new label: the text default, centred. */
export const DEFAULT_LABEL_STYLE: Readonly<TextStyle> = Object.freeze({
  ...DEFAULT_TEXT_STYLE,
  align: 'center',
});

export interface LabelLayout {
  layout: TextLayout;
  /** Where the lines go: the label area's left and width, and the top of the first line. */
  box: Box;
  /** The style the label is drawn in on paper: `auto` ink resolved against a solid fill. */
  style: TextStyle;
}

/**
 * The label's colour as `palette` draws it: `auto` becomes `labelInk` (still `auto` without a
 * fill), a chosen colour goes through `palette.ink`.
 */
export function labelStyle(
  el: BoxShape,
  style: Frozen<TextStyle>,
  palette: Palette = AS_CHOSEN,
): TextStyle {
  const color = style.color === 'auto' ? labelInk(el, palette) : palette.ink(style.color);
  return { ...(style as TextStyle), color };
}

/**
 * `text` laid out in `el`'s label area in `style` (default: the label's own), in the parent's
 * coordinates before rotation. An empty text still has one line, where typing starts.
 */
export function labelLayout(
  el: BoxShape,
  text: string = el.label?.text ?? '',
  style: Frozen<TextStyle> = el.label?.style ?? DEFAULT_LABEL_STYLE,
): LabelLayout {
  const area = labelArea(el);
  const layout = layoutText(text, style, area.width);
  const height = Math.max(layout.height, layout.lineHeight);
  const top = el.label?.verticalAlign === 'top' ? area.y : area.y + (area.height - height) / 2;
  return {
    layout,
    box: { x: area.x, y: top, width: area.width, height },
    style: labelStyle(el, style),
  };
}

/**
 * The height `el` needs so its label fits inside, or its own height when it fits already (the
 * spec's "shape membesar otomatis bila teks tidak muat"; the prototype's `growToFit`).
 */
export function heightForLabel(el: BoxShape): number {
  const h = Math.abs(el.height);
  if (!el.label?.text) return h;
  const area = labelArea(el);
  const { height } = layoutText(el.label.text, el.label.style, area.width);
  if (height <= area.height) return h;
  const need =
    el.shape === 'rect' ? height + 20 : height / (1 - 2 * (el.shape === 'ellipse' ? 0.15 : 0.24));
  return Math.max(h, Math.ceil(need));
}
