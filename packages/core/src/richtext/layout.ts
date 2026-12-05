// Rich text laid out without a DOM: each block at its size (headings at theirs), list items
// indented behind their marker, and lines broken across runs, so a word whose letters change
// format stays whole and bold words are measured bold. Drawing (render.ts), the measured boxes
// (text/blocks.ts), the typing surface's indents and link hit tests all read this.

import { ruledLine, ruledSpacing } from '../ruled/spacing';
import type { LayoutStyle } from '../text/layout';
import { textLayoutGeneration, textMeasurer } from '../text/layout';
import type { FontSpec } from '../text/measure';
import { parseRichText } from './markdown';
import { HEADING_SIZES, listNumbers, type RichBlock, type RichMarks, type RichText } from './model';

/** Text in one format on one line. */
export interface RichPiece {
  text: string;
  /** From the start of the line's text (after the indent), px. */
  x: number;
  width: number;
  marks: RichMarks;
}

/** A list item's marker, on the item's first line. */
export interface RichMarker {
  kind: 'bullet' | 'number' | 'check';
  /** A numbered item's number. */
  number?: number;
  /** A checklist item: ticked. */
  checked?: boolean;
}

export interface RichLine {
  /** The block this line belongs to. */
  block: number;
  /** From the top of the text, px. */
  y: number;
  height: number;
  /** From the top of the line to its baseline, px. */
  baseline: number;
  /** Font size of the line, px. */
  size: number;
  /** Room for a list marker before the text, px. */
  indent: number;
  /** The text's advance width (spaces that end the line left out), px. */
  width: number;
  /** The line's words. */
  text: string;
  pieces: RichPiece[];
  /** On a list item's first line. */
  marker?: RichMarker;
  /** A ticked checklist item: its text is drawn faded. */
  done: boolean;
}

export interface RichLayout {
  text: RichText;
  lines: readonly RichLine[];
  /** The widest line with its indent, px. */
  width: number;
  /** All lines, px. */
  height: number;
  /** One line at the block's own size, px: the least a block is tall. */
  lineHeight: number;
  /** The first line's baseline, px. */
  baseline: number;
}

/** The font size a block is drawn at. */
export function blockSize(block: RichBlock, style: LayoutStyle): number {
  return block.kind === 'heading' ? HEADING_SIZES[block.level ?? 1] : style.fontSize;
}

/** Room for the marker of a block (0: not a list item), as the text and the typing surface use. */
export function listIndent(
  block: RichBlock,
  size: number,
  number: number,
  style: LayoutStyle,
): number {
  switch (block.kind) {
    case 'check':
      return size * 1.05;
    case 'bullet':
      return size * 0.95;
    case 'number': {
      const width = textMeasurer().width(`${number}.`, { family: style.font, size });
      return Math.max(width + size * 0.4, size * 1.15);
    }
    default:
      return 0;
  }
}

interface Atom {
  text: string;
  marks: RichMarks;
  width: number;
  space: boolean;
}

const cache = new Map<string, { generation: number; layout: RichLayout }>();
const LIMIT = 5000;

/**
 * Compact Markdown `markdown` laid out in `style`, lines no wider than `maxWidth` (null: only at
 * line breaks). Cached until fonts load.
 */
export function layoutRichText(
  markdown: string,
  style: LayoutStyle,
  maxWidth: number | null,
): RichLayout {
  if (maxWidth !== null && !Number.isFinite(maxWidth)) maxWidth = null;
  const generation = textLayoutGeneration();
  const key = `${style.font}\u0001${style.fontSize}\u0001${style.lineHeight}\u0001${ruledSpacing(style.ruled) ?? ''}\u0001${maxWidth ?? ''}\u0001${markdown}`;
  const cached = cache.get(key);
  if (cached?.generation === generation) return cached.layout;
  const layout = layoutRich(parseRichText(markdown), style, maxWidth);
  if (cache.size >= LIMIT) cache.delete(cache.keys().next().value as string);
  cache.set(key, { generation, layout });
  return layout;
}

/**
 * `text` laid out in `style`, lines no wider than `maxWidth` (null: only at line breaks). On ruled
 * paper (`style.ruled`) each line is a whole number of rules tall and its baseline sits on a rule.
 */
export function layoutRich(
  text: RichText,
  style: LayoutStyle,
  maxWidth: number | null,
): RichLayout {
  const measurer = textMeasurer();
  const numbers = listNumbers(text);
  const rules = ruledSpacing(style.ruled);
  const lines: RichLine[] = [];
  let y = 0;
  text.forEach((block, index) => {
    const size = Math.max(1, blockSize(block, style));
    const font: FontSpec = { family: style.font, size };
    const bold: FontSpec = { ...font, weight: 'bold' };
    const measure = (s: string, marks: RichMarks) => measurer.width(s, marks.bold ? bold : font);
    const indent = listIndent(block, size, numbers[index] ?? 0, style);
    const room = maxWidth === null ? null : Math.max(1, maxWidth - indent);
    const { height, baseline } = rules
      ? ruledLine(size, rules)
      : centredLine(size, style.lineHeight, measurer.metrics(font));
    const marker: RichMarker | undefined =
      block.kind === 'bullet'
        ? { kind: 'bullet' }
        : block.kind === 'number'
          ? { kind: 'number', number: numbers[index] ?? 1 }
          : block.kind === 'check'
            ? { kind: 'check', checked: !!block.checked }
            : undefined;
    const done = block.kind === 'check' && !!block.checked;
    wrapBlock(block, room, measure).forEach((atoms, i) => {
      const pieces: RichPiece[] = [];
      let x = 0;
      for (const atom of atoms) {
        const last = pieces[pieces.length - 1];
        if (last && sameLook(last.marks, atom.marks)) {
          last.text += atom.text;
          last.width = measure(last.text, last.marks);
        } else {
          pieces.push({ text: atom.text, x, width: atom.width, marks: atom.marks });
        }
        const piece = pieces[pieces.length - 1] as RichPiece;
        x = piece.x + piece.width;
      }
      lines.push({
        block: index,
        y,
        height,
        baseline,
        size,
        indent,
        width: x,
        text: pieces.map((piece) => piece.text).join(''),
        pieces,
        marker: i === 0 ? marker : undefined,
        done,
      });
      y += height;
    });
  });
  const first = lines[0];
  const fontSize = Math.max(1, style.fontSize);
  const base = rules ? ruledLine(fontSize, rules).height : fontSize * style.lineHeight;
  return {
    text,
    lines,
    width: lines.reduce((widest, line) => Math.max(widest, line.indent + line.width), 0),
    height: Math.max(y, base),
    lineHeight: base,
    baseline: first?.baseline ?? 0,
  };
}

/**
 * A line `size` px tall at `lineHeight` (a multiple of it), its baseline where CSS puts it: half
 * the leading plus the ascent.
 */
export function centredLine(
  size: number,
  lineHeight: number,
  metrics: { ascent: number; descent: number },
): { height: number; baseline: number } {
  const height = size * lineHeight;
  return { height, baseline: (height - (metrics.ascent + metrics.descent)) / 2 + metrics.ascent };
}

function sameLook(a: RichMarks, b: RichMarks): boolean {
  return (
    !!a.bold === !!b.bold &&
    !!a.underline === !!b.underline &&
    (a.link ?? '') === (b.link ?? '') &&
    (a.highlight ?? '') === (b.highlight ?? '')
  );
}

// The block's text as atoms (a word's part in one format, or spaces), broken into lines: after
// spaces, and inside a word only when the word alone is wider than the line. Spaces that end a
// line are dropped; spaces that start the block are kept.
function wrapBlock(
  block: RichBlock,
  room: number | null,
  measure: (s: string, marks: RichMarks) => number,
): Atom[][] {
  const atoms: Atom[] = [];
  for (const run of block.runs) {
    const { text: _text, ...marks } = run;
    for (const part of run.text.match(/\s+|\S+/g) ?? []) {
      atoms.push({ text: part, marks, width: measure(part, marks), space: /^\s/.test(part) });
    }
  }
  if (room === null) return [atoms];
  // Words: the atoms up to and including the spaces after them.
  const words: Atom[][] = [];
  let word: Atom[] = [];
  for (const atom of atoms) {
    const last = word[word.length - 1];
    if (last?.space && !atom.space) {
      words.push(word);
      word = [];
    }
    word.push(atom);
  }
  if (word.length) words.push(word);

  const lines: Atom[][] = [];
  let line: Atom[] = [];
  let width = 0;
  const inked = (w: Atom[]) => w.reduce((sum, a) => sum + (a.space ? 0 : a.width), 0);
  const full = (w: Atom[]) => w.reduce((sum, a) => sum + a.width, 0);
  for (const w of words) {
    if (width + inked(w) <= room || (line.length === 0 && w.every((a) => a.space))) {
      line.push(...w);
      width += full(w);
      continue;
    }
    if (line.length) lines.push(trimEnd(line));
    line = [];
    width = 0;
    if (inked(w) <= room) {
      line.push(...w);
      width = full(w);
      continue;
    }
    // A word wider than the line breaks between characters (at least one per line).
    for (const piece of breakWord(w, room, measure)) {
      if (line.length) lines.push(line);
      line = piece;
      width = full(piece);
    }
  }
  lines.push(trimEnd(line));
  return lines;
}

function trimEnd(line: Atom[]): Atom[] {
  const out = line.slice();
  while (out.length && (out[out.length - 1] as Atom).space) out.pop();
  return out;
}

function breakWord(
  word: Atom[],
  room: number,
  measure: (s: string, marks: RichMarks) => number,
): Atom[][] {
  const out: Atom[][] = [];
  let line: Atom[] = [];
  let width = 0;
  for (const atom of word) {
    if (atom.space) {
      line.push(atom);
      continue;
    }
    let chars = Array.from(atom.text);
    while (chars.length) {
      // The longest start of what is left that fits after `width`, at least one character on an
      // empty line.
      let take = 0;
      while (
        take < chars.length &&
        width + measure(chars.slice(0, take + 1).join(''), atom.marks) <= room
      ) {
        take += 1;
      }
      if (take === 0 && line.length === 0) take = 1;
      if (take === 0) {
        out.push(line);
        line = [];
        width = 0;
        continue;
      }
      const text = chars.slice(0, take).join('');
      const w = measure(text, atom.marks);
      line.push({ ...atom, text, width: w });
      width += w;
      chars = chars.slice(take);
      if (chars.length) {
        out.push(line);
        line = [];
        width = 0;
      }
    }
  }
  if (line.length) out.push(line);
  return out;
}

/** The link at `point` (from the top left of the text, px, with the text `width` wide), if any. */
export function linkAt(
  layout: RichLayout,
  point: { x: number; y: number },
  width: number,
  align: 'left' | 'center' | 'right',
): string | null {
  for (const line of layout.lines) {
    if (point.y < line.y || point.y > line.y + line.height) continue;
    const left = lineLeft(line, width, align);
    for (const piece of line.pieces) {
      if (!piece.marks.link) continue;
      if (point.x >= left + piece.x && point.x <= left + piece.x + piece.width) {
        return piece.marks.link;
      }
    }
  }
  return null;
}

/** Where a line's text starts, from the left of a text `width` wide, after its indent. */
export function lineLeft(
  line: RichLine,
  width: number,
  align: 'left' | 'center' | 'right',
): number {
  const free = width - line.indent - line.width;
  return line.indent + (align === 'center' ? free / 2 : align === 'right' ? free : 0);
}

/** The checklist item whose box is at `point` (as for `linkAt`), by block index, if any. */
export function checkAt(
  layout: RichLayout,
  point: { x: number; y: number },
  width: number,
  align: 'left' | 'center' | 'right',
  pad = 0,
): number | null {
  for (const line of layout.lines) {
    if (line.marker?.kind !== 'check') continue;
    const box = checkBox(line, width, align);
    if (
      point.x >= box.x - pad &&
      point.x <= box.x + box.size + pad &&
      point.y >= line.y + box.y - pad &&
      point.y <= line.y + box.y + box.size + pad
    ) {
      return line.block;
    }
  }
  return null;
}

/** A checklist line's box: from the left of the text and the top of the line, px. */
export function checkBox(
  line: RichLine,
  width: number,
  align: 'left' | 'center' | 'right',
): { x: number; y: number; size: number } {
  const size = line.size * 0.62;
  const x = lineLeft(line, width, align) - line.indent + line.size * 0.06;
  return { x, y: line.baseline - line.size * 0.3 - size / 2, size };
}
