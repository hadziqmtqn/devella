// The colours an element is drawn in, by what it sits on. On paper and on a light canvas every
// colour shows as chosen. On a dark canvas, elements outside a sheet take tones derived from the
// same hue (spec, "Bentuk dan warna"), so pastel fills don't glare on a dark desk:
//
// - solid fills (shapes, sticky notes, to-do cards, table headers) become a dark tone, lightness 19%;
// - a pattern fill's base becomes 15% and its lines 34%; a solid fill's loose shading 30%;
// - borders, lines and text darker than luminance 0.25 are lightened to lightness 72%, so a bright
//   red border stands on a deep red fill.
//
// Saturation is kept within a band per rule (as the prototype's `shownFill`, `meshBase`,
// `hatchPath`, `shadePath` and `brighten`), so a dark tone stays a colour and a lightened ink stays readable.

import { luminance, tone } from './parse';

/** How light a surface is: a canvas, a paper or anything else colours are drawn on. */
export type Tone = 'light' | 'dark';

/** Surfaces darker than this luminance are dark (automatic ink turns light on them). */
export const DARK_BELOW = 0.2;
/** On a dark canvas, borders, lines and text darker than this luminance are lightened. */
export const INK_DARK_BELOW = 0.25;

/** The tone of an opaque colour, or null for transparent and unreadable colours. */
export function toneOfColor(color: string): Tone | null {
  const lum = luminance(color);
  if (lum === null) return null;
  return lum < DARK_BELOW ? 'dark' : 'light';
}

/**
 * The canvas's tone: from its own colour, or `theme` (the tone the editor's theme gives the desk)
 * when it has none (`null`), or a colour that cannot be read.
 */
export function canvasTone(color: string | null, theme: Tone): Tone {
  return (color === null ? null : toneOfColor(color)) ?? theme;
}

/**
 * The colours one element is drawn in. Renderers pass every colour they draw through it, so a
 * block drawn on paper or loose on a light canvas keeps its colours and one loose on a dark canvas
 * gets the derived tones. `auto` and other non-hex colours pass through unchanged.
 *
 * Lines and arrows (#15) draw their stroke with `ink`, and their label like a shape's label.
 */
export interface Palette {
  /** True when colours are derived for a dark canvas. */
  readonly dark: boolean;
  /** A solid fill: a shape's fill, a sticky note or to-do card, a table's header row. */
  fill(color: string): string;
  /** The soft colour under a pattern fill (hachure, cross-hatch, dots) of `color`. */
  patternBase(color: string): string;
  /** The lines or dots of a pattern fill of `color`. */
  patternLine(color: string): string;
  /** The loose shading strokes over a hand-drawn solid fill of `color`. */
  shadeLine(color: string): string;
  /** A border, line or text colour. */
  ink(color: string): string;
}

// Colours repeat (a palette has a dozen swatches), so each rule remembers what it worked out.
function remembered(rule: (color: string) => string): (color: string) => string {
  const known = new Map<string, string>();
  return (color) => {
    let shown = known.get(color);
    if (shown === undefined) {
      if (known.size >= 256) known.clear();
      shown = rule(color);
      known.set(color, shown);
    }
    return shown;
  };
}

const same = (color: string) => color;

// A deeper shade of a fill, soft like it yet still visible (yellows go deeper still): the
// prototype's `hatchColor`.
const deeper = remembered((color) =>
  tone(color, (l, h) => Math.min(l, h > 35 && h < 75 ? 0.6 : 0.74), 0.6, 1),
);

/** Colours as chosen: on paper, and loose on a light canvas. */
export const AS_CHOSEN: Palette = Object.freeze({
  dark: false,
  fill: same,
  // A softer version of the fill, so the lines on top read as a net.
  patternBase: remembered((color) => tone(color, (l) => Math.max(l, 0.95), 0, 1)),
  patternLine: deeper,
  shadeLine: deeper,
  ink: same,
});

/** Derived tones for elements outside a sheet on a dark canvas. */
export const DARK_CANVAS: Palette = Object.freeze({
  dark: true,
  fill: remembered((color) => tone(color, () => 0.19, 0.22, 0.4)),
  patternBase: remembered((color) => tone(color, () => 0.15, 0.2, 0.35)),
  patternLine: remembered((color) => tone(color, () => 0.34, 0.3, 0.5)),
  shadeLine: remembered((color) => tone(color, () => 0.3, 0.3, 0.5)),
  ink: remembered((color) =>
    (luminance(color) ?? 1) < INK_DARK_BELOW
      ? tone(color, (l) => Math.max(l, 0.72), 0.45, 1)
      : color,
  ),
});

/** The palette for elements loose on a canvas of `canvas` tone. */
export function paletteFor(canvas: Tone): Palette {
  return canvas === 'dark' ? DARK_CANVAS : AS_CHOSEN;
}
