// A tiny SVG tree. Renderers build it without a DOM; it becomes a string (export, thumbnails,
// Node) or real elements (the editor).

export const SVG_NS = 'http://www.w3.org/2000/svg';

export type SvgAttrs = Record<string, string | number | undefined>;
export type SvgChild = SvgNode | string;

export interface SvgNode {
  tag: string;
  attrs: SvgAttrs;
  children: SvgChild[];
}

/** Builds a node. `undefined` attributes and `null` / `false` children are left out. */
export function h(
  tag: string,
  attrs: SvgAttrs = {},
  children: (SvgChild | null | false | undefined)[] = [],
): SvgNode {
  return { tag, attrs, children: children.filter((c): c is SvgChild => c != null && c !== false) };
}

/** A number for an attribute: at most two decimals, no `-0`. */
export function num(value: number): string {
  // Hundredths as an integer, written out digit groups at a time: the same text as
  // `String(Math.round(value * 100) / 100)`, at about half the cost. Ink outlines write
  // hundreds of numbers per element.
  const n = Math.round(value * 100);
  if (!Number.isFinite(n)) return String(n);
  const abs = n < 0 ? -n : n;
  const whole = Math.floor(abs / 100);
  const cents = abs - whole * 100;
  const text =
    cents === 0
      ? `${whole}`
      : cents % 10 === 0
        ? `${whole}.${cents / 10}`
        : `${whole}.${cents < 10 ? '0' : ''}${cents}`;
  return n < 0 ? `-${text}` : text;
}

function attrValue(value: string | number): string {
  return typeof value === 'number' ? num(value) : value;
}

const escapeText = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (s: string) => escapeText(s).replace(/"/g, '&quot;');

/** Serializes a node and everything inside it. */
export function toSvgString(node: SvgChild): string {
  if (typeof node === 'string') return escapeText(node);
  let attrs = '';
  for (const [name, value] of Object.entries(node.attrs)) {
    if (value !== undefined) attrs += ` ${name}="${escapeAttr(attrValue(value))}"`;
  }
  if (node.children.length === 0) return `<${node.tag}${attrs}/>`;
  return `<${node.tag}${attrs}>${node.children.map(toSvgString).join('')}</${node.tag}>`;
}

/** Creates real SVG elements for a node, in `doc`. */
export function toDom(node: SvgNode, doc: globalThis.Document): SVGElement {
  const el = doc.createElementNS(SVG_NS, node.tag) as SVGElement;
  for (const [name, value] of Object.entries(node.attrs)) {
    if (value !== undefined) el.setAttribute(name, attrValue(value));
  }
  for (const child of node.children) {
    el.appendChild(typeof child === 'string' ? doc.createTextNode(child) : toDom(child, doc));
  }
  return el;
}
