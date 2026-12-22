// Where an image block's parts go: the size a new picture starts at, the caption under it, and
// the block's box (the picture and its caption), which `localBox` uses so selection, rotation,
// hit tests and attached lines take the caption in. Runs without a DOM.

import type { ImageElement, TextStyle } from '../model';
import type { Box } from '../model/geometry';
import type { Frozen } from '../store/freeze';
import { DEFAULT_TEXT_STYLE } from '../text/blocks';
import { layoutText, type TextLayout } from '../text/layout';

/** A new picture fits in a box this size, px. */
export const IMAGE_FIT = 480;
/** A small icon is scaled up to this size, px. */
export const ICON_SIZE = 96;
/** The quick sizes of an icon used as a diagram node, px on its longest side (#262). */
export const ICON_QUICK_SIZES = [32, 48, 64] as const;
/** A picture placed on a page keeps this far from its edges, px. */
export const PAGE_MARGIN = 24;
/** Several pictures imported at once step down and right by this much each, px. */
export const CASCADE_STEP = 28;
/** Space between the picture and its caption, px. */
export const CAPTION_GAP = 6;

/** Text style of a new caption: the text default at 18 px, centred. */
export const DEFAULT_CAPTION_STYLE: Readonly<TextStyle> = Object.freeze({
  ...DEFAULT_TEXT_STYLE,
  fontSize: 18,
  align: 'center',
});

type Size = { width: number; height: number };

/**
 * The size a picture of `natural` size starts at: scaled down to fit 480 px, a small icon up to
 * 96 px, keeping its proportions, and on a page within the page's margins.
 */
export function initialImageSize(natural: Size, page?: Size): Size {
  const w = Math.max(1, natural.width);
  const h = Math.max(1, natural.height);
  const longest = Math.max(w, h);
  let k = longest > IMAGE_FIT ? IMAGE_FIT / longest : longest < ICON_SIZE ? ICON_SIZE / longest : 1;
  if (page) {
    const room = Math.min((page.width - 2 * PAGE_MARGIN) / w, (page.height - 2 * PAGE_MARGIN) / h);
    if (room > 0) k = Math.min(k, room);
  }
  return { width: w * k, height: h * k };
}

type Captioned = Pick<Frozen<ImageElement>, 'x' | 'y' | 'width' | 'height' | 'caption'>;

export interface CaptionLayout {
  layout: TextLayout;
  /** The caption's lines: the picture's left and width, and the top of the first line. */
  box: Box;
  style: Frozen<TextStyle>;
}

/**
 * `text` (default: the caption's own) laid out under the picture, wrapped at its width. An empty
 * text still takes one line, where typing starts.
 */
export function captionLayout(
  el: Captioned,
  text: string = el.caption?.text ?? '',
  style: Frozen<TextStyle> = el.caption?.style ?? DEFAULT_CAPTION_STYLE,
): CaptionLayout {
  const width = Math.max(1, el.width);
  const layout = layoutText(text, style, width);
  const height = Math.max(layout.height, layout.lineHeight);
  return {
    layout,
    box: { x: el.x, y: el.y + el.height + CAPTION_GAP, width, height },
    style,
  };
}

/** The picture alone, before rotation, in its parent's coordinates. */
export function pictureBox(el: Captioned): Box {
  return { x: el.x, y: el.y, width: el.width, height: el.height };
}

/** The block's box: the picture and, when it has one, the caption under it. */
export function imageBox(el: Captioned): Box {
  const box = pictureBox(el);
  if (!el.caption) return box;
  const caption = captionLayout(el).box;
  return { ...box, height: caption.y + caption.height - box.y };
}
