// The order of a colour row's swatches (the prototype's `colorSection`): the fixed ones first
// (Automatic, None, Original colours), then the colour in use when it is none of the presets,
// the colours used last for this row, the favourites, the presets. Each colour once. Folded, the
// row shows six, and the colour in use is never one of those hidden. Pure.

/** How many swatches a folded row shows, the fixed ones included (the prototype's ROW_MAX). */
export const ROW_MAX = 6;

/** A colour of the row, or null (None, Original colours). `auto` is a colour here. */
export type Swatch = string | null;

export interface PaletteInput {
  /** The fixed swatches, always first and never hidden. */
  fixed: readonly Swatch[];
  presets: readonly Swatch[];
  /** The colour in use; undefined when the targets differ. */
  current: Swatch | undefined;
  recents: readonly string[];
  favorites: readonly string[];
  open: boolean;
}

export interface PaletteOrder {
  swatches: Swatch[];
  /** How many of `swatches` are fixed. */
  fixed: number;
  /** Some colours are hidden while folded. */
  more: boolean;
}

const key = (color: Swatch) => (color === null ? '\u0000none' : color.toLowerCase());

export function paletteOrder(input: PaletteInput): PaletteOrder {
  const { fixed, presets, current, recents, favorites, open } = input;
  const seen = new Set<string>();
  const out: Swatch[] = [];
  const add = (color: Swatch) => {
    const k = key(color);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(color === null ? null : color.toLowerCase());
  };
  for (const color of fixed) add(color);
  const custom =
    typeof current === 'string' && !presets.some((p) => p !== null && key(p) === key(current));
  if (custom) add(current);
  for (const color of recents) add(color);
  for (const color of favorites) add(color);
  for (const color of presets) add(color);
  const pinned = Math.min(fixed.length, out.length);
  const more = out.length > ROW_MAX;
  if (open || !more) return { swatches: out, fixed: pinned, more };
  if (current !== undefined) {
    const at = out.findIndex((c) => key(c) === key(current));
    if (at >= ROW_MAX) {
      const [active] = out.splice(at, 1);
      out.splice(pinned, 0, active as Swatch);
    }
  }
  return { swatches: out.slice(0, ROW_MAX), fixed: pinned, more };
}
