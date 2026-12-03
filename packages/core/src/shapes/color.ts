// Colours derived from a shape's fill: the softer base under a pattern and the deeper shade its
// lines are drawn in, and the label's automatic ink against the fill. Pure functions on hex
// colours, as the prototype; anything that is not `#rrggbb` comes back unchanged.

import type { ShapeElement } from '../model';
import { luminance } from '../render/desk';
import { INK } from '../render/text';
import type { Frozen } from '../store';

/**
 * `hex` with its lightness replaced by `pickL(lightness, hue)` and its saturation kept within
 * `sMin`..`sMax` (greys stay grey). Lightness and saturation are 0..1, hue 0..360.
 */
export function tone(
  hex: string,
  pickL: (l: number, h: number) => number,
  sMin: number,
  sMax: number,
): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = Number.parseInt(m[1] as string, 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  const s0 = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  if (d) {
    h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const L = pickL(l, h);
  const S = d ? Math.min(sMax, Math.max(s0, sMin)) : 0;
  const C = (1 - Math.abs(2 * L - 1)) * S;
  const X = C * (1 - Math.abs(((h / 60) % 2) - 1));
  const M = L - C / 2;
  const [r1, g1, b1] =
    h < 60
      ? [C, X, 0]
      : h < 120
        ? [X, C, 0]
        : h < 180
          ? [0, C, X]
          : h < 240
            ? [0, X, C]
            : h < 300
              ? [X, 0, C]
              : [C, 0, X];
  const hex2 = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v + M)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${hex2(r1)}${hex2(g1)}${hex2(b1)}`;
}

/** The lines of a pattern fill: a deeper shade of the fill, soft like it yet still visible. */
export function hatchColor(fill: string): string {
  return tone(fill, (l, h) => Math.min(l, h > 35 && h < 75 ? 0.6 : 0.74), 0.6, 1);
}

/** The colour under a pattern: a softer version of the fill, so the lines on top read as a net. */
export function meshBase(fill: string): string {
  return tone(fill, (l) => Math.max(l, 0.95), 0, 1);
}

/** The fill style a shape is drawn with (`solid` when unset). */
export function fillStyleOf(el: Frozen<ShapeElement>): NonNullable<ShapeElement['fillStyle']> {
  return el.fillStyle ?? 'solid';
}

/**
 * A label's automatic ink against what it sits on: the fill, or for a pattern the soft base under
 * it (`meshBase`, light whatever the theme). Dark on a light colour, light on a dark one; `auto`,
 * the surface's ink (paper, canvas colour or theme), when the shape has no fill.
 */
export function labelInk(el: Frozen<ShapeElement>): string {
  if (!el.fill) return 'auto';
  const lum = luminance(fillStyleOf(el) === 'solid' ? el.fill : meshBase(el.fill));
  if (lum === null) return 'auto';
  return lum < 0.2 ? INK.light : INK.dark;
}
