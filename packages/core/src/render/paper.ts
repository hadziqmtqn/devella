import type { Sheet } from '../model';
import { isNotebook } from '../notebook/layout';
import { renderNotebook } from '../notebook/render';
import { LINED_MARGIN, linedRules } from '../ruled/rules';
import type { Frozen } from '../store';
import type { RenderContext } from './scene';
import { h, num, type SvgNode } from './svg';

export { LINED_MARGIN, LINED_TOP } from '../ruled/rules';

const MARGIN_COLOR = '#f2b8c6';
const DOT_RADIUS = 1.4;

/**
 * The lines of a Lined, Grid or Dotted page, or a notebook layout's (notebook/render.ts), in the
 * sheet's own coordinates. Null for Blank and Cover.
 *
 * Lines are plain paths, not an SVG <pattern>: under the world transform, which changes on every
 * pan frame, WebKit without a GPU (the Linux CI runners) spent ~10 ms a frame filling a page with
 * a pattern, and nothing drawing the same lines as paths. Dots stay a pattern (its id starts
 * with `ctx.idPrefix`): as geometry, the thousands of dots on screen cost Chromium and Firefox
 * 50–80 ms a frame on a large page, far more than the pattern costs software WebKit.
 */
export function paperLines(sheet: Frozen<Sheet>, ctx: RenderContext): SvgNode | null {
  const { template, spacing: sp, lineColor } = sheet.paper;
  if (isNotebook(template)) return renderNotebook(sheet, ctx);
  if (!(sp > 0)) return null;
  const { width, height } = sheet;
  let lines: SvgNode;
  if (template === 'grid') {
    let d = '';
    for (let y = 0; y < height; y += sp) d += `M0 ${num(y + 0.5)}H${num(width)}`;
    for (let x = 0; x < width; x += sp) d += `M${num(x + 0.5)} 0V${num(height)}`;
    lines = h('path', { d, fill: 'none', stroke: lineColor, 'stroke-width': 1 });
  } else if (template === 'dot') {
    const id = `${ctx.idPrefix}-paper-${sheet.id}`;
    return h('g', { class: 'paper-lines', 'data-template': template, 'pointer-events': 'none' }, [
      h('pattern', { id, width: sp, height: sp, patternUnits: 'userSpaceOnUse' }, [
        h('circle', { cx: sp / 2, cy: sp / 2, r: DOT_RADIUS, fill: lineColor }),
      ]),
      h('rect', { width, height, fill: `url(#${id})` }),
    ]);
  } else if (template === 'lined') {
    // The rules text snaps to (ruled/rules.ts).
    const rules = linedRules(sp, width, height);
    let d = '';
    for (let y = rules?.first ?? Infinity; rules && y <= rules.last; y += sp) {
      d += `M0 ${num(y)}H${num(width)}`;
    }
    lines = h('path', { d, fill: 'none', stroke: lineColor, 'stroke-width': 1 });
  } else {
    return null;
  }

  return h('g', { class: 'paper-lines', 'data-template': template, 'pointer-events': 'none' }, [
    lines,
    template === 'lined' &&
      h('path', {
        d: `M${LINED_MARGIN} 0V${num(height)}`,
        stroke: MARGIN_COLOR,
        'stroke-width': 1.2,
      }),
  ]);
}
