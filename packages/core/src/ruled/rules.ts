// Where the rules of ruled paper are: the lines text sits on. One place for their geometry, so
// the paper drawing (render/paper.ts), the text tool's preview and snapping all agree. Pure math
// on the document, so it runs without a DOM.

import type { Document, PaperTemplate, Sheet } from '../model';
import type { Point } from '../model/geometry';
import { hasRules, sheetOrigins } from '../pages';
import { sheetAt } from '../selection/commands';
import type { Frozen } from '../store';

/** Lined paper leaves a header band free and has a margin line, as in the prototype. */
export const LINED_TOP = 96;
export const LINED_MARGIN = 72;
/** Text written at the margin starts this far right of the margin line. */
export const MARGIN_INSET = 10;
/** Rule spacing of a canvas with the Lined template, world px. */
export const CANVAS_RULE_SPACING = 32;

/**
 * The rules of one sheet, in its own coordinates: every `spacing` px from `first` to `last`
 * (inclusive). Text is written on them from `from` down (above it, in the header band, it is
 * placed freely). `left` is where text written at the margin starts, when the paper has one.
 */
export interface SheetRules {
  spacing: number;
  first: number;
  last: number;
  from: number;
  left?: number;
}

/**
 * The rules of a sheet with paper `template`, `spacing` px apart, `width` × `height`: null when
 * the template has no rules (Blank, Grid, Dotted, Cover). Lines are drawn half a pixel above
 * each multiple of the spacing, so a 1 px line covers whole device pixels; text sits on the
 * line's centre. Cornell, Daily and Weekly share Lined's rules until their own layouts are drawn
 * (M5); a template only needs to be in `RULED_TEMPLATES` to get snapping.
 */
export function rulesOf(
  template: PaperTemplate,
  spacing: number,
  height: number,
): SheetRules | null {
  if (!hasRules(template) || !(spacing > 0) || !(height > 0)) return null;
  const first = Math.ceil((Math.min(LINED_TOP, height) + 0.5) / spacing) * spacing - 0.5;
  const last = Math.floor((height + 0.5) / spacing) * spacing - 0.5;
  if (last < first) return null;
  // As the prototype: the band one rule above the header's edge still writes on the first rule.
  const from = Math.min(LINED_TOP, height) - 2 * spacing;
  return { spacing, first, last, from, left: LINED_MARGIN + MARGIN_INSET };
}

/** `rulesOf` for a sheet. */
export function sheetRules(sheet: Frozen<Sheet>): SheetRules | null {
  return rulesOf(sheet.paper.template, sheet.paper.spacing, sheet.height);
}

/**
 * Ruled paper under a point, in world coordinates: rules every `spacing` px through `offset`,
 * from `top` to `bottom` (either infinite on the canvas), and `left`, where text written at the
 * margin starts, if the paper has a margin. `sheetId` is the sheet (null: the canvas); `right`
 * is the sheet's right edge (infinite on the canvas).
 */
export interface RuledArea {
  sheetId: string | null;
  spacing: number;
  offset: number;
  top: number;
  bottom: number;
  right: number;
  left?: number;
}

/**
 * The ruled paper at world point `p`: a sheet with rules, or a canvas with the Lined template
 * where no sheet is. Null on Blank, Grid and Dotted paper, and on a sheet's header band above its
 * first rule (text there is placed freely).
 */
export function ruledAreaAt(doc: Frozen<Document>, p: Point): RuledArea | null {
  const sheet = sheetAt(doc, p);
  if (!sheet) {
    if (doc.canvas.template !== 'lined') return null;
    // The desk draws its lines half a pixel below each multiple of the spacing.
    const spacing = CANVAS_RULE_SPACING;
    return {
      sheetId: null,
      spacing,
      offset: 0.5,
      top: -Infinity,
      bottom: Infinity,
      right: Infinity,
    };
  }
  const rules = sheetRules(sheet);
  if (!rules) return null;
  const o = sheetOrigins(doc).get(sheet.id) ?? sheet;
  if (p.y < o.y + rules.from) return null;
  return {
    sheetId: sheet.id,
    spacing: rules.spacing,
    offset: o.y + rules.first,
    top: o.y + rules.first,
    bottom: o.y + rules.last,
    right: o.x + sheet.width,
    left: rules.left === undefined ? undefined : o.x + rules.left,
  };
}

/** The rule of `area` nearest to world y `y`. */
export function nearestRule(area: RuledArea, y: number): number {
  const { spacing, offset, top, bottom } = area;
  const k = Math.round((y - offset) / spacing);
  return Math.min(bottom, Math.max(top, offset + k * spacing));
}

/**
 * The rule a click at world y `y` writes on: the first at or below it, or one just above it (less
 * than 15% of a rule), as the prototype.
 */
export function ruleBelow(area: RuledArea, y: number): number {
  const { spacing, offset, top, bottom } = area;
  const k = Math.ceil((y - spacing * 0.15 - offset) / spacing - 1e-9);
  return Math.min(bottom, Math.max(top, offset + k * spacing));
}
