// Restyling blocks with text: the font, size and ink of text boxes, sticky notes, to-do lists and
// tables, and a sticky note's colour and pin. Draft functions, so each runs inside a store change
// (one undo step). Values of the wrong type are ignored, so a bad call can't make a document that
// fails to load.

import { HEADING_LEVELS, type HeadingSize } from '../richtext/format';
import { HEADING_SIZES } from '../richtext/model';
import type { Draft } from '../store';

/** The text sizes the UI offers, px: the same steps as headings (S 18, M 24, L 32, XL 44). */
export const TEXT_SIZES: Readonly<Record<HeadingSize, number>> = Object.freeze({
  S: HEADING_SIZES[HEADING_LEVELS.S],
  M: HEADING_SIZES[HEADING_LEVELS.M],
  L: HEADING_SIZES[HEADING_LEVELS.L],
  XL: HEADING_SIZES[HEADING_LEVELS.XL],
});

/** What `setTextStyle` changes. Fields left out stay as they are. */
export interface TextStyleChange {
  /** Font family, for example 'Patrick Hand' or 'Caveat'. */
  font?: string;
  /** Size of the block's plain text, px (headings keep their own sizes). */
  fontSize?: number;
  /** Ink: hex, or 'auto' (dark on paper, light on a dark canvas). */
  color?: string;
}

/** What `setNoteStyle` changes. */
export interface NoteStyleChange {
  /** Background: one of NOTE_COLORS or any colour. */
  color?: string;
  /** A push pin (true) or a strip of tape (false) at the top. */
  pinned?: boolean;
}

/** The block types `setTextStyle` changes. */
const TEXT_BLOCKS: ReadonlySet<string> = new Set(['text', 'note', 'todo', 'table']);

const name = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

/** The valid fields of `change`. */
export function textStyleChange(change: TextStyleChange): TextStyleChange {
  const out: TextStyleChange = {};
  if (name(change.font)) out.font = change.font.trim();
  const size = change.fontSize;
  if (typeof size === 'number' && Number.isFinite(size) && size > 0) {
    out.fontSize = Math.min(400, Math.max(6, size));
  }
  if (name(change.color)) out.color = change.color;
  return out;
}

/**
 * Sets the font, size or ink of the text boxes, sticky notes, to-do lists and tables among `ids`.
 * Locked blocks take it too: locking holds a block's place, not its look. Returns the ids
 * changed.
 */
export function styleTextBlocks(
  draft: Draft,
  ids: Iterable<string>,
  change: TextStyleChange,
): string[] {
  const style = textStyleChange(change);
  if (Object.keys(style).length === 0) return [];
  const changed: string[] = [];
  for (const id of new Set(ids)) {
    const before = draft.element(id);
    if (!before || !TEXT_BLOCKS.has(before.type)) continue;
    draft.updateElement(id, (el) => {
      if (el.type === 'text' || el.type === 'note' || el.type === 'todo' || el.type === 'table') {
        el.style = { ...el.style, ...style };
      }
    });
    if (draft.element(id) !== before) changed.push(id);
  }
  return changed;
}

/** Sets the colour or pin of the sticky notes among `ids`. Returns the ids changed. */
export function styleNotes(draft: Draft, ids: Iterable<string>, change: NoteStyleChange): string[] {
  const color = name(change.color) ? change.color : undefined;
  const pinned = typeof change.pinned === 'boolean' ? change.pinned : undefined;
  if (color === undefined && pinned === undefined) return [];
  const changed: string[] = [];
  for (const id of new Set(ids)) {
    const before = draft.element(id);
    if (before?.type !== 'note') continue;
    draft.updateElement(id, (el) => {
      if (el.type !== 'note') return;
      if (color !== undefined) el.color = color;
      if (pinned !== undefined) el.pinned = pinned;
    });
    if (draft.element(id) !== before) changed.push(id);
  }
  return changed;
}
