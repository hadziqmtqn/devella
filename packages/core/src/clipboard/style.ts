// Copy style and paste style (Gaya: salin dan tempel gaya). Copying takes one block's look:
// colours, stroke, fill, sloppiness, text style and the like, not its content, place or size.
// Pasting sets each of those that the block it lands on has, so a shape's stroke goes onto other
// shapes and tables, and a text style onto any block with text. A Draft function: one undo step.

import type { CheckStyle, Element, Sloppiness, TextStyle } from '../model';
import type { Draft, Frozen } from '../store';

/** A block's look. Every field is optional: it is what the copied block had. */
export interface ElementStyle {
  text?: TextStyle;
  /** Note, to-do, highlighter, pen stroke and washi tape colour. */
  color?: string;
  /** Shape and table outline. */
  stroke?: string;
  strokeStyle?: Sloppiness;
  fill?: string | null;
  fillStyle?: 'solid' | 'hachure' | 'cross' | 'dots';
  edges?: 'sharp' | 'round';
  wobble?: number;
  strokeDash?: 'solid' | 'dashed' | 'dotted';
  route?: 'straight' | 'curve' | 'elbow' | 'smooth';
  /** Pen, highlighter and tape width. */
  size?: number;
  opacity?: number;
  pattern?: 'plain' | 'stripes' | 'dots' | 'grid';
  checkStyle?: CheckStyle;
  headerFill?: string;
  tint?: string | null;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** The look of `el`; a sticker has none. */
export function styleOf(el: Frozen<Element>): ElementStyle {
  const out: Mutable<ElementStyle> = {};
  const copy = structuredClone(el) as Element;
  switch (copy.type) {
    case 'text':
      out.text = copy.style;
      if (copy.checkStyle) out.checkStyle = copy.checkStyle;
      break;
    case 'note':
      out.text = copy.style;
      out.color = copy.color;
      if (copy.checkStyle) out.checkStyle = copy.checkStyle;
      break;
    case 'todo':
      out.text = copy.style;
      out.color = copy.color;
      if (copy.checkStyle) out.checkStyle = copy.checkStyle;
      break;
    case 'table':
      out.text = copy.style;
      out.stroke = copy.stroke;
      out.strokeStyle = copy.strokeStyle;
      out.headerFill = copy.headerFill;
      break;
    case 'shape':
      out.stroke = copy.stroke;
      out.strokeStyle = copy.strokeStyle;
      out.wobble = copy.wobble;
      if (copy.label) out.text = copy.label.style;
      if (copy.strokeDash) out.strokeDash = copy.strokeDash;
      if (copy.shape === 'line' || copy.shape === 'arrow') {
        if (copy.route) out.route = copy.route;
      } else {
        out.fill = copy.fill;
        if (copy.fillStyle) out.fillStyle = copy.fillStyle;
        if (copy.edges) out.edges = copy.edges;
      }
      break;
    case 'highlight':
      out.color = copy.color;
      out.size = copy.size;
      out.opacity = copy.opacity;
      break;
    case 'stroke':
      out.color = copy.color;
      out.size = copy.size;
      break;
    case 'tape':
      out.color = copy.color;
      out.size = copy.size;
      out.pattern = copy.pattern;
      break;
    case 'image':
      if (copy.caption) out.text = copy.caption.style;
      if (copy.tint !== undefined) out.tint = copy.tint;
      break;
    default:
      break;
  }
  return out;
}

/** Whether `style` has anything to paste. */
export function hasStyle(style: ElementStyle | null | undefined): style is ElementStyle {
  return style != null && Object.keys(style).length > 0;
}

// Sets on `el` the parts of `style` it has.
function apply(el: Element, style: ElementStyle): void {
  const text = style.text;
  switch (el.type) {
    case 'text':
    case 'note':
    case 'todo':
      if (text) el.style = { ...text };
      if (style.checkStyle) el.checkStyle = style.checkStyle;
      if (el.type !== 'text' && style.color !== undefined) el.color = style.color;
      break;
    case 'table':
      if (text) el.style = { ...text };
      if (style.stroke !== undefined) el.stroke = style.stroke;
      if (style.strokeStyle) el.strokeStyle = style.strokeStyle;
      if (style.headerFill !== undefined) el.headerFill = style.headerFill;
      break;
    case 'shape':
      if (style.stroke !== undefined) el.stroke = style.stroke;
      if (style.strokeStyle) el.strokeStyle = style.strokeStyle;
      if (style.wobble !== undefined) el.wobble = style.wobble;
      if (style.strokeDash) el.strokeDash = style.strokeDash;
      if (text && el.label) el.label = { ...el.label, style: { ...text } };
      if (el.shape === 'line' || el.shape === 'arrow') {
        if (style.route) el.route = style.route;
      } else {
        if (style.fill !== undefined) el.fill = style.fill;
        if (style.fillStyle) el.fillStyle = style.fillStyle;
        if (style.edges && el.shape === 'rect') el.edges = style.edges;
      }
      break;
    case 'highlight':
      if (style.color !== undefined) el.color = style.color;
      if (style.size !== undefined) el.size = style.size;
      if (style.opacity !== undefined) el.opacity = style.opacity;
      break;
    case 'stroke':
      if (style.color !== undefined) el.color = style.color;
      if (style.size !== undefined) el.size = style.size;
      break;
    case 'tape':
      if (style.color !== undefined) el.color = style.color;
      if (style.size !== undefined) el.size = style.size;
      if (style.pattern) el.pattern = style.pattern;
      break;
    case 'image':
      if (text && el.caption) el.caption = { ...el.caption, style: { ...text } };
      if (style.tint !== undefined) el.tint = style.tint;
      break;
    default:
      break;
  }
}

/**
 * Pastes `style` onto elements `ids`: each takes the parts it has. Locked elements take it too:
 * locking holds a block's place, not its look. Returns whether any changed.
 */
export function pasteStyle(draft: Draft, ids: Iterable<string>, style: ElementStyle): boolean {
  let changed = false;
  for (const id of new Set(ids)) {
    const before = draft.element(id);
    if (!before) continue;
    draft.updateElement(id, (el) => apply(el, style));
    if (draft.element(id) !== before) changed = true;
  }
  return changed;
}
