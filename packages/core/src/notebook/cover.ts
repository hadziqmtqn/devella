// The cover, drawn: cloth in the cover's colour with a light weave or print, an elastic band near
// the right edge, and a label plate in the middle with the document's title in Caveat (bundled).
// The same nodes on screen and in exports.

import { tone } from '../color/parse';
import type { Sheet } from '../model';
import { COVER } from '../pages/paper';
import type { RenderContext } from '../render/scene';
import { h, num, type SvgNode } from '../render/svg';
import type { Frozen } from '../store';
import { textMeasurer } from '../text/layout';
import { fontFamily } from '../text/measure';
import { paperTranslator } from './render';

/** The label plate's paper. */
const PLATE = '#fbf7ee';
const TITLE_FONT = 'Caveat';
const MAX_TITLE = 64;

/** Where the elastic band runs: its left edge from the cover's right edge, and its width. */
export const BAND = { fromRight: 70, width: 16 } as const;

/** The label plate's box and the title's size on a `width` × `height` cover. */
export function coverPlate(
  width: number,
  height: number,
  title: string,
): { x: number; y: number; width: number; height: number; fontSize: number } {
  const pw = width * 0.58;
  const ph = Math.max(110, height * 0.15);
  // Caveat at 100 px, measured as the canvas measures text (an estimate without a DOM).
  const at100 = textMeasurer().width(title, { family: TITLE_FONT, size: 100, weight: 'bold' });
  const fontSize = Math.min(MAX_TITLE, ph * 0.5, (pw * 0.84) / Math.max(0.01, at100 / 100));
  return { x: (width - pw) / 2, y: height * 0.3, width: pw, height: ph, fontSize };
}

function weave(sheet: Frozen<Sheet>, pattern: string, ctx: RenderContext): SvgNode | null {
  const { width: w, height: hh } = sheet;
  if (pattern === 'linen') {
    // A weave of 1 px lines on the half pixel, so at 100% each covers whole pixels.
    let d = '';
    for (let x = 2; x < w; x += 4) d += `M${x + 0.5} 0V${num(hh)}`;
    for (let y = 2; y < hh; y += 4) d += `M0 ${y + 0.5}H${num(w)}`;
    return h('path', { d, stroke: '#ffffff', 'stroke-opacity': 0.05, 'stroke-width': 1 });
  }
  if (pattern === 'stripes') {
    let d = '';
    for (let x = 0; x < w; x += 28) d += `M${x} 0h14V${num(hh)}h-14Z`;
    return h('path', { d, fill: '#ffffff', 'fill-opacity': 0.06 });
  }
  if (pattern === 'dots') {
    // Rows 22 px apart, every other one moved half a step: a pattern, as dotted paper's (thousands
    // of dots as geometry cost more per frame than the pattern does).
    const id = `${ctx.idPrefix}-cover-${sheet.id}`;
    const dot = (cx: number, cy: number) => h('circle', { cx, cy, r: 2.4 });
    return h('g', {}, [
      h('pattern', { id, width: 22, height: 44, patternUnits: 'userSpaceOnUse' }, [
        h('g', { fill: '#ffffff', 'fill-opacity': 0.13 }, [dot(14, 14), dot(3, 36)]),
      ]),
      h('rect', { width: w, height: hh, fill: `url(#${id})` }),
    ]);
  }
  return null;
}

/**
 * The cover's cloth, band and label over its colour (renderSheet fills the page with it), in
 * the sheet's own coordinates. `title` is the document's; null for a page that is no cover.
 */
export function renderCover(
  sheet: Frozen<Sheet>,
  title: string,
  ctx: RenderContext,
): SvgNode | null {
  if (sheet.paper.template !== 'cover') return null;
  const color = sheet.cover?.color ?? COVER.color;
  const pattern = sheet.cover?.pattern ?? COVER.pattern;
  const shown = title.trim() || paperTranslator(ctx)('document.untitled');
  const plate = coverPlate(sheet.width, sheet.height, shown);
  const band = sheet.width - BAND.fromRight;
  const ink = tone(color, (l) => Math.min(l, 0.28), 0.25, 0.8);
  return h('g', { class: 'paper-cover', 'pointer-events': 'none' }, [
    weave(sheet, pattern, ctx),
    h('rect', {
      x: num(band),
      width: BAND.width,
      height: sheet.height,
      fill: '#000000',
      'fill-opacity': 0.2,
    }),
    h('rect', {
      x: num(band + 2),
      width: 1.5,
      height: sheet.height,
      fill: '#ffffff',
      'fill-opacity': 0.12,
    }),
    h('rect', {
      x: num(plate.x),
      y: num(plate.y),
      width: num(plate.width),
      height: num(plate.height),
      rx: 10,
      fill: PLATE,
    }),
    h('rect', {
      x: num(plate.x + 8),
      y: num(plate.y + 8),
      width: num(plate.width - 16),
      height: num(plate.height - 16),
      rx: 6,
      fill: 'none',
      stroke: color,
      'stroke-opacity': 0.45,
      'stroke-width': 1.2,
    }),
    h(
      'text',
      {
        'data-cover-title': '',
        x: num(plate.x + plate.width / 2),
        y: num(plate.y + plate.height / 2 + plate.fontSize * 0.32),
        'text-anchor': 'middle',
        'font-family': fontFamily(TITLE_FONT),
        'font-weight': 700,
        'font-size': num(plate.fontSize),
        fill: ink,
      },
      [shown],
    ),
  ]);
}
