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

/**
 * Makes `el` draw `node` by changing attributes and text only, when both have the same elements
 * (tags, nesting and order); returns false, changing nothing, when they don't. For drawings that
 * change with the viewport: WebKit ends a trackpad gesture when a node it is tied to leaves the DOM.
 */
export function patchDom(el: Element, node: SvgNode): boolean {
  if (!sameShape(el, node)) return false;
  patch(el, node);
  return true;
}

function sameShape(el: Element, node: SvgNode): boolean {
  if (el.tagName.toLowerCase() !== node.tag.toLowerCase()) return false;
  const children = Array.from(el.childNodes);
  if (children.length !== node.children.length) return false;
  return node.children.every((child, i) => {
    const now = children[i] as Node;
    if (typeof child === 'string') return now.nodeType === 3;
    return now.nodeType === 1 && sameShape(now as Element, child);
  });
}

function patch(el: Element, node: SvgNode): void {
  const attrs = new Map<string, string>();
  for (const [name, value] of Object.entries(node.attrs)) {
    if (value !== undefined) attrs.set(name, attrValue(value));
  }
  for (const name of el.getAttributeNames()) if (!attrs.has(name)) el.removeAttribute(name);
  for (const [name, value] of attrs)
    if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  const children = Array.from(el.childNodes);
  node.children.forEach((child, i) => {
    const now = children[i] as Node;
    if (typeof child !== 'string') patch(now as Element, child);
    else if ((now as CharacterData).data !== child) (now as CharacterData).data = child;
  });
}

/** `patchDom` for all the children of `parent` at once: they become `nodes`, or nothing changes. */
export function patchChildren(parent: Element, nodes: readonly SvgNode[]): boolean {
  const children = Array.from(parent.childNodes);
  const fits =
    children.length === nodes.length &&
    nodes.every((node, i) => {
      const now = children[i] as Node;
      return now.nodeType === 1 && sameShape(now as Element, node);
    });
  if (!fits) return false;
  nodes.forEach((node, i) => {
    patch(children[i] as Element, node);
  });
  return true;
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
