// Paper: the sizes a page can have, a page's size and orientation, and what a new page's paper
// looks like.

import type { PaperSize, PaperTemplate, Sheet } from '../model';
import type { Frozen } from '../store';

/** A paper size with fixed dimensions (every `PaperSize` except `custom`). */
export type PaperSizeName = Exclude<PaperSize, 'custom'>;
/** `'a4'`, `'A4'` and `'Letter'` all work: the spec writes sizes the way people say them. */
export type PaperSizeInput = PaperSizeName | Uppercase<PaperSizeName> | Capitalize<PaperSizeName>;
export type Orientation = NonNullable<Sheet['orientation']>;

const MM = 96 / 25.4;

/** Portrait width and height in millimetres, from the spec's "Halaman dan ukuran kertas". */
export const PAPER_SIZES_MM: Readonly<Record<PaperSizeName, readonly [number, number]>> = {
  a3: [297, 420],
  a4: [210, 297],
  a5: [148, 210],
  b5: [176, 250],
  letter: [215.9, 279.4],
  legal: [215.9, 355.6],
  folio: [215, 330],
  square: [210, 210],
};

/** Width and height in px at 96 px per inch (zoom 1), rounded like the spec's table. */
export function paperSize(
  size: PaperSizeInput,
  orientation: Orientation = 'portrait',
): { width: number; height: number } {
  const [a, b] = PAPER_SIZES_MM[normalizeSize(size)].map((mm) => Math.round(mm * MM)) as [
    number,
    number,
  ];
  const short = Math.min(a, b);
  const long = Math.max(a, b);
  return orientation === 'landscape'
    ? { width: long, height: short }
    : { width: short, height: long };
}

/**
 * A sheet's size and orientation. Both fields are optional in the document; when missing they
 * come from the width and height (within 1 px of a known size), or `custom`.
 */
export function sheetSize(sheet: Frozen<Sheet>): { size: PaperSize; orientation: Orientation } {
  if (sheet.size) {
    return {
      size: sheet.size,
      orientation: sheet.orientation ?? (sheet.width > sheet.height ? 'landscape' : 'portrait'),
    };
  }
  for (const size of Object.keys(PAPER_SIZES_MM) as PaperSizeName[]) {
    for (const orientation of ['portrait', 'landscape'] as const) {
      const p = paperSize(size, orientation);
      if (Math.abs(p.width - sheet.width) <= 1 && Math.abs(p.height - sheet.height) <= 1) {
        return { size, orientation };
      }
    }
  }
  return { size: 'custom', orientation: sheet.width > sheet.height ? 'landscape' : 'portrait' };
}

/** Templates with rules that text sits on (ruled/rules.ts): Lined and the notebook layouts. */
export const RULED_TEMPLATES: ReadonlySet<PaperTemplate> = new Set<PaperTemplate>([
  'lined',
  'cornell',
  'daily',
  'weekly',
]);

/** Whether paper `template` has rules: text placed or moved on it snaps to them. */
export function hasRules(template: PaperTemplate): boolean {
  return RULED_TEMPLATES.has(template);
}

/** Line spacing and colour a paper template starts with (the prototype's values). */
export function paperDefaults(template: PaperTemplate): { spacing: number; lineColor: string } {
  return hasRules(template)
    ? { spacing: 32, lineColor: '#d6e0ef' }
    : { spacing: 24, lineColor: '#e2e5ee' };
}

/** A new page's paper colour. */
export const PAPER_COLOR = '#fffdf9';

/** Paper colours a page can pick (the prototype's), by name. */
export const PAPER_COLORS: Readonly<Record<string, string>> = Object.freeze({
  white: PAPER_COLOR,
  cream: '#fdf6e7',
  pink: '#fff0f4',
  blue: '#eef5ff',
  green: '#f0faf5',
});

/**
 * Colours the canvas background can pick besides automatic (`null`, which follows the theme): the
 * spec's seven, by name.
 */
export const CANVAS_COLORS: Readonly<Record<string, string>> = Object.freeze({
  ...PAPER_COLORS,
  lightGray: '#efeef5',
  dark: '#2a2738',
});
/** The cover colours (the spec's six), by name. */
export const COVER_COLORS: Readonly<Record<string, string>> = Object.freeze({
  navy: '#2f4a6d',
  forest: '#3d6b56',
  terracotta: '#b5563b',
  mustard: '#c98f22',
  blush: '#cf8296',
  charcoal: '#3a3542',
});

export type CoverPattern = NonNullable<Sheet['cover']>['pattern'];

/** The cover's cloth patterns (the spec's four). */
export const COVER_PATTERNS: readonly CoverPattern[] = Object.freeze([
  'plain',
  'linen',
  'dots',
  'stripes',
]);

/** A new cover's colour and pattern: navy linen. */
export const COVER = { color: '#2f4a6d', pattern: 'linen' } as const;

/**
 * A size as the spec writes it (`'A4'`, `'Letter'`) as a `PaperSizeName`. Throws a `RangeError`
 * for an unknown one.
 */
export function normalizeSize(size: string): PaperSizeName {
  const key = size.toLowerCase();
  if (!Object.hasOwn(PAPER_SIZES_MM, key)) throw new RangeError(`Unknown paper size "${size}"`);
  return key as PaperSizeName;
}
