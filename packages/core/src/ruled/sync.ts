// Keeps text on its rules: when a text box on ruled paper gets another size or font (or its first
// line becomes a heading), its first line is a different height, so the box moves to keep that
// line's baseline on the rule it sat on. The store runs it after every change, in the same undo
// step, like attached lines (lines/sync.ts). Text whose paper lost its rules (the page became
// Grid, say) writes at its normal line spacing again.

import type { Document, Element, TextElement } from '../model';
import { hasRules } from '../pages';
import type { Draft, Frozen } from '../store';
import { blockLayout } from '../text/blocks';

/**
 * Moves ruled text boxes whose first baseline a change moved back onto their rule, and lets go of
 * the rules of text on paper that has none.
 */
export function keepOnRules(draft: Draft, before: Frozen<Document> | null): void {
  const doc = draft.document;
  if (
    !before ||
    (doc.elements === before.elements &&
      doc.sheets === before.sheets &&
      doc.canvas === before.canvas)
  ) {
    return;
  }
  let old: Map<string, Frozen<Element>> | null = null;
  for (const el of draft.document.elements) {
    if (el.type !== 'text' || !el.style.ruled) continue;
    if (!onRuledPaper(draft.document, el)) {
      draft.updateElement(el.id, (edit) => {
        if (edit.type === 'text') delete edit.style.ruled;
      });
      continue;
    }
    old ??= new Map(before.elements.map((e) => [e.id, e]));
    const was = old.get(el.id);
    // Only a box that stayed where it was, on the same rules: a move places it itself.
    if (
      was === el ||
      was?.type !== 'text' ||
      was.style.ruled !== el.style.ruled ||
      was.x !== el.x ||
      was.y !== el.y ||
      was.parentId !== el.parentId
    ) {
      continue;
    }
    const shift = blockLayout(was).baseline - blockLayout(el as Frozen<TextElement>).baseline;
    if (Math.abs(shift) < 1e-6) continue;
    draft.updateElement(el.id, (edit) => {
      edit.y += shift;
    });
  }
}

/**
 * A store normalizer that keeps text on its rules (`keepOnRules`) and then runs `next`, in the
 * same change.
 */
export function withRules(
  next: (draft: Draft, before: Frozen<Document> | null) => void,
): (draft: Draft, before: Frozen<Document> | null) => void {
  return (draft, before) => {
    keepOnRules(draft, before);
    next(draft, before);
  };
}

// Whether `el`'s sheet (or the canvas, for loose text) has rules.
function onRuledPaper(doc: Frozen<Document>, el: Frozen<Element>): boolean {
  if (el.parentId === null) return doc.canvas.template === 'lined';
  const sheet = doc.sheets.find((s) => s.id === el.parentId);
  return !!sheet && hasRules(sheet.paper.template);
}
