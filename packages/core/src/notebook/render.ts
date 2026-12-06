// A notebook layout drawn on its page: the writing lines in the paper's line colour, frames and
// dividers a little stronger, and the small headings. The same nodes on screen and in exports.

import { toneOfColor } from '../color';
import { createTranslator, type Translate } from '../i18n';
import type { Sheet } from '../model';
import type { RenderContext } from '../render/scene';
import { h, num, type SvgNode } from '../render/svg';
import type { Frozen } from '../store';
import { UI_FONT } from '../text/measure';
import { notebookLayout, type PaperLabel } from './layout';

/** Frame and heading colours on light paper (the prototype's) and on dark paper. */
const INK = {
  light: { strong: '#c3cad8', label: '#98a1b3' },
  dark: { strong: '#5d6578', label: '#8a92a6' },
} as const;

let english: Translate | null = null;

/** The translator words on the paper are printed with: the editor's, or English. */
export function paperTranslator(ctx: RenderContext): Translate {
  english ??= createTranslator();
  return ctx.t ?? english;
}

function label(l: PaperLabel, t: Translate, fill: string): SvgNode {
  const look =
    l.kind === 'hour'
      ? { 'font-size': 11 }
      : { 'font-size': 9.5, 'font-weight': 600, 'letter-spacing': 1.3 };
  return h('text', { x: num(l.x), y: num(l.y), 'font-family': UI_FONT, fill, ...look }, [
    t(l.key, l.params),
  ]);
}

/** A Cornell, Daily or Weekly page's layout, in the sheet's own coordinates; null for others. */
export function renderNotebook(sheet: Frozen<Sheet>, ctx: RenderContext): SvgNode | null {
  const layout = notebookLayout(sheet);
  if (!layout) return null;
  const t = paperTranslator(ctx);
  const ink = INK[toneOfColor(sheet.paper.color) === 'dark' ? 'dark' : 'light'];
  return h(
    'g',
    { class: 'paper-lines', 'data-template': sheet.paper.template, 'pointer-events': 'none' },
    [
      h('path', {
        d: layout.light,
        fill: 'none',
        stroke: sheet.paper.lineColor,
        'stroke-width': 1,
      }),
      h('path', { d: layout.strong, fill: 'none', stroke: ink.strong, 'stroke-width': 1.2 }),
      ...layout.labels.map((l) => label(l, t, ink.label)),
    ],
  );
}
