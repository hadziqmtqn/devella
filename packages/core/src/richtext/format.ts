// Formatting a stretch of rich text: what the format commands (the editor API, and later the
// bubble, panel and context menu) set, and what a stretch has now. Pure, on rich text data.

import {
  collapsed,
  insertText,
  markIn,
  ordered,
  type RichEdit,
  type RichRange,
  setBlockKind,
  setMark,
} from './edit';
import { normalizeLink } from './links';
import {
  blockText,
  HEADING_SIZES,
  type HeadingLevel,
  type RichBlock,
  type RichText,
} from './model';

/** The text sizes headings are tied to. */
export type HeadingSize = 'S' | 'M' | 'L' | 'XL';

/** The levels of the text sizes: XL is `#`, S is `####`. */
export const HEADING_LEVELS: Readonly<Record<HeadingSize, HeadingLevel>> = Object.freeze({
  XL: 1,
  L: 2,
  M: 3,
  S: 4,
});

/** A list style, or none. */
export type ListStyle = 'none' | 'bullet' | 'number' | 'check';

/** A change of format. Fields left out stay as they are. */
export interface TextFormat {
  bold?: boolean;
  underline?: boolean;
  /**
   * A web, mail or phone address, or `#Page name`; null removes the link. Addresses without a
   * scheme get `https://`; other schemes than http, https, mailto and tel are refused.
   */
  link?: string | null;
  /** A highlight colour (`#rrggbb`, see `HIGHLIGHTS`), or null for none. */
  highlight?: string | null;
  list?: ListStyle;
  /**
   * A heading at a text size, or null for plain text. The size of the block's own text is plain
   * text. A heading is never a list item: either replaces the other.
   */
  heading?: HeadingSize | null;
}

/** The format of a stretch of text: a mark is set only when all of it has it. */
export interface TextFormatState {
  bold: boolean;
  underline: boolean;
  link: string | null;
  highlight: string | null;
  /** The list style of every block it touches, or null when they differ. */
  list: ListStyle | null;
  /** The heading size of every block it touches (null: plain text, or they differ). */
  heading: HeadingSize | null;
}

const LIST_KINDS: readonly string[] = ['bullet', 'number', 'check'];

/**
 * `text` with `format` applied to `range` (marks: only its characters; lists and headings: the
 * blocks it touches). `baseSize` is the block's own text size. Null when the format is not valid
 * (a link that may not be one).
 */
export function applyFormat(
  text: RichText,
  range: RichRange,
  format: TextFormat,
  baseSize: number,
): RichText | null {
  let next = text;
  if (format.link !== undefined) {
    const href = format.link === null ? undefined : normalizeLink(format.link);
    if (href === null) return null;
    next = setMark(next, range, 'link', href);
  }
  if (format.highlight !== undefined) {
    const color = format.highlight?.toLowerCase();
    if (color !== undefined && !/^#[0-9a-f]{6}$/.test(color)) return null;
    next = setMark(next, range, 'highlight', color ?? undefined);
  }
  if (format.bold !== undefined) next = setMark(next, range, 'bold', format.bold || undefined);
  if (format.underline !== undefined) {
    next = setMark(next, range, 'underline', format.underline || undefined);
  }
  if (format.list !== undefined) {
    const list = format.list;
    if (list === 'none') {
      next = eachBlock(next, range, (block) =>
        LIST_KINDS.includes(block.kind) ? { kind: 'paragraph', runs: block.runs } : block,
      );
    } else {
      next = setBlockKind(next, range, list);
    }
  }
  if (format.heading !== undefined) {
    const level = format.heading === null ? undefined : HEADING_LEVELS[format.heading];
    const plain = level === undefined || HEADING_SIZES[level] === baseSize;
    next = plain
      ? eachBlock(next, range, (block) =>
          block.kind === 'heading' ? { kind: 'paragraph', runs: block.runs } : block,
        )
      : setBlockKind(next, range, 'heading', level);
  }
  return next;
}

/**
 * Formats a selection while typing: `range` (marks on a caret: the word around it; a link on no
 * words at all gets its address, or page name, as its words). The edit, and the range to keep
 * selected (none: the caret goes after the new link); null when the format is not valid.
 */
export function formatSelection(
  text: RichText,
  range: RichRange,
  format: TextFormat,
  baseSize: number,
): { edit: RichEdit; keep?: RichRange } | null {
  const marks =
    format.bold !== undefined ||
    format.underline !== undefined ||
    format.highlight !== undefined ||
    format.link !== undefined;
  const target = marks && collapsed(range) ? wordAt(text, range) : range;
  if (format.link && collapsed(target)) {
    const label = format.link
      .trim()
      .replace(/^#/, '')
      .replace(/^[a-z]+:\/\//i, '');
    const inserted = insertText(text, target, label, {});
    const end = inserted.caret;
    const start = { block: end.block, offset: end.offset - label.length };
    const linked = applyFormat(inserted.text, { start, end }, format, baseSize);
    return linked ? { edit: { text: linked, caret: end } } : null;
  }
  const next = applyFormat(text, target, format, baseSize);
  return next ? { edit: { text: next, caret: range.end }, keep: range } : null;
}

function eachBlock(
  text: RichText,
  range: RichRange,
  fn: (block: RichBlock) => RichBlock,
): RichText {
  const { start, end } = ordered(range);
  return text.map((block, i) => (i >= start.block && i <= end.block ? fn(block) : block));
}

/** The format `range` of `text` has. */
export function formatOf(text: RichText, range: RichRange): TextFormatState {
  const { start, end } = ordered(range);
  const blocks = text.slice(start.block, end.block + 1);
  const lists = new Set(blocks.map((b) => (LIST_KINDS.includes(b.kind) ? b.kind : 'none')));
  const headings = new Set(blocks.map((b) => (b.kind === 'heading' ? (b.level ?? 1) : 0)));
  const level = headings.size === 1 ? [...headings][0] : 0;
  const size = (Object.keys(HEADING_LEVELS) as HeadingSize[]).find(
    (s) => HEADING_LEVELS[s] === level,
  );
  return {
    bold: markIn(text, range, 'bold') === true,
    underline: markIn(text, range, 'underline') === true,
    link: (markIn(text, range, 'link') as string | null) || null,
    highlight: (markIn(text, range, 'highlight') as string | null) || null,
    list: lists.size === 1 ? ([...lists][0] as ListStyle) : null,
    heading: size ?? null,
  };
}

/** What a format toggle sets, given the format the text has now. */
export type FormatToggle = 'bold' | 'underline' | 'numbered' | 'bulleted';

/**
 * The format a toggle (a shortcut or a bubble button) sets: bold and underline flip, and a list
 * style goes back to no list when every line already has it.
 */
export function toggledFormat(toggle: FormatToggle, state: TextFormatState): TextFormat {
  switch (toggle) {
    case 'bold':
      return { bold: !state.bold };
    case 'underline':
      return { underline: !state.underline };
    case 'numbered':
      return { list: state.list === 'number' ? 'none' : 'number' };
    case 'bulleted':
      return { list: state.list === 'bullet' ? 'none' : 'bullet' };
  }
}

/** The words `range` of `text` covers, marks dropped; lines joined by `\n`. */
export function wordsIn(text: RichText, range: RichRange): string {
  const { start, end } = ordered(range);
  const lines: string[] = [];
  for (let i = start.block; i <= end.block; i += 1) {
    const words = blockText(text[i] as RichBlock);
    const from = i === start.block ? start.offset : 0;
    lines.push(i === end.block ? words.slice(from, end.offset) : words.slice(from));
  }
  return lines.join('\n');
}

/** A text size button: that heading, or plain text again when the lines already have it. */
export function headingToggle(size: HeadingSize, state: TextFormatState): TextFormat {
  return { heading: state.heading === size ? null : size };
}

/** The word around a caret (letters and digits on both sides), or the caret itself. */
export function wordAt(text: RichText, range: RichRange): RichRange {
  if (!collapsed(range)) return range;
  const { block, offset } = range.start;
  const words = blockText(text[block] as RichBlock);
  const isWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}_'-]/u.test(c);
  let a = offset;
  let b = offset;
  while (isWord(words[a - 1])) a -= 1;
  while (isWord(words[b])) b += 1;
  return { start: { block, offset: a }, end: { block, offset: b } };
}
