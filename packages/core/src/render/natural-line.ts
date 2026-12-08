// Natural handwriting on a plain line of text (to-do lists, table cells, shape labels): the
// attributes of its `<tspan>`, seeded by the block (and the cell or line) so it is drawn the same
// on every render and export. Upright at low detail, as rich text (upright.ts).

import { lineSeed, naturalAttrs } from '../handwriting/natural';
import { UPRIGHT_ROTATE } from './upright';

/** Natural letters for a block: its seed, and whether the letters stand upright. */
export interface NaturalLines {
  seed: string;
  upright: boolean;
}

/** The `<tspan>` attributes that draw line `index` (`text`, `size` px) naturally; none without. */
export function naturalLine(
  natural: NaturalLines | undefined,
  index: number,
  text: string,
  size: number,
): Record<string, string | undefined> {
  if (!natural) return {};
  const attrs = naturalAttrs(text, size, lineSeed(natural.seed, index, text));
  if (!attrs) return {};
  return {
    rotate: natural.upright ? undefined : attrs.rotate,
    [UPRIGHT_ROTATE]: natural.upright ? attrs.rotate : undefined,
    dy: attrs.dy,
  };
}
