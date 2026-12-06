// Measuring text. Core lays text out without a DOM, so the measuring itself is injected: the
// editor uses Canvas 2D (`canvasMeasurer`), Node and tests use an estimate or a fake.

/** A font as text blocks store it: a family from the document and a size in px. */
export interface FontSpec {
  /** For example 'Patrick Hand'; `fontFamily` adds the fallbacks. */
  family: string;
  size: number;
  /** Bold text (rich text); regular when absent. */
  weight?: 'bold';
}

/** Measures text set in a font. The same fonts must be used to draw it. */
export interface TextMeasurer {
  /** Advance width of `text`, px. */
  width(text: string, font: FontSpec): number;
  /** Distances from the baseline to the font's top and bottom, px (as CSS lays out a line). */
  metrics(font: FontSpec): { ascent: number; descent: number };
}

/**
 * Behind every family: Patrick Hand (the default, bundled with Devella), then handwriting fonts
 * most systems have, then the generic family. Measuring and drawing use the same list.
 */
const FALLBACKS = [
  "'Patrick Hand'",
  "'Segoe Print'",
  "'Bradley Hand'",
  "'Chalkboard SE'",
  'cursive',
];

/** The system's interface font, for words the editor prints itself (labels, the watermark). */
export const UI_FONT = `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, system-ui, sans-serif`;

/** A CSS `font-family` list for a document's family, with fallbacks. */
export function fontFamily(family: string): string {
  const quoted = `'${family.replace(/[\\']/g, '\\$&')}'`;
  return [quoted, ...FALLBACKS.filter((f) => f !== quoted)].join(', ');
}

/** A CSS `font` shorthand, for Canvas 2D and the text editor. */
export function cssFont(font: FontSpec): string {
  return `${font.weight === 'bold' ? 'bold ' : ''}${font.size}px ${fontFamily(font.family)}`;
}

/**
 * Guesses widths from the number of characters (handwriting fonts average about half an em).
 * Used where nothing better is available: Node, a worker without OffscreenCanvas.
 */
export const estimateMeasurer: TextMeasurer = {
  width: (text, font) => Array.from(text).length * font.size * 0.5,
  metrics: (font) => ({ ascent: font.size * 0.8, descent: font.size * 0.25 }),
};

interface Context2D {
  font: string;
  measureText(text: string): {
    width: number;
    fontBoundingBoxAscent?: number;
    fontBoundingBoxDescent?: number;
  };
}

/**
 * Measures with Canvas 2D: an OffscreenCanvas where there is one (also in a worker), else a
 * `<canvas>` of `doc`. Null when neither exists.
 */
export function canvasMeasurer(doc?: globalThis.Document): TextMeasurer | null {
  let ctx: Context2D | null = null;
  try {
    if (typeof OffscreenCanvas === 'function') {
      ctx = new OffscreenCanvas(1, 1).getContext('2d') as Context2D | null;
    }
    ctx ??= (doc?.createElement?.('canvas').getContext?.('2d') as Context2D | null) ?? null;
  } catch {
    ctx = null;
  }
  if (!ctx) return null;
  const context = ctx;
  // Set every time: a context can keep the fallback it resolved before a web font loaded.
  const use = (font: FontSpec) => {
    context.font = cssFont(font);
  };
  return {
    width(text, font) {
      use(font);
      return context.measureText(text).width;
    },
    metrics(font) {
      use(font);
      const m = context.measureText('Hg');
      return {
        ascent: m.fontBoundingBoxAscent ?? font.size * 0.8,
        descent: m.fontBoundingBoxDescent ?? font.size * 0.25,
      };
    },
  };
}
