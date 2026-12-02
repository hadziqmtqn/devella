import { type Box, contains, rotatedBounds } from './geometry';
import type { Document, Element, ShapeElement } from './types';

/**
 * Measures a block whose size comes from its laid-out content (text, sticky notes, to-do lists,
 * tables). Returns its unrotated size, or null when it can't be measured. Core has no text
 * layout without a DOM, so the editor passes this in when it has one.
 */
export type MeasureBlock = (element: Element) => { width: number; height: number } | null;

/** How close (px) a v1 line end must be to a block to be attached to it. */
const BIND_DISTANCE = 12;

const isLine = (el: Element): el is ShapeElement =>
  el.type === 'shape' && (el.shape === 'line' || el.shape === 'arrow');

/**
 * Schema 1 had no line bindings. Line ends already within 12 px of a block get `startBinding` /
 * `endBinding`, so they follow the block from now on. Mutates and returns `doc`.
 */
export function migrateV1ToV2(doc: Document, measure?: MeasureBlock): Document {
  const sheets = new Map(doc.sheets.map((s) => [s.id, s]));
  const offset = (el: Element) => {
    const sheet = el.parentId === null ? undefined : sheets.get(el.parentId);
    return sheet ? { x: sheet.x, y: sheet.y } : { x: 0, y: 0 };
  };

  // Topmost first: sheets in order, then loose elements; within each, by z.
  const order = [...doc.sheets.map((s) => s.id), null].flatMap((parentId) =>
    doc.elements.filter((el) => el.parentId === parentId).sort((a, b) => a.z - b.z),
  );
  const targets: { el: Element; box: Box }[] = [];
  for (const el of order.reverse()) {
    const size = blockSize(el, measure);
    if (!size) continue;
    const o = offset(el);
    const local = { x: size.x + o.x, y: size.y + o.y, width: size.width, height: size.height };
    targets.push({ el, box: rotatedBounds(local, el.rotation) });
  }

  const targetAt = (x: number, y: number): Element | undefined => {
    let best: { el: Element; area: number } | undefined;
    for (const { el, box } of targets) {
      if (!contains(box, x, y, BIND_DISTANCE)) continue;
      if (contains(box, x, y)) return el;
      const area = box.width * box.height;
      if (!best || area < best.area) best = { el, area };
    }
    return best?.el;
  };

  for (const el of doc.elements) {
    if (!isLine(el) || el.startBinding || el.endBinding) continue;
    const o = offset(el);
    const start = targetAt(o.x + el.x, o.y + el.y);
    const end = targetAt(o.x + el.x + el.width, o.y + el.y + el.height);
    if (start) el.startBinding = { elementId: start.id };
    if (end && end !== start) el.endBinding = { elementId: end.id };
  }

  doc.schemaVersion = 2;
  return doc;
}

// The unrotated box of a block a line can attach to, relative to its parent; null otherwise.
function blockSize(el: Element, measure?: MeasureBlock): Box | null {
  switch (el.type) {
    case 'shape': {
      if (el.shape === 'line' || el.shape === 'arrow') return null;
      const x = Math.min(el.x, el.x + el.width);
      const y = Math.min(el.y, el.y + el.height);
      return { x, y, width: Math.abs(el.width), height: Math.abs(el.height) };
    }
    case 'image':
      return { x: el.x, y: el.y, width: el.width, height: el.height };
    case 'note': {
      const size = measure?.(el) ?? { width: el.width, height: el.minHeight };
      return { x: el.x, y: el.y, ...size };
    }
    case 'text':
    case 'todo':
    case 'table': {
      const size = measure?.(el);
      return size ? { x: el.x, y: el.y, ...size } : null;
    }
    default:
      return null;
  }
}
