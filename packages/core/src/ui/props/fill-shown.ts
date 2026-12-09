// How the Background swatches show a colour: as the canvas draws the selected shapes' fill (the
// prototype's `fillDark`). Shapes loose on a dark desk get a dark tone of their fill
// (color/palette.ts), so there the swatches show that tone, not the light colour they keep on
// paper. Reads the document and theme through the public editor API only.

import type { Editor } from '../../api';
import { canvasTone, paletteFor } from '../../color';
import type { Element } from '../../model';
import { isBoxShape } from '../../shapes/geometry';
import type { Frozen } from '../../store';

/** A fill colour as a swatch shows it. */
export type ShownFill = (color: string | null) => string | null;

const asChosen: ShownFill = (color) => color;

/**
 * The fill colours as drawn for `elements`: dark tones when one of the selected rectangles,
 * ellipses or diamonds is loose on a dark desk, else the colours as chosen.
 */
export function shownFill(editor: Editor, elements: readonly Frozen<Element>[]): ShownFill {
  if (!elements.some((el) => isBoxShape(el) && el.parentId === null)) return asChosen;
  const canvas = editor.getDocument().canvas;
  const palette = paletteFor(canvasTone(canvas.color, editor.getResolvedTheme()));
  if (!palette.dark) return asChosen;
  return (color) => (color === null ? null : palette.fill(color));
}
