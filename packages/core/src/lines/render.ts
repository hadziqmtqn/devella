// Lines and arrows as SVG: the stroke (neat, or hand-drawn in ink; solid, dashed or dotted, with a
// whole arrowhead; dashed and dotted lines stay plain strokes) and the label half-way along. The
// stroke is cut under the label with a mask, so the paper or grid shows through around the words,
// which stay upright. Attached ends are worked out from their blocks as the line is drawn
// (attach.ts), so a drawing never lags behind them.

import { AS_CHOSEN, type Palette } from '../color';
import type { ShapeElement } from '../model';
import type { RenderContext } from '../render/scene';
import { h, type SvgNode } from '../render/svg';
import { AUTO_FILL, AUTO_STROKE, textNode } from '../render/text';
import { dashArray, SHAPE_STROKE } from '../shapes/paths';
import type { Frozen } from '../store';
import { placedLine } from './attach';
import { lineBox } from './box';
import { hasLineLabel, lineLabelLayout, lineLabelStyle } from './label';
import { linePaths } from './paths';

/** Narrowest cut while a label is still empty (being typed), px. */
const EMPTY_GAP = 40;

/** A line or arrow in `palette`'s colours. */
export function renderLine(
  element: Frozen<ShapeElement>,
  ctx?: RenderContext,
  palette: Palette = AS_CHOSEN,
): SvgNode {
  const el = ctx?.scene ? placedLine(element, ctx.scene) : element;
  const paths = linePaths(el);
  const auto = el.stroke === 'auto';
  const ink = auto ? undefined : palette.ink(el.stroke);
  const look = {
    fill: 'none',
    stroke: ink,
    style: auto ? AUTO_STROKE : undefined,
    'stroke-width': SHAPE_STROKE,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  };
  const dash = dashArray(el.strokeDash);
  let strokes: SvgNode[];
  if (dash) {
    strokes = [
      h('path', { 'data-line': '', d: paths.body, ...look, 'stroke-dasharray': dash }),
      ...(paths.head ? [h('path', { 'data-head': '', d: paths.head, ...look })] : []),
    ];
  } else if (paths.ink && ctx?.detail !== 'low') {
    const fill = { fill: ink, style: auto ? AUTO_FILL : undefined };
    strokes = [h('path', { 'data-line': '', 'data-ink': '', d: paths.ink, ...fill })];
  } else {
    strokes = [h('path', { 'data-line': '', d: paths.body + paths.head, ...look })];
  }

  const nodes: SvgNode[] = [];
  if (el.label) {
    // An empty label is one being typed: the cut makes room where the words will go.
    const label = lineLabelLayout(el);
    const gap = label.gap;
    const width = hasLineLabel(el) ? gap.width : Math.max(gap.width, EMPTY_GAP);
    const id = `${ctx?.idPrefix ?? 'devella'}-cut-${el.id}`;
    // The mask covers the line and its head; outside it nothing would be drawn.
    const b = lineBox(el);
    const area = { x: b.x - 20, y: b.y - 20, width: b.width + 40, height: b.height + 40 };
    nodes.push(
      h('mask', { id, maskUnits: 'userSpaceOnUse', ...area }, [
        h('rect', { ...area, fill: '#fff' }),
        h('rect', {
          'data-cut': '',
          x: gap.x - (width - gap.width) / 2,
          y: gap.y,
          width,
          height: gap.height,
          rx: 4,
          fill: '#000',
        }),
      ]),
      h('g', { mask: `url(#${id})` }, strokes),
    );
    if (hasLineLabel(el)) {
      const style = lineLabelStyle(el.label.style, palette);
      nodes.push(textNode(label.layout, style, label.box));
    }
  } else {
    nodes.push(...strokes);
  }
  return h('g', { 'data-shape': el.shape, 'data-route': el.route ?? 'straight' }, nodes);
}
