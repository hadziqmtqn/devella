// Restyling pen strokes, highlighter strokes and washi tape that are already on the page: colour,
// thickness, and for tape its pattern and recall cover. A Draft function, so it runs inside a
// store change (one undo step).

import type { Draft } from '../store';
import { type DrawingChange, TAPE_PATTERNS, type TapePattern } from './settings';

const INKED: ReadonlySet<string> = new Set(['stroke', 'highlight', 'tape']);

/** Sets the parts of `change` each pen stroke, highlighter stroke or tape among `ids` has. */
export function styleDrawings(
  draft: Draft,
  ids: Iterable<string>,
  change: DrawingChange,
): string[] {
  const color =
    typeof change.color === 'string' && change.color.trim() !== '' ? change.color : undefined;
  const size =
    typeof change.size === 'number' && Number.isFinite(change.size) && change.size > 0
      ? Math.min(200, change.size)
      : undefined;
  const pattern = TAPE_PATTERNS.includes(change.pattern as TapePattern)
    ? change.pattern
    : undefined;
  const cover = typeof change.cover === 'boolean' ? change.cover : undefined;
  const changed: string[] = [];
  for (const id of new Set(ids)) {
    const before = draft.element(id);
    if (!before || !INKED.has(before.type)) continue;
    draft.updateElement(id, (el) => {
      if (el.type !== 'stroke' && el.type !== 'highlight' && el.type !== 'tape') return;
      if (color !== undefined && el.color !== color) el.color = color;
      if (size !== undefined && el.size !== size) el.size = size;
      if (el.type !== 'tape') return;
      if (pattern !== undefined && el.pattern !== pattern) el.pattern = pattern;
      if (cover !== undefined && !!el.cover !== cover) el.cover = cover;
    });
    if (draft.element(id) !== before) changed.push(id);
  }
  return changed;
}
