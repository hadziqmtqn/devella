// Text on the rules in the tools: the text tool's spot and preview under the pointer, and the
// select tool's move of one text box onto the rules (Alt: freely, and off the rules). The maths is
// in placement.ts; this turns it into what the tools take.

import type { Document, Element, TextElement } from '../model';
import type { Point } from '../model/geometry';
import { sheetOrigins } from '../pages';
import type { MoveSnap } from '../selection/tool';
import type { Frozen } from '../store';
import { type RuledSpot, ruledMove, ruledSpot } from './placement';
import { type RulePreview, rulePreview } from './preview';

/** Where the text tool writes at world point `p`, and its preview; null off ruled paper. */
export function textSpot(
  doc: Frozen<Document>,
  p: Point,
  fontSize: number,
): { spot: RuledSpot; preview: RulePreview } | null {
  const spot = ruledSpot(doc, p);
  if (!spot) return null;
  return { spot, preview: rulePreview(spot.area, spot.x, spot.rule, fontSize, true) };
}

/**
 * The select tool's move of `elements` by `dx`, `dy`: one text box that is not turned lands with
 * its first baseline on the nearest rule and takes the rules' spacing; off ruled paper, or with
 * Alt held, it moves freely and its lines go back to their normal spacing. Null for anything else.
 */
export function moveOnRules(
  doc: Frozen<Document>,
  elements: readonly Frozen<Element>[],
  dx: number,
  dy: number,
  alt: boolean,
): MoveSnap | null {
  const el = elements.length === 1 ? elements[0] : undefined;
  if (el?.type !== 'text') return null;
  const text = el as Frozen<TextElement>;
  const move = alt ? null : ruledMove(doc, text, dx, dy);
  // A turned text box moves as any block.
  if (!alt && move === null) return null;
  const ruled = move?.ruled ?? null;
  const edit = (copy: Element) => {
    if (copy.type !== 'text') return;
    if (ruled === null) delete copy.style.ruled;
    else copy.style.ruled = ruled;
  };
  if (!move?.area || move.rule === null) return { edit };
  const o = el.parentId === null ? undefined : sheetOrigins(doc).get(el.parentId);
  const left = (o?.x ?? 0) + el.x + dx;
  return {
    dy: move.dy,
    edit,
    overlay: { rule: rulePreview(move.area, left, move.rule, 0, false) },
  };
}
