// Editing rich text as data: positions are a block index and a character offset in that block's
// words, and every operation returns new text (blocks are never changed in place). The typing
// surface (surface.ts) and the editor's format commands (api.ts) both use these, and so do the
// unit tests, without a DOM.

import {
  blockText,
  type HeadingLevel,
  type MarkName,
  normalizeRuns,
  paragraph,
  type RichBlock,
  type RichBlockKind,
  type RichMarks,
  type RichRun,
  type RichText,
} from './model';

/** A place in rich text: block `block`, before character `offset` of its words. */
export interface RichPos {
  block: number;
  offset: number;
}

/** A stretch of rich text; `start` comes first. Equal ends: a caret. */
export interface RichRange {
  start: RichPos;
  end: RichPos;
}

/** Rich text after an edit, and where the caret goes. */
export interface RichEdit {
  text: RichText;
  caret: RichPos;
}

/** Whether `a` comes before `b`. */
export function before(a: RichPos, b: RichPos): boolean {
  return a.block < b.block || (a.block === b.block && a.offset < b.offset);
}

/** `range` with its ends in order. */
export function ordered(range: RichRange): RichRange {
  return before(range.end, range.start) ? { start: range.end, end: range.start } : range;
}

/** Whether `range` holds no text. */
export function collapsed(range: RichRange): boolean {
  return range.start.block === range.end.block && range.start.offset === range.end.offset;
}

/** All of `text`. */
export function wholeRange(text: RichText): RichRange {
  const last = text.length - 1;
  return {
    start: { block: 0, offset: 0 },
    end: { block: last, offset: blockText(text[last] as RichBlock).length },
  };
}

/** The runs before and after character `at`. */
export function splitRuns(runs: readonly RichRun[], at: number): [RichRun[], RichRun[]] {
  const left: RichRun[] = [];
  const right: RichRun[] = [];
  let pos = 0;
  for (const run of runs) {
    const end = pos + run.text.length;
    if (end <= at) left.push({ ...run });
    else if (pos >= at) right.push({ ...run });
    else {
      left.push({ ...run, text: run.text.slice(0, at - pos) });
      right.push({ ...run, text: run.text.slice(at - pos) });
    }
    pos = end;
  }
  return [left, right];
}

/** The marks of the character before `offset` (the first character at the start). */
export function marksAt(block: RichBlock, offset: number): RichMarks {
  let pos = 0;
  let found: RichRun | undefined;
  for (const run of block.runs) {
    found = run;
    pos += run.text.length;
    if (pos >= offset && offset > 0) break;
    if (offset === 0) break;
  }
  if (!found) return {};
  const { text: _text, ...marks } = found;
  return marks;
}

/** Takes out what `range` holds; the first block keeps its kind. */
export function deleteRange(text: RichText, range: RichRange): RichEdit {
  const { start, end } = ordered(range);
  const first = text[start.block] as RichBlock;
  const last = text[end.block] as RichBlock;
  const [left] = splitRuns(first.runs, start.offset);
  const [, right] = splitRuns(last.runs, end.offset);
  const joined: RichBlock = { ...first, runs: normalizeRuns([...left, ...right]) };
  const next = [...text.slice(0, start.block), joined, ...text.slice(end.block + 1)];
  return { text: next, caret: start };
}

/**
 * Puts `insert` (plain text; line breaks start new blocks of the same kind) at `range`, replacing
 * what it holds, with `marks` (default: those of the character before).
 */
export function insertText(
  text: RichText,
  range: RichRange,
  insert: string,
  marks?: RichMarks,
): RichEdit {
  const cleared = deleteRange(text, range);
  const at = cleared.caret;
  const block = cleared.text[at.block] as RichBlock;
  const use = marks ?? marksAt(block, at.offset);
  const [left, right] = splitRuns(block.runs, at.offset);
  const lines = insert.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length === 1) {
    const runs = normalizeRuns([...left, { ...use, text: insert }, ...right]);
    const next = cleared.text.slice();
    next[at.block] = { ...block, runs };
    return { text: next, caret: { block: at.block, offset: at.offset + insert.length } };
  }
  const made: RichBlock[] = lines.map((line, i) => {
    const runs: RichRun[] = line ? [{ ...use, text: line }] : [];
    if (i === 0) return { ...block, runs: normalizeRuns([...left, ...runs]) };
    const kind = block.kind === 'heading' ? 'paragraph' : block.kind;
    const base = { ...continued(kind), runs };
    if (i === lines.length - 1) base.runs = normalizeRuns([...runs, ...right]);
    return base;
  });
  const lastLine = lines[lines.length - 1] as string;
  const next = [...cleared.text.slice(0, at.block), ...made, ...cleared.text.slice(at.block + 1)];
  return { text: next, caret: { block: at.block + lines.length - 1, offset: lastLine.length } };
}

// The block of `kind` that follows a line break: a checklist goes on unticked.
function continued(kind: RichBlockKind): RichBlock {
  if (kind === 'check') return { kind, checked: false, runs: [] };
  return { kind, runs: [] };
}

/**
 * Enter at `range`: an empty list item ends the list (it becomes a plain line); otherwise the
 * block splits, a list goes on in the new line and a heading is followed by a plain line.
 */
export function breakLine(text: RichText, range: RichRange): RichEdit {
  const cleared = deleteRange(text, range);
  const at = cleared.caret;
  const block = cleared.text[at.block] as RichBlock;
  const list = block.kind === 'bullet' || block.kind === 'number' || block.kind === 'check';
  if (list && blockText(block) === '') {
    const next = cleared.text.slice();
    next[at.block] = { kind: 'paragraph', runs: [] };
    return { text: next, caret: at };
  }
  const [left, right] = splitRuns(block.runs, at.offset);
  // A heading split before its first character moves down as it is, a plain line above it.
  const headingAtStart = block.kind === 'heading' && at.offset === 0 && right.length > 0;
  const top: RichBlock = headingAtStart ? paragraph() : { ...block, runs: normalizeRuns(left) };
  const kind = block.kind === 'heading' ? 'paragraph' : block.kind;
  const bottom: RichBlock = headingAtStart
    ? block
    : { ...continued(kind), runs: normalizeRuns(right) };
  const next = [
    ...cleared.text.slice(0, at.block),
    top,
    bottom,
    ...cleared.text.slice(at.block + 1),
  ];
  return { text: next, caret: { block: at.block + 1, offset: 0 } };
}

/**
 * Backspace at the start of block `index`: a list item or heading loses its marker; a plain line
 * joins the one above. Null at the very start.
 */
export function backspaceAtStart(text: RichText, index: number): RichEdit | null {
  const block = text[index];
  if (!block) return null;
  if (block.kind !== 'paragraph') {
    const next = text.slice();
    next[index] = { kind: 'paragraph', runs: block.runs };
    return { text: next, caret: { block: index, offset: 0 } };
  }
  if (index === 0) return null;
  const above = text[index - 1] as RichBlock;
  const offset = blockText(above).length;
  const joined: RichBlock = { ...above, runs: normalizeRuns([...above.runs, ...block.runs]) };
  const next = [...text.slice(0, index - 1), joined, ...text.slice(index + 1)];
  return { text: next, caret: { block: index - 1, offset } };
}

/**
 * Backspace (`back`) or Delete on `range` where the browser would get it wrong: across lines, or
 * at a line's start or end. Undefined leaves the key to the browser; null takes it and does
 * nothing (Delete at the very end).
 */
export function keyDeletion(
  text: RichText,
  range: RichRange,
  back: boolean,
): RichEdit | null | undefined {
  const { start, end } = ordered(range);
  if (!collapsed(range)) {
    return start.block === end.block ? undefined : deleteRange(text, range);
  }
  if (back && start.offset === 0) return backspaceAtStart(text, start.block);
  const block = text[start.block] as RichBlock;
  if (!back && start.offset === blockText(block).length) {
    if (start.block === text.length - 1) return null;
    return deleteRange(text, { start, end: { block: start.block + 1, offset: 0 } });
  }
  return undefined;
}

// Calls `fn` on every run (cut at the range's ends) inside `range`.
function mapRange(text: RichText, range: RichRange, fn: (run: RichRun) => RichRun): RichText {
  const { start, end } = ordered(range);
  return text.map((block, i) => {
    if (i < start.block || i > end.block) return block;
    const from = i === start.block ? start.offset : 0;
    const to = i === end.block ? end.offset : blockText(block).length;
    if (from >= to) return block;
    const [left, rest] = splitRuns(block.runs, from);
    const [middle, right] = splitRuns(rest, to - from);
    return { ...block, runs: normalizeRuns([...left, ...middle.map(fn), ...right]) };
  });
}

// The runs inside `range`, cut at its ends.
function runsIn(text: RichText, range: RichRange): RichRun[] {
  const { start, end } = ordered(range);
  const out: RichRun[] = [];
  for (let i = start.block; i <= end.block; i++) {
    const block = text[i] as RichBlock;
    const from = i === start.block ? start.offset : 0;
    const to = i === end.block ? end.offset : blockText(block).length;
    const [, rest] = splitRuns(block.runs, from);
    out.push(...splitRuns(rest, to - from)[0]);
  }
  return out.filter((run) => run.text.length > 0);
}

/**
 * The value `mark` has throughout `range`: true or its value when every character has it (the
 * same value), false or null otherwise. A caret reads the character before it.
 */
export function markIn(text: RichText, range: RichRange, mark: MarkName): boolean | string | null {
  const runs = collapsed(range)
    ? [{ ...marksAt(text[range.start.block] as RichBlock, range.start.offset), text: 'x' }]
    : runsIn(text, range);
  const flag = mark === 'bold' || mark === 'underline';
  if (runs.length === 0) return flag ? false : null;
  const first = runs[0]?.[mark];
  for (const run of runs) if (run[mark] !== first) return flag ? false : null;
  return flag ? first === true : ((first as string | undefined) ?? null);
}

/** Sets (or with `undefined`, clears) `mark` on everything in `range`. */
export function setMark<M extends MarkName>(
  text: RichText,
  range: RichRange,
  mark: M,
  value: RichMarks[M] | undefined,
): RichText {
  return mapRange(text, range, (run) => {
    const next: RichRun = { ...run };
    if (value === undefined || value === false || value === '') delete next[mark];
    else (next as RichMarks)[mark] = value;
    return next;
  });
}

/** The blocks `range` touches, by index. */
export function blocksIn(range: RichRange): number[] {
  const { start, end } = ordered(range);
  const out: number[] = [];
  for (let i = start.block; i <= end.block; i++) out.push(i);
  return out;
}

/**
 * Makes every block `range` touches a `kind` (a heading: of `level`). A heading is never a list
 * item: either replaces the other.
 */
export function setBlockKind(
  text: RichText,
  range: RichRange,
  kind: RichBlockKind,
  level?: HeadingLevel,
): RichText {
  const touched = new Set(blocksIn(range));
  return text.map((block, i) => {
    if (!touched.has(i)) return block;
    if (kind === 'heading') return { kind, level: level ?? 1, runs: block.runs };
    if (kind === 'check') {
      return { kind, checked: block.kind === 'check' ? !!block.checked : false, runs: block.runs };
    }
    return { kind, runs: block.runs };
  });
}

/** Ticks or unticks checklist item `index`. */
export function toggleCheck(text: RichText, index: number): RichText {
  const block = text[index];
  if (block?.kind !== 'check') return text;
  const next = text.slice();
  next[index] = { ...block, checked: !block.checked };
  return next;
}

/** What starts a list or heading when typed at the start of a plain line, then a space. */
const AUTO: readonly [RegExp, (m: RegExpExecArray) => Omit<RichBlock, 'runs'>][] = [
  [/^(#{1,4}) $/, (m) => ({ kind: 'heading', level: (m[1] as string).length as HeadingLevel })],
  [/^[-*•] $/, () => ({ kind: 'bullet' })],
  [/^\d{1,3}\. $/, () => ({ kind: 'number' })],
  [/^\[[ xX]?\] $/, (m) => ({ kind: 'check', checked: /x/i.test(m[0]) })],
];

/**
 * A plain line whose words before the caret are a list or heading marker and a space (`- `, `* `,
 * `1. `, `[] `, `# ` … `#### `) becomes that kind, the marker taken out. `skip` turns a kind
 * down (a heading the size of the block's text, which is plain text). Null when nothing changes.
 */
export function autoFormat(
  text: RichText,
  caret: RichPos,
  skip?: (block: Omit<RichBlock, 'runs'>) => boolean,
): RichEdit | null {
  const block = text[caret.block];
  if (block?.kind !== 'paragraph') return null;
  const head = blockText(block).slice(0, caret.offset);
  for (const [pattern, make] of AUTO) {
    const m = pattern.exec(head);
    if (!m) continue;
    const kind = make(m);
    if (skip?.(kind)) return null;
    const [, rest] = splitRuns(block.runs, caret.offset);
    const next = text.slice();
    next[caret.block] = { ...kind, runs: normalizeRuns(rest) };
    return { text: next, caret: { block: caret.block, offset: 0 } };
  }
  return null;
}
