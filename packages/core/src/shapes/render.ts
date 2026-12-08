// Rectangles, ellipses and diamonds as SVG: fill (solid, with loose shading when hand-drawn, or a
// pattern over a soft base), the outline (neat, or hand-drawn in ink; dashed and dotted outlines
// stay plain strokes) and the label. Drawn in the shape's own frame and moved into place with one
// transform, so the cached paths serve wherever it is. Every colour goes through the palette of
// what the shape sits on (derived tones on a dark canvas).
// Lines and arrows are drawn by lines/render.ts; stars are not drawn yet (the placeholder).

import { AS_CHOSEN, type Palette } from '../color';
import { renderLine } from '../lines/render';
import type { ShapeElement } from '../model';
import { isLine, localBox, rotationOf } from '../model/geometry';
import type { Detail } from '../render/detail';
import type { RenderContext } from '../render/scene';
import { h, num, type SvgNode } from '../render/svg';
import { AUTO_FILL, AUTO_STROKE, textNode } from '../render/text';
import { naturalOf } from '../render/upright';
import type { Frozen } from '../store';
import { fillStyleOf } from './color';
import { type BoxShape, isBoxShape } from './geometry';
import { labelLayout, labelStyle } from './label';
import { dashArray, geometryOf, hatchPaths, SHAPE_STROKE, shadePaths, shapePaths } from './paths';
import { SHADE_OPACITY, SHADE_WIDTH } from './shade';

/**
 * A shape's drawing in `palette`'s colours, or null for kinds drawn elsewhere (the scene then
 * draws a placeholder).
 */
export function renderShape(
  el: Frozen<ShapeElement>,
  ctx?: RenderContext,
  palette: Palette = AS_CHOSEN,
): SvgNode | null {
  if (isBoxShape(el)) return renderBoxShape(el, palette, ctx?.detail);
  return isLine(el) ? renderLine(el, ctx, palette) : null;
}

// `low`: zoomed out (render/detail.ts): a hand-drawn outline as its plain stroke, no shading.
function renderBoxShape(el: BoxShape, palette: Palette, detail: Detail | undefined): SvgNode {
  const low = detail === 'low';
  const box = localBox(el);
  const geometry = geometryOf(el);
  const paths = shapePaths(geometry);
  const nodes: (SvgNode | null)[] = [];

  if (el.fill) {
    const style = fillStyleOf(el);
    if (style === 'solid') {
      nodes.push(h('path', { 'data-fill': 'solid', d: paths.fill, fill: palette.fill(el.fill) }));
      const shade = low ? '' : shadePaths(geometry);
      if (shade) {
        // In the pattern lines' tone: a deeper shade of the fill, or its dark tone on a dark canvas.
        nodes.push(
          h('path', {
            'data-shade': '',
            d: shade,
            fill: 'none',
            stroke: palette.patternLine(el.fill),
            'stroke-width': SHADE_WIDTH,
            'stroke-linecap': 'round',
            'stroke-opacity': SHADE_OPACITY,
          }),
        );
      }
    } else {
      const hatch = hatchPaths(geometry, style);
      const color = palette.patternLine(el.fill);
      const base = palette.patternBase(el.fill);
      nodes.push(h('path', { 'data-fill': style, d: paths.fill, fill: base }));
      if (hatch.d) {
        nodes.push(
          hatch.dots
            ? h('path', { 'data-hatch': '', d: hatch.d, fill: color })
            : h('path', {
                'data-hatch': '',
                d: hatch.d,
                fill: 'none',
                stroke: color,
                'stroke-width': hatch.width,
                'stroke-linecap': 'round',
              }),
        );
      }
    }
  }

  const auto = el.stroke === 'auto';
  const dash = dashArray(el.strokeDash);
  const ink = auto ? undefined : palette.ink(el.stroke);
  nodes.push(
    paths.ink && !dash && !low
      ? h('path', {
          'data-outline': '',
          'data-ink': '',
          d: paths.ink,
          fill: ink,
          style: auto ? AUTO_FILL : undefined,
        })
      : h('path', {
          'data-outline': '',
          d: paths.stroke,
          fill: 'none',
          stroke: ink,
          style: auto ? AUTO_STROKE : undefined,
          'stroke-width': SHAPE_STROKE,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          'stroke-dasharray': dash,
        }),
  );

  if (el.label?.text) {
    const label = labelLayout(el);
    // In the shape's frame, as the paths.
    nodes.push(
      textNode(
        label.layout,
        labelStyle(el, el.label.style, palette),
        { ...label.box, x: label.box.x - box.x, y: label.box.y - box.y },
        naturalOf(el, detail),
      ),
    );
  }

  const rotation = rotationOf(el);
  const turn = rotation
    ? ` rotate(${num(rotation)} ${num(box.width / 2)} ${num(box.height / 2)})`
    : '';
  return h(
    'g',
    { 'data-shape': el.shape, transform: `translate(${num(box.x)} ${num(box.y)})${turn}` },
    nodes,
  );
}
