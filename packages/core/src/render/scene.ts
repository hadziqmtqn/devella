import type { Document, Element, ElementType, Sheet } from '../model';
import type { Box } from '../model/geometry';
import { type SheetOrigin, sheetOrigins } from '../pages';
import type { Frozen } from '../store';
import { paperPattern } from './paper';
import { h, num, type SvgNode } from './svg';

export interface RenderContext {
  /** Starts every id the scene defines (clip paths), so two editors on one page don't clash. */
  idPrefix: string;
}

type Renderer<T extends Element> = (element: Frozen<T>, ctx: RenderContext) => SvgNode | null;

/**
 * Renderers per element type. A type without one is drawn as a dashed placeholder box until its
 * block is built (M2 issues add entries here).
 */
export const elementRenderers: { [K in ElementType]?: Renderer<Extract<Element, { type: K }>> } =
  {};

const PLACEHOLDER = '#8e8aa8';

/** One element, wrapped in a group that carries its id. */
export function renderElement(element: Frozen<Element>, ctx: RenderContext): SvgNode {
  const render = elementRenderers[element.type] as Renderer<Element> | undefined;
  const drawn = render ? render(element, ctx) : placeholder(element);
  return h('g', { 'data-id': element.id }, [drawn]);
}

/**
 * A sheet's paper and the group its elements go in (the last child), clipped to the paper. `at`
 * is where the sheet is drawn (see `sheetOrigins`); default its own `x`, `y`.
 */
export function renderSheet(
  sheet: Frozen<Sheet>,
  ctx: RenderContext,
  at: SheetOrigin = sheet,
): SvgNode {
  const clipId = `${ctx.idPrefix}-clip-${sheet.id}`;
  const size = { width: sheet.width, height: sheet.height };
  return h('g', { 'data-sheet': sheet.id, transform: `translate(${num(at.x)} ${num(at.y)})` }, [
    h('clipPath', { id: clipId }, [h('rect', size)]),
    h('rect', { class: 'paper', ...size, fill: sheet.paper.color }),
    paperPattern(sheet, ctx),
    h('g', { 'clip-path': `url(#${clipId})` }),
  ]);
}

export interface SceneOrder {
  sheets: { sheet: Frozen<Sheet>; elements: Frozen<Element>[] }[];
  /** Elements on the canvas itself, drawn above every sheet. */
  loose: Frozen<Element>[];
}

/** Drawing order: sheets in document order, each with its elements by z; then loose elements. */
export function sceneOrder(doc: Frozen<Document>): SceneOrder {
  const bySheet = new Map<string, Frozen<Element>[]>(doc.sheets.map((s) => [s.id, []]));
  const loose: Frozen<Element>[] = [];
  for (const el of doc.elements) {
    const list = el.parentId === null ? undefined : bySheet.get(el.parentId);
    (list ?? loose).push(el);
  }
  const byZ = (a: Frozen<Element>, b: Frozen<Element>) => a.z - b.z; // stable: ties keep order
  return {
    sheets: doc.sheets.map((sheet) => ({
      sheet,
      elements: (bySheet.get(sheet.id) ?? []).sort(byZ),
    })),
    loose: loose.sort(byZ),
  };
}

/** The whole document as one SVG group in world coordinates, without a DOM. */
export function renderScene(doc: Frozen<Document>, ctx: RenderContext): SvgNode {
  const order = sceneOrder(doc);
  const origins = sheetOrigins(doc);
  const sheets = order.sheets.map(({ sheet, elements }) => {
    const group = renderSheet(sheet, ctx, origins.get(sheet.id));
    const content = group.children[group.children.length - 1] as SvgNode;
    content.children.push(...elements.map((el) => renderElement(el, ctx)));
    return group;
  });
  return h('g', { 'data-layer': 'world' }, [
    h('g', { 'data-layer': 'sheets' }, sheets),
    h(
      'g',
      { 'data-layer': 'loose' },
      order.loose.map((el) => renderElement(el, ctx)),
    ),
  ]);
}

// Blocks turn around their centre; lines, ink, highlights and tape store their own geometry.
const ROTATABLE = new Set<ElementType>(['text', 'note', 'todo', 'table', 'sticker', 'image']);

/** Whether `el` turns around its centre by `el.rotation`. */
export function rotates(el: Frozen<Element>): boolean {
  if (el.rotation === 0) return false;
  if (el.type === 'shape') return el.shape !== 'line' && el.shape !== 'arrow';
  return ROTATABLE.has(el.type);
}

/**
 * A rough box for an element before rotation: what the placeholder draws and what viewport
 * culling indexes. Real renderers measure text; this only has to be close.
 */
export function roughBox(el: Frozen<Element>): Box {
  switch (el.type) {
    case 'text': {
      const lines = el.text.split('\n').length;
      return {
        x: el.x,
        y: el.y,
        width: el.width,
        height: lines * el.style.fontSize * el.style.lineHeight,
      };
    }
    case 'note':
      return { x: el.x, y: el.y, width: el.width, height: el.minHeight };
    case 'todo': {
      const line = el.style.fontSize * el.style.lineHeight;
      return { x: el.x, y: el.y, width: el.width, height: (el.items.length + 1) * line + 24 };
    }
    case 'table': {
      const row = el.style.fontSize * el.style.lineHeight + 12;
      const width = el.colWidths.reduce((sum, w) => sum + w, 0);
      return { x: el.x, y: el.y, width, height: el.cells.length * row };
    }
    case 'shape':
      return {
        x: Math.min(el.x, el.x + el.width),
        y: Math.min(el.y, el.y + el.height),
        width: Math.abs(el.width),
        height: Math.abs(el.height),
      };
    case 'sticker':
    case 'image':
      return { x: el.x, y: el.y, width: el.width, height: el.height };
    default: {
      // Points are relative to the element's x, y.
      const xs = el.points.map((p) => p[0]);
      const ys = el.points.map((p) => p[1]);
      const pad = el.size / 2;
      const x1 = Math.min(...xs) - pad;
      const y1 = Math.min(...ys) - pad;
      return {
        x: el.x + x1,
        y: el.y + y1,
        width: Math.max(...xs) + pad - x1,
        height: Math.max(...ys) + pad - y1,
      };
    }
  }
}

function placeholder(el: Frozen<Element>): SvgNode {
  const look = {
    'data-placeholder': el.type,
    fill: 'none',
    stroke: PLACEHOLDER,
    'stroke-width': 1,
    'stroke-dasharray': '6 4',
    // No `vector-effect: non-scaling-stroke`: WebKit redoes such strokes on every pan and zoom,
    // which took a 2,000-element page from 17 to 30 ms a frame.
  };
  if (el.type === 'shape' && (el.shape === 'line' || el.shape === 'arrow')) {
    return h('line', { ...look, x1: el.x, y1: el.y, x2: el.x + el.width, y2: el.y + el.height });
  }
  const box = roughBox(el);
  const rect = h('rect', { ...look, x: box.x, y: box.y, width: box.width, height: box.height });
  if (!rotates(el)) return rect;
  const cx = num(box.x + box.width / 2);
  const cy = num(box.y + box.height / 2);
  return h('g', { transform: `rotate(${num(el.rotation)} ${cx} ${cy})` }, [rect]);
}
