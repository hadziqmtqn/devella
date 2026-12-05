// Rich text in the typing surface's DOM: the HTML it is shown as, how what the browser left after
// an edit is read back, and places in it (a DOM node and offset) as rich text positions. Each
// block is a `<div data-block>` holding text inside `<span data-link>`, `<mark>`, `<b>` and
// `<u>`, nested in that order; list markers are drawn by CSS from the block's attributes.

import { ruledLine, ruledSpacing } from '../ruled/spacing';
import { type LayoutStyle, textMeasurer } from '../text/layout';
import type { RichPos } from './edit';
import { HIGHLIGHT_YELLOW } from './highlights';
import { centredLine, listIndent } from './layout';
import {
  blockText,
  HEADING_SIZES,
  type HeadingLevel,
  listNumbers,
  normalizeBlock,
  normalizeRuns,
  type RichBlock,
  type RichBlockKind,
  type RichMarks,
  type RichRun,
  type RichText,
} from './model';

const KINDS: readonly RichBlockKind[] = ['paragraph', 'heading', 'bullet', 'number', 'check'];

/** One node the surface draws: an element with attributes and children, or text. */
type Shape = string | { tag: string; attrs: [string, string][]; children: Shape[] };

/**
 * `text` as the surface draws it. Indents are in em of the block's own size, so a zoom only
 * changes the surface's font size and `--devella-zoom`.
 */
function richShapes(text: RichText, style: LayoutStyle): Shape[] {
  const numbers = listNumbers(text);
  const rules = ruledSpacing(style.ruled);
  return text.map((raw, i) => {
    const block = normalizeBlock(raw);
    const size = block.kind === 'heading' ? HEADING_SIZES[block.level ?? 1] : style.fontSize;
    const indent = listIndent(block, size, numbers[i] ?? 0, style);
    const css: string[] = [];
    // In px at the zoom (the surface sets --devella-zoom), so a heading is exactly its size.
    if (size !== style.fontSize) css.push(`font-size:calc(${size}px * var(--devella-zoom,1))`);
    if (indent) css.push(`--in:${em(indent / size)}em`);
    if (rules) css.push(...ruledCss(size, rules, style));
    const attrs: [string, string][] = [
      ['data-block', ''],
      ['data-kind', block.kind],
    ];
    if (block.kind === 'heading') attrs.push(['data-level', String(block.level)]);
    if (block.kind === 'number') attrs.push(['data-number', String(numbers[i])]);
    if (block.kind === 'check' && block.checked) attrs.push(['data-checked', '']);
    if (css.length) attrs.push(['style', css.join(';')]);
    const children = block.runs.length
      ? block.runs.map(runShape)
      : [{ tag: 'br', attrs: [], children: [] }];
    return { tag: 'div', attrs, children };
  });
}

// On ruled paper a block's lines are whole rules tall (as the layout makes them), and the block is
// shifted so its baselines sit where the layout puts them: CSS centres the text in each line.
function ruledCss(size: number, rules: number, style: LayoutStyle): string[] {
  const line = ruledLine(size, rules);
  const metrics = textMeasurer().metrics({ family: style.font, size });
  const shift = line.baseline - centredLine(size, line.height / size, metrics).baseline;
  const px = (n: number) => `calc(${em(n)}px * var(--devella-zoom,1))`;
  return Math.abs(shift) < 0.01
    ? [`line-height:${px(line.height)}`]
    : [`line-height:${px(line.height)}`, `top:${px(shift)}`];
}

function em(n: number): string {
  return String(Math.round(n * 1000) / 1000);
}

function runShape(run: RichRun): Shape {
  let shape: Shape = run.text;
  const wrap = (tag: string, attrs: [string, string][] = []) => {
    shape = { tag, attrs, children: [shape] };
  };
  if (run.underline) wrap('u');
  if (run.bold) wrap('b');
  if (run.highlight) {
    wrap('mark', [
      ['data-color', run.highlight],
      ['style', `background:${run.highlight}`],
    ]);
  }
  if (run.link) wrap('span', [['data-link', run.link]]);
  return shape;
}

function build(doc: Document, shape: Shape): Node {
  if (typeof shape === 'string') return doc.createTextNode(shape);
  const el = doc.createElement(shape.tag);
  for (const [name, value] of shape.attrs) el.setAttribute(name, value);
  for (const child of shape.children) el.appendChild(build(doc, child));
  return el;
}

// Whether `node` is drawn as `shape` (its tag, the attributes that matter, and its text).
function same(node: Node | undefined, shape: Shape): boolean {
  if (!node) return false;
  if (typeof shape === 'string') return node.nodeType === 3 && (node as Text).data === shape;
  if (node.nodeType !== 1) return false;
  const el = node as Element;
  if (el.tagName.toLowerCase() !== shape.tag) return false;
  for (const name of DRAWN_ATTRS) {
    const want = shape.attrs.find(([n]) => n === name)?.[1] ?? null;
    if (el.getAttribute(name) !== want) return false;
  }
  const children = Array.from(el.childNodes);
  return (
    children.length === shape.children.length &&
    shape.children.every((c, i) => same(children[i], c))
  );
}

const DRAWN_ATTRS = [
  'data-kind',
  'data-level',
  'data-number',
  'data-checked',
  'data-color',
  'data-link',
  'style',
];

/**
 * Draws `text` in `root`, unless it already shows it as drawn (what the browser typed into it).
 * Returns whether it drew.
 */
export function drawRich(root: Element, text: RichText, style: LayoutStyle): boolean {
  const shapes = richShapes(text, style);
  const children = Array.from(root.childNodes);
  if (children.length === shapes.length && shapes.every((shape, i) => same(children[i], shape))) {
    return false;
  }
  const doc = root.ownerDocument;
  root.replaceChildren(...shapes.map((shape) => build(doc, shape)));
  return true;
}

/** What `root` (the surface) holds now, as rich text. */
export function readRich(root: Element): RichText {
  const blocks: RichBlock[] = [];
  let loose: RichRun[] | null = null;
  for (const node of Array.from(root.childNodes)) {
    if (node.nodeType === 1 && isBlockElement(node as Element)) {
      loose = null;
      blocks.push(readBlock(node as Element));
      continue;
    }
    // Text the browser left outside a block joins a plain line.
    if (!loose) {
      loose = [];
      blocks.push({ kind: 'paragraph', runs: loose });
    }
    readInline(node, {}, loose);
  }
  if (!blocks.length) blocks.push({ kind: 'paragraph', runs: [] });
  return blocks.map((block) => normalizeBlock({ ...block, runs: normalizeRuns(block.runs) }));
}

function isBlockElement(el: Element): boolean {
  const tag = el.tagName.toUpperCase();
  return tag === 'DIV' || tag === 'P';
}

function readBlock(el: Element): RichBlock {
  const kindAttr = el.getAttribute('data-kind') as RichBlockKind | null;
  const kind = kindAttr && KINDS.includes(kindAttr) ? kindAttr : 'paragraph';
  const runs: RichRun[] = [];
  for (const child of Array.from(el.childNodes)) readInline(child, {}, runs);
  const block: RichBlock = { kind, runs };
  if (kind === 'heading') {
    const level = Number(el.getAttribute('data-level'));
    block.level = (level >= 1 && level <= 4 ? level : 1) as HeadingLevel;
  }
  if (kind === 'check') block.checked = el.hasAttribute('data-checked');
  return block;
}

function readInline(node: Node, marks: RichMarks, out: RichRun[]): void {
  if (node.nodeType === 3) {
    const text = ((node as Text).data ?? '').replace(/ /g, ' ').replace(/[\n\r​]/g, '');
    if (text) out.push({ ...marks, text });
    return;
  }
  if (node.nodeType !== 1) return;
  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();
  if (tag === 'BR') return;
  const next = { ...marks };
  // What the browser itself made carries its format in a style (`style` is absent in tests).
  const css = el.style as Partial<CSSStyleDeclaration> | undefined;
  if (
    tag === 'B' ||
    tag === 'STRONG' ||
    Number(css?.fontWeight) >= 600 ||
    css?.fontWeight === 'bold'
  ) {
    next.bold = true;
  }
  if (
    tag === 'U' ||
    css?.textDecorationLine?.includes('underline') ||
    css?.textDecoration?.includes('underline')
  ) {
    next.underline = true;
  }
  const background = el.getAttribute('data-color') ?? (css?.backgroundColor || css?.background);
  if (tag === 'MARK' || background) {
    const hex = colorHex(background ?? '');
    if (hex) next.highlight = hex;
    else if (tag === 'MARK') next.highlight = HIGHLIGHT_YELLOW;
  }
  const link = el.getAttribute('data-link') ?? (tag === 'A' ? el.getAttribute('href') : null);
  if (link) next.link = link;
  for (const child of Array.from(el.childNodes)) readInline(child, next, out);
}

/** A CSS colour (`#rrggbb`, `#rgb` or `rgb(…)`) as lowercase `#rrggbb`, or null. */
export function colorHex(color: string): string | null {
  const c = color.trim().toLowerCase();
  let m = /#([0-9a-f]{6})\b/.exec(c);
  if (m) return `#${m[1]}`;
  m = /#([0-9a-f]{3})\b/.exec(c);
  if (m) return `#${Array.from(m[1] as string, (d) => d + d).join('')}`;
  m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(c);
  if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return null;
  return `#${[m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`;
}

/** The block element of `root` that holds `node`, and its index. */
function blockOf(root: Element, node: Node): { el: Element; index: number } | null {
  let at: Node | null = node;
  while (at && at.parentNode !== root) at = at.parentNode;
  if (at?.nodeType !== 1) return null;
  const index = Array.from(root.children).indexOf(at as Element);
  return index < 0 ? null : { el: at as Element, index };
}

/** A DOM place (`node`, `offset`) inside `root` as a rich text position, or null outside it. */
export function posFromDom(root: Element, node: Node, offset: number): RichPos | null {
  if (node === root) {
    const child = root.children[Math.min(offset, root.children.length - 1)];
    if (!child) return { block: 0, offset: 0 };
    const index = Math.min(offset, root.children.length - 1);
    return offset >= root.children.length
      ? { block: index, offset: blockText(readBlock(child)).length }
      : { block: index, offset: 0 };
  }
  const block = blockOf(root, node);
  if (!block) return null;
  const range = root.ownerDocument.createRange();
  range.setStart(block.el, 0);
  range.setEnd(node, offset);
  return { block: block.index, offset: range.toString().length };
}

/** A rich text position as a DOM place in `root` (shown as `richHtml` drew it). */
export function domFromPos(root: Element, pos: RichPos): { node: Node; offset: number } {
  const block = root.children[Math.min(pos.block, root.children.length - 1)];
  if (!block) return { node: root, offset: 0 };
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(block, 4 /* NodeFilter.SHOW_TEXT */);
  let left = pos.offset;
  let last: Text | null = null;
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const length = node.data.length;
    if (left <= length) return { node, offset: left };
    left -= length;
    last = node;
  }
  return last ? { node: last, offset: last.data.length } : { node: block, offset: 0 };
}
