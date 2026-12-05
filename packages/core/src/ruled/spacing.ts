// Line spacing of text on ruled paper (the spec's "Teks di atas garis"): a line of text takes a
// whole number of rules, and every baseline sits on one. Pure math, used by the rich text layout
// (richtext/layout.ts), the typing surface (richtext/dom.ts) and placement.

/** A line of text should be about this many times its font size tall… */
export const RULED_IDEAL = 1.3;
/** …and never tighter than this. */
export const RULED_MIN = 0.95;
/**
 * How many rules `spacing` px apart one line of text `size` px tall takes: the count whose height
 * is closest to 1.3 × `size`, but no less than 0.95 × `size`, and at least one. On Lined paper
 * (32 px) the S, M and L sizes take one rule and XL two.
 */
export function rulesPerLine(size: number, spacing: number): number {
  if (!(spacing > 0) || !(size > 0)) return 1;
  const least = Math.max(1, Math.ceil((RULED_MIN * size) / spacing - 1e-9));
  return Math.max(least, Math.round((RULED_IDEAL * size) / spacing));
}

/** One ruled line's box: its height and, from its top, its baseline (which sits on a rule). */
export interface RuledLine {
  height: number;
  baseline: number;
}

/**
 * Room under every baseline, as a share of the rule spacing. It does not depend on the font's
 * measured ascent and descent: a font that loads late (and measures differently) never moves a
 * baseline off its rule. A quarter of 32 px is about where CSS puts the baseline of M text.
 */
export const RULED_GAP = 0.25;

/**
 * A line of text `size` px tall on rules `spacing` px apart. Every line leaves the same room under
 * its baseline, so when lines of any size (headings too) are stacked from a rule, all their
 * baselines land on rules.
 */
export function ruledLine(size: number, spacing: number): RuledLine {
  const height = rulesPerLine(size, spacing) * spacing;
  return { height, baseline: height - spacing * RULED_GAP };
}

/** A usable rule spacing from a text style's `ruled` field, or null when it has none. */
export function ruledSpacing(ruled: number | undefined): number | null {
  return typeof ruled === 'number' && Number.isFinite(ruled) && ruled > 0 ? ruled : null;
}
