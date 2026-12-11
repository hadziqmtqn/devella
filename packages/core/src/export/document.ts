// One export frame as a standalone SVG document, without a DOM: the same renderers as the canvas
// (scene.ts) at full detail, the canvas background where the scope takes it in, and the Devella
// watermark at the bottom-right of every frame, last, on top of everything. The product keeps it
// in every export: there is no option that leaves it out.

import { canvasTone, type Tone, toneOfColor } from '../color';
import { createTranslator, type Translate } from '../i18n';
import type { ImageSources } from '../image/sources';
import { documentScene } from '../lines/sync';
import type { Document, Element, Sheet } from '../model';
import type { Box } from '../model/geometry';
import { sheetOrigins } from '../pages';
import { DESK_THEME, deskVars, renderDesk } from '../render/desk';
import {
  loosePalette,
  paperColor,
  type RenderContext,
  renderElement,
  renderSheet,
  sceneOrder,
} from '../render/scene';
import { h, num, SVG_NS, type SvgNode } from '../render/svg';
import { INK, inkStyle, TEXT_LIGATURES, TEXT_RENDERING } from '../render/text';
import type { Frozen } from '../store';
import { renderWatermark } from '../watermark';
import type { ExportFrame } from './scope';

/**
 * Behind the selected blocks: nothing (`transparent`), the colour of the page they sit on
 * (`paper`), or that page with its lines (`pattern`). Pages and the whole canvas are always drawn
 * as they are on screen.
 */
export type ExportBackground = 'transparent' | 'paper' | 'pattern';

export interface ExportSvgOptions {
  background?: ExportBackground;
  /** The editor's theme, for a canvas that has no colour of its own. Default light. */
  theme?: Tone;
  /** Device pixels per world px: the `<svg>`'s width and height. Default 1. */
  scale?: number;
  /** `@font-face` rules to embed (fonts.ts), so text keeps its font when rasterised. */
  fontCss?: string;
  t?: Translate;
  /** Starts every id the export defines. Default `dvx`. */
  idPrefix?: string;
  /** Pictures' files, as data URLs (see image/export.ts). Without them, pictures show as missing. */
  images?: ImageSources;
}

/** Where the selected blocks sit on, and with which colour, when they share one surface. */
const MIXED_PAPER = '#ffffff';

/** `frame` of `doc` as an `<svg>` node: its view box is the frame, its size the frame × scale. */
export function renderExportSvg(
  doc: Frozen<Document>,
  frame: ExportFrame,
  options: ExportSvgOptions = {},
): SvgNode {
  const theme = options.theme ?? 'light';
  const t = options.t ?? createTranslator();
  const ctx: RenderContext = {
    idPrefix: options.idPrefix ?? 'dvx',
    t,
    detail: 'full',
    scene: documentScene(doc),
    images: options.images,
  };
  const { box } = frame;
  const scale = options.scale ?? 1;
  let layers: SvgNode[];
  let under: string | null;
  if (frame.sheet) {
    layers = [sheetGroup(doc, frame.sheet, ctx, sheetElements(doc, frame.sheet.id), 'pattern')];
    under = paperColor(frame.sheet);
  } else if (frame.elements) {
    ({ layers, under } = selectionLayers(doc, frame.elements, box, ctx, theme, options.background));
  } else {
    layers = canvasLayers(doc, box, ctx, theme);
    under = deskColor(doc, theme);
  }
  const tone = (under && toneOfColor(under)) || 'light';
  return h(
    'svg',
    {
      xmlns: SVG_NS,
      viewBox: `${num(box.x)} ${num(box.y)} ${num(box.width)} ${num(box.height)}`,
      width: num(box.width * scale),
      height: num(box.height * scale),
      // As the canvas draws text (its stylesheet sets the same).
      'text-rendering': TEXT_RENDERING,
      style: `font-variant-ligatures:${TEXT_LIGATURES}`,
    },
    [
      options.fontCss ? h('style', {}, [options.fontCss]) : null,
      ...layers,
      renderWatermark(box, tone, t),
    ],
  );
}

/** The blocks on page `sheetId`, by z. */
function sheetElements(doc: Frozen<Document>, sheetId: string): Frozen<Element>[] {
  return doc.elements.filter((el) => el.parentId === sheetId).sort((a, b) => a.z - b.z);
}

/**
 * A page with `elements` on it, where it is drawn: its paper and lines (`pattern`), its colour
 * only (`paper`), or no paper (`none`). Blocks stay clipped to the page, as on screen.
 */
function sheetGroup(
  doc: Frozen<Document>,
  sheet: Frozen<Sheet>,
  ctx: RenderContext,
  elements: Frozen<Element>[],
  paper: 'pattern' | 'paper' | 'none',
): SvgNode {
  const group = renderSheet(sheet, ctx, sheetOrigins(doc).get(sheet.id), doc.title);
  const content = group.children[group.children.length - 1] as SvgNode;
  content.children.push(...elements.map((el) => renderElement(el, ctx)));
  group.children = group.children.filter((child) => {
    if (typeof child === 'string' || paper === 'pattern') return true;
    const cls = child.attrs.class;
    if (cls === 'paper-lines' || cls === 'paper-cover' || cls === 'paper-grain') return false;
    return !(cls === 'paper' && paper === 'none');
  });
  return group;
}

/** Loose blocks in the canvas's colours, as the scene draws them. */
function looseGroup(
  doc: Frozen<Document>,
  elements: Frozen<Element>[],
  ctx: RenderContext,
  theme: Tone,
) {
  const palette = loosePalette(doc.canvas, theme);
  return h(
    'g',
    {
      'data-layer': 'loose',
      'data-tone': palette.dark ? 'dark' : 'light',
      style: inkStyle(palette.dark ? INK.light : INK.dark),
    },
    elements.map((el) => renderElement(el, ctx, palette)),
  );
}

/** The canvas colour: its own, or the theme's desk. */
function deskColor(doc: Frozen<Document>, theme: Tone): string {
  return doc.canvas.color ?? DESK_THEME[canvasTone(null, theme)].desk;
}

/** The canvas background covering `box`, with its pattern when `pattern`. */
function deskLayer(
  doc: Frozen<Document>,
  box: Box,
  ctx: RenderContext,
  theme: Tone,
  pattern = true,
) {
  const canvas = pattern ? doc.canvas : { ...doc.canvas, template: 'blank' as const };
  // The desk fills its `<svg>` from 0, 0; moved to the frame, its lines stay on world multiples.
  const desk = renderDesk(canvas, { x: -box.x, y: -box.y, zoom: 1 }, ctx);
  // A canvas with a colour of its own takes its tone from it, so the file is the same whatever
  // the theme on screen.
  const tone = canvasTone(doc.canvas.color, theme);
  return h('g', { transform: `translate(${num(box.x)} ${num(box.y)})`, style: deskVars(tone) }, [
    desk,
  ]);
}

function canvasLayers(doc: Frozen<Document>, box: Box, ctx: RenderContext, theme: Tone): SvgNode[] {
  const order = sceneOrder(doc);
  return [
    deskLayer(doc, box, ctx, theme),
    h(
      'g',
      { 'data-layer': 'sheets' },
      order.sheets.map(({ sheet, elements }) => sheetGroup(doc, sheet, ctx, elements, 'pattern')),
    ),
    looseGroup(doc, order.loose, ctx, theme),
  ];
}

function selectionLayers(
  doc: Frozen<Document>,
  elements: Frozen<Element>[],
  box: Box,
  ctx: RenderContext,
  theme: Tone,
  background: ExportBackground = 'transparent',
): { layers: SvgNode[]; under: string | null } {
  const bySheet = new Map<string, Frozen<Element>[]>();
  const loose: Frozen<Element>[] = [];
  const sheets = new Map(doc.sheets.map((s) => [s.id, s]));
  for (const el of elements) {
    const list = el.parentId === null ? undefined : bySheet.get(el.parentId);
    if (list) list.push(el);
    else if (el.parentId !== null && sheets.has(el.parentId)) bySheet.set(el.parentId, [el]);
    else loose.push(el);
  }
  // What the blocks sit on: one page's paper, the canvas, or white when they are on several.
  const surfaces = bySheet.size + (loose.length > 0 ? 1 : 0);
  const [onlySheet] = bySheet.keys();
  const surface =
    surfaces > 1
      ? MIXED_PAPER
      : onlySheet
        ? paperColor(sheets.get(onlySheet) as Frozen<Sheet>)
        : deskColor(doc, theme);

  const layers: SvgNode[] = [];
  if (background === 'paper' || (background === 'pattern' && surfaces > 1)) {
    layers.push(h('rect', { ...box, fill: surface }));
  }
  if (background === 'pattern' && loose.length > 0) {
    layers.push(deskLayer(doc, box, ctx, theme));
  }
  const paper = background === 'pattern' ? 'pattern' : 'none';
  for (const sheet of doc.sheets) {
    const on = bySheet.get(sheet.id);
    if (on) layers.push(sheetGroup(doc, sheet, ctx, on, paper));
  }
  if (loose.length > 0) layers.push(looseGroup(doc, loose, ctx, theme));
  return { layers, under: background === 'transparent' ? null : surface };
}
