// Compact Markdown, as text boxes and sticky notes store their text (the spec's "Teks kaya"):
//
//   # XL   ## L   ### M   #### S        headings
//   • item   1. item   ☐ item   ☑ item  bulleted, numbered and checklist items
//   **bold**   <u>underline</u>   [label](url)
//   ==yellow==   <mark style="background:#hex">other colours</mark>
//
// Literal markers are escaped with a backslash (\*, \[, \], \=, \<, \\), and a plain line that
// starts like a list item or heading gets a backslash in front. Marks nest link, highlight, bold,
// underline (outermost first); numbered items are numbered again from 1 when written. Reading is
// lenient: markers that do not pair up stay as text, and any nesting order is read.

import { HIGHLIGHT_YELLOW } from './highlights';
import {
  type HeadingLevel,
  listNumbers,
  MARK_ORDER,
  type MarkName,
  normalizeBlock,
  normalizeRuns,
  type RichBlock,
  type RichMarks,
  type RichRun,
  type RichText,
} from './model';

/** A line that reads as a list item: checklist, bullet or number. */
export const LIST_LINE: RegExp = /^(?:[\u2610\u2611]\s?|\u2022\s?|\d{1,3}\.\s)/;
/** A line that reads as a heading. */
export const HEADING_LINE: RegExp = /^#{1,4} /;

const HEADING = /^(#{1,4}) (.*)$/s;
const CHECK = /^([\u2610\u2611])\s?(.*)$/s;
const BULLET = /^\u2022\s?(.*)$/s;
const NUMBER = /^\d{1,3}\.\s(.*)$/s;

/** Reads compact Markdown: one block per line. */
export function parseRichText(markdown: string): RichText {
  return markdown.split('\n').map(parseLine);
}

function parseLine(line: string): RichBlock {
  if (line.startsWith('\\')) {
    const rest = line.slice(1);
    if (LIST_LINE.test(rest) || HEADING_LINE.test(rest)) {
      return { kind: 'paragraph', runs: parseInline(rest) };
    }
  }
  let m = HEADING.exec(line);
  if (m) {
    const level = (m[1] as string).length as HeadingLevel;
    return { kind: 'heading', level, runs: parseInline(m[2] as string) };
  }
  m = CHECK.exec(line);
  if (m) return { kind: 'check', checked: m[1] === '\u2611', runs: parseInline(m[2] as string) };
  m = BULLET.exec(line);
  if (m) return { kind: 'bullet', runs: parseInline(m[1] as string) };
  m = NUMBER.exec(line);
  if (m) return { kind: 'number', runs: parseInline(m[1] as string) };
  return { kind: 'paragraph', runs: parseInline(line) };
}

/** Writes compact Markdown: numbered items numbered from 1, runs joined, escapes added. */
export function serializeRichText(text: readonly RichBlock[]): string {
  const numbers = listNumbers(text);
  return text
    .map((raw, i) => {
      const block = normalizeBlock(raw);
      const body = inlineMarkdown(block.runs);
      switch (block.kind) {
        case 'heading':
          return `${'#'.repeat(block.level ?? 1)} ${body}`;
        case 'bullet':
          return `\u2022 ${body}`;
        case 'number':
          return `${numbers[i]}. ${body}`;
        case 'check':
          return `${block.checked ? '\u2611' : '\u2610'} ${body}`;
        default:
          return LIST_LINE.test(body) || HEADING_LINE.test(body) ? `\\${body}` : body;
      }
    })
    .join('\n');
}

/** Text with its Markdown markers escaped, so it reads back as the same text. */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\*[\]=]/g, '\\$&').replace(/<(?=\/?(?:u|mark)\b)/g, '\\<');
}

// ---- writing ----

function inlineMarkdown(runs: readonly RichRun[]): string {
  return group(normalizeRuns(runs), 0);
}

// Consecutive runs that share the mark at `depth` (and its value) are written inside one pair of
// markers; inside it, the next mark groups them again.
function group(runs: readonly RichRun[], depth: number): string {
  const mark = MARK_ORDER[depth];
  if (!mark) return runs.map((run) => escapeMarkdown(run.text)).join('');
  let out = '';
  let i = 0;
  while (i < runs.length) {
    const value = markValue(runs[i] as RichRun, mark);
    let j = i + 1;
    while (j < runs.length && markValue(runs[j] as RichRun, mark) === value) j += 1;
    const inner = group(runs.slice(i, j), depth + 1);
    out += value ? wrap(mark, value, inner) : inner;
    i = j;
  }
  return out;
}

function markValue(run: RichMarks, mark: MarkName): string {
  const value = run[mark];
  return value === true ? 'on' : typeof value === 'string' ? value : '';
}

function wrap(mark: MarkName, value: string, inner: string): string {
  switch (mark) {
    case 'link':
      return `[${inner}](${encodeHref(value)})`;
    case 'highlight':
      return value === HIGHLIGHT_YELLOW
        ? `==${inner}==`
        : `<mark style="background:${value}">${inner}</mark>`;
    case 'bold':
      return `**${inner}**`;
    case 'underline':
      return `<u>${inner}</u>`;
  }
}

// A link's address can hold spaces (`#Page name`) and brackets, which would end it.
function encodeHref(href: string): string {
  return href.replace(/[ ()]/g, (c) => (c === ' ' ? '%20' : c === '(' ? '%28' : '%29'));
}

function decodeHref(href: string): string {
  return href.replace(/%2[089]/gi, (c) =>
    c === '%20' ? ' ' : c.toLowerCase() === '%28' ? '(' : ')',
  );
}

// ---- reading ----

type Token =
  | { t: 'text'; s: string }
  | { t: 'bold' | 'hl'; s: string }
  | { t: 'uOpen' | 'uClose' | 'markClose'; s: string }
  | { t: 'markOpen'; s: string; color: string }
  | { t: 'linkOpen'; s: string }
  | { t: 'linkClose'; s: string; href: string };

const ESCAPABLE = '\\*[]=<';
const MARK_OPEN = /^<mark(?: style="background:\s*(#[0-9a-fA-F]{6})")?>/;

/** Reads one line's inline Markdown into runs. */
export function parseInline(s: string): RichRun[] {
  const tokens = lex(s);
  const valid = pair(tokens);
  const runs: RichRun[] = [];
  const marks: RichMarks = {};
  const highlights: string[] = [];
  let underlines = 0;
  let bold = false;
  let yellow = false;
  for (const [i, token] of tokens.entries()) {
    if (token.t === 'text' || !valid.has(i)) {
      runs.push({ ...markCopy(marks), text: token.s });
      continue;
    }
    switch (token.t) {
      case 'bold':
        bold = !bold;
        break;
      case 'hl':
        yellow = !yellow;
        if (yellow) highlights.push(HIGHLIGHT_YELLOW);
        else highlights.splice(highlights.lastIndexOf(HIGHLIGHT_YELLOW), 1);
        break;
      case 'uOpen':
        underlines += 1;
        break;
      case 'uClose':
        underlines -= 1;
        break;
      case 'markOpen':
        highlights.push(token.color);
        break;
      case 'markClose':
        highlights.pop();
        break;
      case 'linkOpen':
        break;
      case 'linkClose':
        delete marks.link;
        break;
    }
    if (token.t === 'linkOpen') marks.link = linkHref(tokens, i);
    marks.bold = bold;
    marks.underline = underlines > 0;
    marks.highlight = highlights[highlights.length - 1];
  }
  return normalizeRuns(runs);
}

function markCopy(marks: RichMarks): RichMarks {
  const out: RichMarks = {};
  if (marks.bold) out.bold = true;
  if (marks.underline) out.underline = true;
  if (marks.link) out.link = marks.link;
  if (marks.highlight) out.highlight = marks.highlight;
  return out;
}

// The address of the link opened at token `open`: on its closing token.
function linkHref(tokens: readonly Token[], open: number): string {
  for (let i = open + 1; i < tokens.length; i++) {
    const token = tokens[i] as Token;
    if (token.t === 'linkClose') return token.href;
  }
  return '';
}

function lex(s: string): Token[] {
  const tokens: Token[] = [];
  let text = '';
  const flush = () => {
    if (text) tokens.push({ t: 'text', s: text });
    text = '';
  };
  const push = (token: Token) => {
    flush();
    tokens.push(token);
  };
  // Where the label of each link that has a matching `](address)` ends.
  const linkEnds = new Map<number, { end: number; href: string }>();
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string;
    const next = s[i + 1];
    const close = linkEnds.get(i);
    if (close) {
      linkEnds.delete(i);
      push({ t: 'linkClose', s: s.slice(i, close.end + 1), href: close.href });
      i = close.end;
    } else if (c === '\\' && next !== undefined && ESCAPABLE.includes(next)) {
      text += next;
      i += 1;
    } else if (c === '*' && next === '*') {
      push({ t: 'bold', s: '**' });
      i += 1;
    } else if (c === '=' && next === '=') {
      push({ t: 'hl', s: '==' });
      i += 1;
    } else if (c === '<' && s.startsWith('<u>', i)) {
      push({ t: 'uOpen', s: '<u>' });
      i += 2;
    } else if (c === '<' && s.startsWith('</u>', i)) {
      push({ t: 'uClose', s: '</u>' });
      i += 3;
    } else if (c === '<' && s.startsWith('</mark>', i)) {
      push({ t: 'markClose', s: '</mark>' });
      i += 6;
    } else if (c === '<' && MARK_OPEN.test(s.slice(i, i + 40))) {
      const m = MARK_OPEN.exec(s.slice(i, i + 40)) as RegExpExecArray;
      push({ t: 'markOpen', s: m[0], color: (m[1] ?? HIGHLIGHT_YELLOW).toLowerCase() });
      i += m[0].length - 1;
    } else if (c === '[') {
      const end = linkEnd(s, i);
      if (end) {
        linkEnds.set(end.close, { end: end.end, href: decodeHref(end.href) });
        push({ t: 'linkOpen', s: '[' });
      } else {
        text += c;
      }
    } else {
      text += c;
    }
  }
  flush();
  return tokens;
}

// For `[` at `open`: its `]` (no unescaped `[` before it) followed by `(address)`.
function linkEnd(s: string, open: number): { close: number; end: number; href: string } | null {
  for (let i = open + 1; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') i += 1;
    else if (c === '[') return null;
    else if (c === ']') {
      if (s[i + 1] !== '(') return null;
      const end = s.indexOf(')', i + 2);
      if (end < 0) return null;
      const href = s.slice(i + 2, end);
      return /\s/.test(href) ? null : { close: i, end, href };
    }
  }
  return null;
}

// The indexes of marker tokens that pair up; the others are read as text.
function pair(tokens: readonly Token[]): Set<number> {
  const valid = new Set<number>();
  const toggles = (t: 'bold' | 'hl') => {
    const at = tokens.flatMap((token, i) => (token.t === t ? [i] : []));
    // An odd one out (the last) stays text.
    for (const i of at.slice(0, at.length - (at.length % 2))) valid.add(i);
  };
  toggles('bold');
  toggles('hl');
  const stacked = (open: Token['t'], close: Token['t']) => {
    const stack: number[] = [];
    for (const [i, token] of tokens.entries()) {
      if (token.t === open) stack.push(i);
      else if (token.t === close && stack.length) {
        valid.add(stack.pop() as number);
        valid.add(i);
      }
    }
  };
  stacked('uOpen', 'uClose');
  stacked('markOpen', 'markClose');
  stacked('linkOpen', 'linkClose');
  return valid;
}
