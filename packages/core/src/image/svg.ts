// SVG import: the sanitizer the host passes in (CLAUDE.md, rule 3: without one, SVG imports are
// refused, never let through unsanitized), the size an SVG asks for, and whether it is drawn in
// one colour (then a tint can recolour it). SVG is always shown as an image, never put into the
// DOM. Reads the text with regular expressions: runs without a DOM.

/**
 * Cleans an SVG's text for display: removes scripts, event handlers, `foreignObject` and outside
 * references, and returns the clean text. Throws (or rejects) for a file it will not pass; an
 * `ImageImportError` it throws keeps its problem (`svg-unusable` when nothing usable is left).
 * `@devella/web` passes DOMPurify with its SVG profile.
 */
export type SvgSanitizer = (svg: string) => string | Promise<string>;

/** Size of an SVG with neither a usable width and height nor a view box, px. */
const FALLBACK_SIZE = 300;

const rootTag = (svg: string): string => /<svg\b[^>]*>/i.exec(svg)?.[0] ?? '';

function attr(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return match ? (match[1] ?? match[2]) : undefined;
}

// A length in px: plain numbers and `px`; percentages and other units say nothing here.
function pixels(value: string | undefined): number | null {
  const match = value && /^\s*([0-9]*\.?[0-9]+)\s*(px)?\s*$/i.exec(value);
  const n = match ? Number(match[1]) : Number.NaN;
  return n > 0 ? n : null;
}

/** The size `svg` asks for: its width and height, else its view box, else 300 × 300. */
export function svgSize(svg: string): { width: number; height: number } {
  const tag = rootTag(svg);
  const width = pixels(attr(tag, 'width'));
  const height = pixels(attr(tag, 'height'));
  const box = (attr(tag, 'viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const [vw, vh] = [box[2] ?? Number.NaN, box[3] ?? Number.NaN];
  const ratio = vw > 0 && vh > 0 ? vw / vh : null;
  if (width && height) return { width, height };
  if (width && ratio) return { width, height: width / ratio };
  if (height && ratio) return { width: height * ratio, height };
  if (ratio) return { width: vw, height: vh };
  return { width: width ?? FALLBACK_SIZE, height: height ?? FALLBACK_SIZE };
}

// Values that are not a colour of their own.
const NOT_A_COLOR = /^(none|transparent|currentcolor|inherit|initial|unset|url\(.*\))$/i;
const PAINT =
  /(?:\b(fill|stroke|stop-color|flood-color|color)\s*=\s*(?:"([^"]*)"|'([^']*)'))|(?:\b(fill|stroke|stop-color|flood-color|color)\s*:\s*([^;"'}]+))/gi;

/**
 * Whether `svg` paints in at most one colour (shapes without a fill are black, which counts as
 * one), so tinting it keeps its look. Gradients and pictures inside count as many colours.
 */
export function isMonochrome(svg: string): boolean {
  if (/<(linearGradient|radialGradient|image|pattern)\b/i.test(svg)) return false;
  const colors = new Set<string>();
  for (const match of svg.matchAll(PAINT)) {
    const value = (match[2] ?? match[3] ?? match[5] ?? '').trim().toLowerCase();
    if (!value || NOT_A_COLOR.test(value)) continue;
    colors.add(normalHex(value));
    if (colors.size > 1) return false;
  }
  return true;
}

// #abc and #aabbcc are the same colour.
function normalHex(value: string): string {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(value);
  return short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : value;
}
