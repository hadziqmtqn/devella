// Putting ink in the document and taking it out: Draft functions, so each runs inside one store
// change (one undo step). A stroke belongs to the sheet it starts on, in that sheet's coordinates
// (clipped to the paper, as other blocks on it), or to the canvas when it starts off every sheet.
// Its x, y is the top-left of its points, which are stored relative to it, rounded to hundredths.

import { newId } from '../model/create';
import { type Box, intersects, localBox, type Point, roughBox } from '../model/geometry';
import type { Document, Element, HighlightElement, Sheet, StrokeElement } from '../model/types';
import { sheetOrigins } from '../pages';
import { deleteElements, sheetAt } from '../selection/commands';
import { maxZ } from '../selection/duplicate';
import type { Draft, Frozen } from '../store';
import { isInk } from './eraser';

/** The drawing tools that leave freehand ink. */
export type InkKind = 'pen' | 'highlighter';

/** How see-through a new highlighter stroke is: its colour shows the paper's lines through. */
export const HIGHLIGHT_OPACITY = 0.7;

/** A finished stroke to add, in world coordinates. */
export interface InkStroke {
  kind: InkKind;
  /** `[x, y, pressure]` (highlighter strokes ignore the pressure). */
  points: readonly (readonly number[])[];
  /** Hex, or `auto` for the pen. */
  color: string;
  size: number;
}

/** Where a stroke starting at `start` goes: the sheet under it (or none) and where it is drawn. */
export function inkTarget(
  doc: Frozen<Document>,
  start: Point,
): { sheet: Frozen<Sheet> | undefined; origin: Point } {
  const sheet = sheetAt(doc, start);
  const origin = sheet ? (sheetOrigins(doc).get(sheet.id) ?? sheet) : { x: 0, y: 0 };
  return { sheet, origin: { x: origin.x, y: origin.y } };
}

const round = (v: number) => Math.round(v * 100) / 100;

/** Adds `ink` as a pen or highlighter stroke. Returns its id, or null when it has no points. */
export function addInk(draft: Draft, ink: InkStroke): string | null {
  const first = ink.points[0];
  if (!first) return null;
  const doc = draft.document;
  const { sheet, origin } = inkTarget(doc, { x: first[0] ?? 0, y: first[1] ?? 0 });
  let minX = Infinity;
  let minY = Infinity;
  for (const p of ink.points) {
    minX = Math.min(minX, p[0] ?? 0);
    minY = Math.min(minY, p[1] ?? 0);
  }
  const parentId = sheet?.id ?? null;
  const base = {
    id: newId('el'),
    parentId,
    x: round(minX - origin.x),
    y: round(minY - origin.y),
    rotation: 0,
    z: 0,
    locked: false,
    color: ink.color,
    size: ink.size,
  };
  const rel = (p: readonly number[]) => [round((p[0] ?? 0) - minX), round((p[1] ?? 0) - minY)];
  let el: StrokeElement | HighlightElement;
  if (ink.kind === 'pen') {
    const points = ink.points.map(
      (p) => [...rel(p), round(p[2] ?? 0.5)] as [number, number, number],
    );
    el = { ...base, type: 'stroke', tool: 'pen', points };
    el.z = maxZ(doc.elements, parentId) + 1;
  } else {
    const points = ink.points.map((p) => rel(p) as [number, number]);
    el = { ...base, type: 'highlight', opacity: HIGHLIGHT_OPACITY, points };
    el.z = highlightZ(doc.elements, parentId, roughBox(el as Frozen<HighlightElement>));
  }
  draft.addElement(el);
  return el.id;
}

// Text a highlighter stroke covers stays crisp: the stroke goes under it (spec, "Stabilo": drawn
// under the text). Writing counts as text: typed text boxes and pen strokes. It goes just below
// the lowest of those it overlaps, so it stays above what they sit on (a sticky note, a shape).
// Over no text it goes on top, like any new block.
const WRITING: ReadonlySet<string> = new Set(['text', 'stroke']);

function highlightZ(
  elements: readonly Frozen<Element>[],
  parentId: string | null,
  box: Box,
): number {
  let under = Infinity;
  for (const el of elements) {
    if (el.parentId !== parentId || !WRITING.has(el.type)) continue;
    if (intersects(localBox(el), box)) under = Math.min(under, el.z);
  }
  return under === Infinity ? maxZ(elements, parentId) + 1 : under - 0.5;
}

/**
 * Erases the pen strokes, highlighter strokes and washi tape among `ids`, whole (spec, "Penghapus":
 * per stroke; other blocks are deleted with Delete). Locked ink stays. Returns the ids removed.
 */
export function eraseInk(draft: Draft, ids: Iterable<string>): string[] {
  const ink = [...ids].filter((id) => {
    const el = draft.element(id);
    return el !== undefined && isInk(el);
  });
  return deleteElements(draft, ink);
}
