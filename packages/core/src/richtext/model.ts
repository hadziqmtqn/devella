// Rich text as the editor works with it: paragraphs (blocks), each a list of runs of text that
// share their marks. Text boxes and sticky notes store it as compact Markdown in `text` (see
// markdown.ts); this is what that Markdown reads as. Pure data, no DOM.

/** What a paragraph is: plain, a heading, or an item of a bulleted, numbered or checklist list. */
export type RichBlockKind = 'paragraph' | 'heading' | 'bullet' | 'number' | 'check';

/** Heading levels: 1 is XL, 2 L, 3 M, 4 S (`#` to `####`). */
export type HeadingLevel = 1 | 2 | 3 | 4;

/** Marks one run of text carries. */
export interface RichMarks {
  bold?: boolean;
  underline?: boolean;
  /** A web, mail or phone address, or `#Page name` for a page of the document. */
  link?: string;
  /** Highlight colour, lowercase `#rrggbb`. */
  highlight?: string;
}

/** Text with the same marks throughout. */
export interface RichRun extends RichMarks {
  text: string;
}

/** One paragraph. */
export interface RichBlock {
  kind: RichBlockKind;
  /** For headings only. */
  level?: HeadingLevel;
  /** For checklist items only: ticked. */
  checked?: boolean;
  runs: RichRun[];
}

/** A text block's content: one paragraph per line, at least one. */
export type RichText = RichBlock[];

/** The mark names, in the order they nest in Markdown (outermost first). */
export const MARK_ORDER = ['link', 'highlight', 'bold', 'underline'] as const;
export type MarkName = (typeof MARK_ORDER)[number];

/** Heading sizes in px, tied to the text sizes S, M, L and XL. */
export const HEADING_SIZES: Readonly<Record<HeadingLevel, number>> = Object.freeze({
  1: 44,
  2: 32,
  3: 24,
  4: 18,
});

/** The heading level drawn at `size` px, if any (44 → 1, … 18 → 4). */
export function headingLevelOf(size: number): HeadingLevel | undefined {
  for (const level of [1, 2, 3, 4] as const) if (HEADING_SIZES[level] === size) return level;
  return undefined;
}

/** A plain paragraph with `text`. */
export function paragraph(text = ''): RichBlock {
  return { kind: 'paragraph', runs: text ? [{ text }] : [] };
}

/** The words of a block, marks dropped. */
export function blockText(block: RichBlock): string {
  let out = '';
  for (const run of block.runs) out += run.text;
  return out;
}

/** Whether two runs carry the same marks. */
export function sameMarks(a: RichMarks, b: RichMarks): boolean {
  return (
    !!a.bold === !!b.bold &&
    !!a.underline === !!b.underline &&
    (a.link ?? '') === (b.link ?? '') &&
    (a.highlight ?? '') === (b.highlight ?? '')
  );
}

/** The marks of `run` without its text, unset ones left out. */
export function marksOf(run: RichMarks): RichMarks {
  const out: RichMarks = {};
  if (run.bold) out.bold = true;
  if (run.underline) out.underline = true;
  if (run.link) out.link = run.link;
  if (run.highlight) out.highlight = run.highlight;
  return out;
}

/** `runs` with empty runs dropped and neighbours with the same marks joined. */
export function normalizeRuns(runs: readonly RichRun[]): RichRun[] {
  const out: RichRun[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const last = out[out.length - 1];
    if (last && sameMarks(last, run)) last.text += run.text;
    else out.push({ ...marksOf(run), text: run.text });
  }
  return out;
}

/** A block as stored: runs normalised, fields that do not belong to its kind dropped. */
export function normalizeBlock(block: RichBlock): RichBlock {
  const out: RichBlock = { kind: block.kind, runs: normalizeRuns(block.runs) };
  if (block.kind === 'heading') out.level = block.level ?? 1;
  if (block.kind === 'check') out.checked = !!block.checked;
  return out;
}

/** The number each numbered item shows: counted from 1 in each run of numbered items. */
export function listNumbers(text: readonly RichBlock[]): number[] {
  let n = 0;
  return text.map((block) => {
    n = block.kind === 'number' ? n + 1 : 0;
    return n;
  });
}
