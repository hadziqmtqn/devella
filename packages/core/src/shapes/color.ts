// A shape's fill style and its label's automatic ink against the fill as drawn. The tones
// themselves (pattern base and lines, dark tones on a dark canvas) come from the colour module.

import { AS_CHOSEN, luminance, type Palette } from '../color';
import type { ShapeElement } from '../model';
import { INK } from '../render/text';
import type { Frozen } from '../store';

/** The fill style a shape is drawn with (`solid` when unset). */
export function fillStyleOf(el: Frozen<ShapeElement>): NonNullable<ShapeElement['fillStyle']> {
  return el.fillStyle ?? 'solid';
}

/**
 * A label's automatic ink against what it sits on as `palette` draws it: the fill, or for a
 * pattern the soft base under it (light on paper, a dark tone on a dark canvas). Dark on a light
 * colour, light on a dark one; `auto`, the surface's ink (paper, canvas colour or theme), when
 * the shape has no fill.
 */
export function labelInk(el: Frozen<ShapeElement>, palette: Palette = AS_CHOSEN): string {
  if (!el.fill) return 'auto';
  const under = fillStyleOf(el) === 'solid' ? palette.fill(el.fill) : palette.patternBase(el.fill);
  const lum = luminance(under);
  if (lum === null) return 'auto';
  return lum < 0.2 ? INK.light : INK.dark;
}
