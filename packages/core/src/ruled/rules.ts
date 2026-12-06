// Where the rules of ruled paper are: the lines text sits on. One place for their geometry, so
// the paper drawing (render/paper.ts, notebook/), the text tool's preview and snapping all agree. Pure math
// on the document, so it runs without a DOM.

import type { Document, Sheet } from '../model';
import type { Point } from '../model/geometry';
import { notebookLayout } from '../notebook/layout';
import { sheetOrigins } from '../pages';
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
 * Where text sits on lines in one part of a sheet, in its own coordinates: rules every `spacing`
 * px from `first` to `last` (inclusive), for text written in the box `x1`–`x2`, `y1`–`y2`.
 * `left` is where text written at the left of the box starts (Lined paper's margin, a column's
 * inset).
 */
export interface RuleRegion {
  x1: number;
  x2: number;
  y1: number;
  y2: number;
  spacing: number;
  first: number;
  last: number;
  left?: number;
}

/**
 * The rules of Lined paper `spacing` px apart on a `width` × `height` sheet, or null when none
 * fit. Lines are drawn half a pixel above each multiple of the spacing, so a 1 px line covers
 * whole device pixels; text sits on the line's centre. Text above `y1`, in the header band, is
 * placed freely.
 */
export function linedRules(spacing: number, width: number, height: number): RuleRegion | null {
  if (!(spacing > 0) || !(height > 0)) return null;
  const first = Math.ceil((Math.min(LINED_TOP, height) + 0.5) / spacing) * spacing - 0.5;
  const last = Math.floor((height + 0.5) / spacing) * spacing - 0.5;
  if (last < first) return null;
  // As the prototype: the band one rule above the header's edge still writes on the first rule.
  const y1 = Math.min(LINED_TOP, height) - 2 * spacing;
  const left = LINED_MARGIN + MARGIN_INSET;
  return { x1: 0, x2: width, y1, y2: height, spacing, first, last, left };
}

/**
 * The regions of a sheet where text sits on lines: one for Lined paper, one per area of a
 * notebook layout (notebook/), none for paper without rules (Blank, Grid, Dotted, Cover).
 */
export function sheetRules(sheet: Frozen<Sheet>): readonly RuleRegion[] {
  const { template, spacing } = sheet.paper;
  if (template === 'lined') {
    const lined = linedRules(spacing, sheet.width, sheet.height);
    return lined ? [lined] : [];
  }
  return notebookLayout(sheet)?.regions ?? [];
}

/** The region of `sheet` that local point `p` writes in, if any. */
export function ruleRegionAt(sheet: Frozen<Sheet>, p: Point): RuleRegion | null {
  return (
    sheetRules(sheet).find((r) => p.x >= r.x1 && p.x <= r.x2 && p.y >= r.y1 && p.y <= r.y2) ?? null
  );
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
 * The ruled paper at world point `p`: a region of a sheet with rules, or a canvas with the Lined
 * template where no sheet is. Null on Blank, Grid and Dotted paper, and where a ruled sheet has
 * no lines (Lined paper's header band: text there is placed freely).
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
  const o = sheetOrigins(doc).get(sheet.id) ?? sheet;
  const region = ruleRegionAt(sheet, { x: p.x - o.x, y: p.y - o.y });
  if (!region) return null;
  return {
    sheetId: sheet.id,
    spacing: region.spacing,
    offset: o.y + region.first,
    top: o.y + region.first,
    bottom: o.y + region.last,
    right: o.x + region.x2,
    left: region.left === undefined ? undefined : o.x + region.left,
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
