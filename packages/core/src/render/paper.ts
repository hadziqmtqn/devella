import type { Sheet } from '../model';
import type { Frozen } from '../store';
import type { RenderContext } from './scene';
import { h, num, type SvgNode } from './svg';

/** Lined paper leaves a header band free and has a margin line, as in the prototype. */
export const LINED_TOP = 96;
export const LINED_MARGIN = 72;
const MARGIN_COLOR = '#f2b8c6';

/**
 * The lines of a Lined, Grid or Dotted page, in the sheet's own coordinates, as an SVG pattern
 * (its id starts with `ctx.idPrefix`). Null for Blank and for templates that M5 draws (Cornell,
 * Daily, Weekly, Cover).
 */
export function paperPattern(sheet: Frozen<Sheet>, ctx: RenderContext): SvgNode | null {
  const { template, spacing: sp, lineColor } = sheet.paper;
  if (!(sp > 0)) return null;
  let tile: SvgNode;
  if (template === 'grid') {
    tile = h('path', {
      d: `M0 0.5H${num(sp)}M0.5 0V${num(sp)}`,
      fill: 'none',
      stroke: lineColor,
      'stroke-width': 1,
    });
  } else if (template === 'dot') {
    tile = h('circle', { cx: sp / 2, cy: sp / 2, r: 1.4, fill: lineColor });
  } else if (template === 'lined') {
    tile = h('path', { d: `M0 ${num(sp - 0.5)}H${num(sp)}`, stroke: lineColor, 'stroke-width': 1 });
  } else {
    return null;
  }

  const id = `${ctx.idPrefix}-paper-${sheet.id}`;
  const lined = template === 'lined';
  const top = lined ? Math.min(LINED_TOP, sheet.height) : 0;
  return h('g', { class: 'paper-lines', 'data-template': template, 'pointer-events': 'none' }, [
    h('pattern', { id, width: sp, height: sp, patternUnits: 'userSpaceOnUse' }, [tile]),
    h('rect', {
      y: top || undefined,
      width: sheet.width,
      height: sheet.height - top,
      fill: `url(#${id})`,
    }),
    lined &&
      h('path', {
        d: `M${LINED_MARGIN} 0V${num(sheet.height)}`,
        stroke: MARGIN_COLOR,
        'stroke-width': 1.2,
      }),
  ]);
}
