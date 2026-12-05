// Text on the rules: where the text tool writes on ruled paper (the rule under the pointer, and
// the margin when the pointer is near it), and where a moved text box lands (its first baseline
// on the nearest rule). Pure math on the document; the tools use it through gesture.ts.

import type { Document, TextElement, TextStyle } from '../model';
import { localBox, type Point, rotationOf } from '../model/geometry';
import { sheetOrigins } from '../pages';
import { layoutRichText } from '../richtext/layout';
import type { Frozen } from '../store';
import { blockLayout } from '../text/blocks';
import { nearestRule, type RuledArea, ruleBelow, ruledAreaAt } from './rules';

/** World px right of where margin text starts within which writing starts at the margin. */
export const MARGIN_SNAP = 48;

/** Where the text tool writes on ruled paper: the start of the text, on rule `rule` (world). */
export interface RuledSpot {
  x: number;
  rule: number;
  spacing: number;
  /** The ruled area: the sheet (or the canvas) and its extent, for the preview. */
  area: RuledArea;
}

/**
 * Where a click at world point `p` writes: on the rule under it, starting at the margin when `p`
 * is left of it or near it. Null off ruled paper (Blank, Grid and Dotted pages do not snap).
 */
export function ruledSpot(doc: Frozen<Document>, p: Point): RuledSpot | null {
  const area = ruledAreaAt(doc, p);
  if (!area) return null;
  const atMargin = area.left !== undefined && p.x < area.left + MARGIN_SNAP;
  return {
    x: atMargin ? (area.left as number) : p.x,
    rule: ruleBelow(area, p.y),
    spacing: area.spacing,
    area,
  };
}

/** From the top of a new, empty text box in `style` on rules `spacing` apart to its baseline. */
export function firstBaseline(style: Frozen<TextStyle>, spacing: number): number {
  return layoutRichText('', { ...style, ruled: spacing }, null).baseline;
}

/**
 * A text box being moved (see `ruledMove`): how far it moves down so its first baseline sits on
 * the nearest rule there, and the rule spacing its style takes (null: no rules there, so its
 * lines go back to their normal spacing).
 */
export interface RuledMove {
  dy: number;
  ruled: number | null;
  /** The rule its baseline sits on (world), and the ruled area, for the preview. */
  rule: number | null;
  area: RuledArea | null;
}

/**
 * How `el`, moved by `dx`, `dy` (world px) from where the drag started, lands on the rules of
 * `doc`. Null for a turned text box, which is moved freely.
 */
export function ruledMove(
  doc: Frozen<Document>,
  el: Frozen<TextElement>,
  dx: number,
  dy: number,
): RuledMove | null {
  if (rotationOf(el)) return null;
  const o =
    el.parentId === null ? { x: 0, y: 0 } : (sheetOrigins(doc).get(el.parentId) ?? { x: 0, y: 0 });
  const box = localBox(el);
  const left = o.x + box.x + dx;
  const top = o.y + box.y + dy;
  // The paper under the start of the first line decides.
  const probe = top + (el.style.ruled ? blockLayout(el).baseline : el.style.fontSize);
  const area = ruledAreaAt(doc, { x: left + 1, y: probe });
  if (!area) return { dy, ruled: null, rule: null, area: null };
  const placed = el.style.ruled === area.spacing ? el : withRuled(el, area.spacing);
  const first = blockLayout(placed).baseline;
  const rule = nearestRule(area, top + first);
  return { dy: dy + rule - (top + first), ruled: area.spacing, rule, area };
}

function withRuled(el: Frozen<TextElement>, ruled: number): Frozen<TextElement> {
  return { ...el, style: { ...el.style, ruled } } as Frozen<TextElement>;
}
