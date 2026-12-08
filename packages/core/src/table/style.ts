// Restyling tables as a whole: one colour for the grid and the text (the prototype's "Line and
// text color"), and Sloppiness (neat or hand-drawn lines). A draft function, so it runs inside one
// store change. Locked tables take it too: a lock holds a block's place, not its look.

import type { Draft } from '../store';

/** What `setTableStyle` changes. Fields left out stay as they are. */
export interface TableStyleChange {
  /** The grid's and the text's colour: hex, or 'auto' (dark on paper, light on a dark canvas). */
  color?: string;
  /** Straight lines (`neat`) or slightly hand-drawn ones (`hand`). */
  strokeStyle?: 'neat' | 'hand';
}

/** Applies `change` to the tables among `ids`. Returns the ids changed. */
export function styleTables(
  draft: Draft,
  ids: Iterable<string>,
  change: TableStyleChange,
): string[] {
  const color = typeof change.color === 'string' && change.color ? change.color : undefined;
  const sloppiness =
    change.strokeStyle === 'neat' || change.strokeStyle === 'hand' ? change.strokeStyle : undefined;
  if (color === undefined && sloppiness === undefined) return [];
  const changed: string[] = [];
  for (const id of new Set(ids)) {
    const before = draft.element(id);
    if (before?.type !== 'table') continue;
    draft.updateElement(id, (el) => {
      if (el.type !== 'table') return;
      if (color !== undefined) {
        el.stroke = color;
        el.style.color = color;
      }
      if (sloppiness !== undefined) el.strokeStyle = sloppiness;
    });
    if (draft.element(id) !== before) changed.push(id);
  }
  return changed;
}
