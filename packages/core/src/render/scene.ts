import { AS_CHOSEN, canvasTone, type Palette, paletteFor, type Tone } from '../color';
import type { Translate } from '../i18n';
import { renderImage } from '../image/render';
import type { ImageSources } from '../image/sources';
import { renderHighlight, renderStroke } from '../ink/render';
import type { LineScene } from '../lines/attach';
import { documentScene } from '../lines/sync';
import type { Document, Element, ElementType, Sheet } from '../model';
import { centerOf, isLine, localBox, rotationOf } from '../model/geometry';
import { renderCover } from '../notebook/cover';
import { renderGrain } from '../notebook/grain';
import { type SheetOrigin, sheetOrigins } from '../pages';
import { renderShape } from '../shapes/render';
import { renderSticker } from '../stickers/render';
import type { Frozen } from '../store';
import { renderTable } from '../table/render';
import { renderTape } from '../tape/render';
import { renderTodo } from '../todo/render';
import type { Detail } from './detail';
import { paperLines } from './paper';
import { h, num, type SvgNode } from './svg';
import { INK, inkOn, inkStyle, renderNote, renderText } from './text';

export interface RenderContext {
  /** Starts every id the scene defines (clip paths), so two editors on one page don't clash. */
  idPrefix: string;
  /** The editor's translator, for words and numbers drawn on blocks. Default English. */
  t?: Translate;
  /** Drawn for the editor: controls that only act on a click (a to-do's "+ Add task") are drawn too. */
  interactive?: boolean;
  /** The rest of the document, for lines whose ends are worked out from their blocks. */
  scene?: LineScene;
  /** How much detail hand-drawn outlines get (see detail.ts). Default full, as in exports. */
  detail?: Detail;
  /** Where pictures' files are drawn from. Without it, every picture shows as missing. */
  images?: ImageSources;
}

/**
 * Draws one element. `palette` is the colours of what it sits on: as chosen on paper and on a
 * light canvas, derived tones loose on a dark canvas. Every colour drawn goes through it.
 */
type Renderer<T extends Element> = (
  element: Frozen<T>,
  ctx: RenderContext,
  palette: Palette,
) => SvgNode | null;

/**
 * Renderers per element type. A type without one, or a renderer that returns null (a shape kind
 * not built yet), is drawn as a dashed placeholder box until its block is built (M2 issues add
 * entries here; lines and arrows, #15, take their colours from the palette like the rest).
 */
export const elementRenderers: { [K in ElementType]?: Renderer<Extract<Element, { type: K }>> } = {
  text: renderText,
  note: renderNote,
  shape: renderShape,
  todo: renderTodo,
  table: renderTable,
  stroke: renderStroke,
  highlight: renderHighlight,
  image: renderImage,
  tape: renderTape,
  sticker: renderSticker,
};

/**
 * The automatic ink for loose elements: from the canvas colour, or undefined to follow the theme
 * (the editor's stylesheet sets `--devella-ink` per theme).
 */
export function canvasInk(canvas: Frozen<Document['canvas']>): string | undefined {
  return canvas.color === null ? undefined : inkStyle(inkOn(canvas.color));
}

/**
 * The palette for elements outside a sheet: derived tones when the canvas is dark, from its own
 * colour or, when it has none, from `theme` (the tone the editor's theme gives the desk).
 */
export function loosePalette(canvas: Frozen<Document['canvas']>, theme: Tone): Palette {
  return paletteFor(canvasTone(canvas.color, theme));
}

const PLACEHOLDER = '#8e8aa8';

/** One element in `palette`'s colours, wrapped in a group that carries its id. */
export function renderElement(
  element: Frozen<Element>,
  ctx: RenderContext,
  palette: Palette = AS_CHOSEN,
): SvgNode {
  const render = elementRenderers[element.type] as Renderer<Element> | undefined;
  const drawn = render?.(element, ctx, palette) ?? placeholder(element);
  return h('g', { 'data-id': element.id }, [drawn]);
}

/** The id of the clip path that keeps what is on sheet `sheetId` to its paper. */
export function sheetClipId(idPrefix: string, sheetId: string): string {
  return `${idPrefix}-clip-${sheetId}`;
}

/**
 * A sheet's paper and the group its elements go in (the last child), clipped to the paper. `at`
 * is where the sheet is drawn (see `sheetOrigins`); default its own `x`, `y`. `title` is the
 * document's, which a cover's label shows.
 */
export function renderSheet(
  sheet: Frozen<Sheet>,
  ctx: RenderContext,
  at: SheetOrigin = sheet,
  title = '',
): SvgNode {
  const clipId = sheetClipId(ctx.idPrefix, sheet.id);
  const size = { width: sheet.width, height: sheet.height };
  const color = paperColor(sheet);
  return h('g', { 'data-sheet': sheet.id, transform: `translate(${num(at.x)} ${num(at.y)})` }, [
    h('clipPath', { id: clipId }, [h('rect', size)]),
    h('rect', { class: 'paper', ...size, fill: color }),
    renderCover(sheet, title, ctx),
    paperLines(sheet, ctx),
    renderGrain(sheet, ctx),
    // Elements on the paper: automatic ink follows the paper's colour.
    h('g', { 'clip-path': `url(#${clipId})`, style: inkStyle(inkOn(color)) }),
  ]);
}

/** The colour a sheet is filled with: its paper's, or a cover's cloth (notebook/cover.ts). */
export function paperColor(sheet: Frozen<Sheet>): string {
  return sheet.paper.template === 'cover' && sheet.cover ? sheet.cover.color : sheet.paper.color;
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

/**
 * The whole document as one SVG group in world coordinates, without a DOM. `theme` stands in for
 * the editor's theme when the canvas has no colour of its own (default light): with the editor's
 * theme, elements outside a sheet get the same colours as on screen.
 */
export function renderScene(
  doc: Frozen<Document>,
  ctx: RenderContext,
  theme: Tone = 'light',
): SvgNode {
  ctx = { ...ctx, scene: documentScene(doc) };
  const order = sceneOrder(doc);
  const palette = loosePalette(doc.canvas, theme);
  const origins = sheetOrigins(doc);
  const sheets = order.sheets.map(({ sheet, elements }) => {
    const group = renderSheet(sheet, ctx, origins.get(sheet.id), doc.title);
    const content = group.children[group.children.length - 1] as SvgNode;
    content.children.push(...elements.map((el) => renderElement(el, ctx)));
    return group;
  });
  return h('g', { 'data-layer': 'world' }, [
    h('g', { 'data-layer': 'sheets' }, sheets),
    h(
      'g',
      // Exported without the editor's stylesheet: the theme's ink is set here.
      {
        'data-layer': 'loose',
        'data-tone': palette.dark ? 'dark' : 'light',
        style: inkStyle(palette.dark ? INK.light : INK.dark),
      },
      order.loose.map((el) => renderElement(el, ctx, palette)),
    ),
  ]);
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
  if (isLine(el)) {
    return h('line', { ...look, x1: el.x, y1: el.y, x2: el.x + el.width, y2: el.y + el.height });
  }
  const box = localBox(el);
  const rect = h('rect', { ...look, x: box.x, y: box.y, width: box.width, height: box.height });
  const rotation = rotationOf(el);
  if (!rotation) return rect;
  const c = centerOf(box);
  return h('g', { transform: `rotate(${num(rotation)} ${num(c.x)} ${num(c.y)})` }, [rect]);
}
