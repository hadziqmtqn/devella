// Text layout without a DOM: line breaking with an injected measurer (see measure.ts), and a cache
// keyed by text, width and style, as the spec's "Performa" asks. When fonts finish loading the
// editor calls `resetTextLayouts`, and everything is measured again.

import { canvasMeasurer, estimateMeasurer, type FontSpec, type TextMeasurer } from './measure';

/** The style fields that decide where lines break. */
export interface LayoutStyle {
  font: string;
  fontSize: number;
  lineHeight: number;
  /**
   * Spacing of the ruled paper the text sits on (text boxes only): lines take whole rules and
   * every baseline sits on one (ruled/spacing.ts). Plain text layout ignores it.
   */
  ruled?: number;
}

/** Only the fields of `style` that decide where its lines go. */
export function layoutStyle(style: LayoutStyle): LayoutStyle {
  const { font, fontSize, lineHeight, ruled } = style;
  return ruled === undefined
    ? { font, fontSize, lineHeight }
    : { font, fontSize, lineHeight, ruled };
}

/** Whether text has its lines in the same places in `a` and in `b`. */
export function sameLayoutStyle(a: LayoutStyle, b: LayoutStyle): boolean {
  return (
    a.font === b.font &&
    a.fontSize === b.fontSize &&
    a.lineHeight === b.lineHeight &&
    a.ruled === b.ruled
  );
}

export interface TextLine {
  text: string;
  /** Advance width of `text`, px. */
  width: number;
}

export interface TextLayout {
  lines: readonly TextLine[];
  /** The widest line, px. */
  width: number;
  /** All lines, px: one line's height times their number (at least one line). */
  height: number;
  /** One line: font size × line height. */
  lineHeight: number;
  /** From the top of a line to its baseline: half the leading plus the ascent, as CSS sets it. */
  baseline: number;
}

/**
 * Breaks `text` into lines no wider than `maxWidth` (null: only at newlines). Lines break after
 * spaces; a word wider than the line breaks between characters. Spaces that end a line are
 * dropped, spaces that start one are kept.
 */
export function breakLines(
  text: string,
  maxWidth: number | null,
  width: (s: string) => number,
): string[] {
  return text.split('\n').flatMap((paragraph) => wrap(paragraph, maxWidth, width));
}

const trimEnd = (s: string) => s.replace(/\s+$/, '');

function wrap(paragraph: string, maxWidth: number | null, width: (s: string) => number): string[] {
  if (maxWidth === null) return [paragraph];
  const fits = (s: string) => width(trimEnd(s)) <= maxWidth;
  const out: string[] = [];
  let line = '';
  for (let token of paragraph.match(/^\s+|\S+\s*/g) ?? ['']) {
    if (fits(line + token)) {
      line += token;
      continue;
    }
    if (line) out.push(trimEnd(line));
    line = '';
    while (!fits(token)) {
      // The longest start of the word that fits, and at least one character: a character wider
      // than the line gets a line of its own.
      const chars = Array.from(token);
      if (chars.length <= 1) break;
      let lo = 1;
      let hi = chars.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (fits(chars.slice(0, mid).join(''))) lo = mid;
        else hi = mid - 1;
      }
      out.push(chars.slice(0, lo).join(''));
      token = chars.slice(lo).join('');
    }
    line = token;
  }
  out.push(trimEnd(line));
  return out;
}

let measurer: TextMeasurer = estimateMeasurer;
let generation = 0;
const layouts = new Map<string, TextLayout>();
const metrics = new Map<string, { ascent: number; descent: number }>();
/** Layouts kept; the oldest go first. 2,000 blocks and their edits fit. */
const LIMIT = 5000;

/**
 * Sets what measures text for every editor and export in this page or worker. Null goes back to
 * the estimate. Drops every cached layout.
 */
export function setTextMeasurer(next: TextMeasurer | null): void {
  measurer = next ?? estimateMeasurer;
  resetTextLayouts();
}

/** The measurer in use. */
export function textMeasurer(): TextMeasurer {
  return measurer;
}

/** Measures with Canvas 2D from now on, unless a measurer was set already. */
export function useCanvasMeasurer(doc?: globalThis.Document): void {
  if (measurer !== estimateMeasurer) return;
  const canvas = canvasMeasurer(doc);
  if (canvas) setTextMeasurer(canvas);
}

/** Forgets every layout, so text is measured again (after fonts load). */
export function resetTextLayouts(): void {
  layouts.clear();
  metrics.clear();
  generation += 1;
}

/** Goes up whenever cached layouts are dropped; drawings made before it changed are stale. */
export function textLayoutGeneration(): number {
  return generation;
}

/** Lines of `text` in `style`, no wider than `maxWidth` (null: as wide as the text). Cached. */
export function layoutText(text: string, style: LayoutStyle, maxWidth: number | null): TextLayout {
  // A width that is not a number (a malformed block) does not wrap, rather than never ending.
  if (maxWidth !== null && !Number.isFinite(maxWidth)) maxWidth = null;
  const key = `${style.font}\u0001${style.fontSize}\u0001${style.lineHeight}\u0001${maxWidth ?? ''}\u0001${text}`;
  const cached = layouts.get(key);
  if (cached) return cached;

  const font: FontSpec = { family: style.font, size: Math.max(1, style.fontSize) };
  const measure = (s: string) => measurer.width(s, font);
  const lines = breakLines(text, maxWidth, measure).map((line) => ({
    text: line,
    width: line ? measure(line) : 0,
  }));
  const lineHeight = font.size * style.lineHeight;
  const { ascent, descent } = fontMetrics(font);
  const layout: TextLayout = {
    lines,
    width: lines.reduce((widest, line) => Math.max(widest, line.width), 0),
    height: lineHeight * lines.length,
    lineHeight,
    baseline: (lineHeight - (ascent + descent)) / 2 + ascent,
  };
  if (layouts.size >= LIMIT) layouts.delete(layouts.keys().next().value as string);
  layouts.set(key, layout);
  return layout;
}

function fontMetrics(font: FontSpec): { ascent: number; descent: number } {
  const key = `${font.family}\u0001${font.size}`;
  let found = metrics.get(key);
  if (!found) {
    found = measurer.metrics(font);
    metrics.set(key, found);
  }
  return found;
}
