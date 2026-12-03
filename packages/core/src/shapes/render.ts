// Rectangles, ellipses and diamonds as SVG: fill (solid, or a pattern over a soft base), the
// outline (neat or hand-drawn, solid, dashed or dotted) and the label. Drawn in the shape's own
// frame and moved into place with one transform, so the cached paths serve wherever it is.
// Lines, arrows (#15) and stars are not drawn here yet: they keep the placeholder.

import type { ShapeElement } from '../model';
import { localBox, rotationOf } from '../model/geometry';
import { h, num, type SvgNode } from '../render/svg';
import { AUTO_STROKE, textNode } from '../render/text';
import type { Frozen } from '../store';
import { fillStyleOf, hatchColor, meshBase } from './color';
import { type BoxShape, isBoxShape } from './geometry';
import { labelLayout } from './label';
import { dashArray, geometryOf, hatchPaths, SHAPE_STROKE, shapePaths } from './paths';

/** A shape's drawing, or null for kinds drawn elsewhere (the scene then draws a placeholder). */
export function renderShape(el: Frozen<ShapeElement>): SvgNode | null {
  return isBoxShape(el) ? renderBoxShape(el) : null;
}

function renderBoxShape(el: BoxShape): SvgNode {
  const box = localBox(el);
  const geometry = geometryOf(el);
  const paths = shapePaths(geometry);
  const nodes: (SvgNode | null)[] = [];

  if (el.fill) {
    const style = fillStyleOf(el);
    if (style === 'solid') {
      nodes.push(h('path', { 'data-fill': 'solid', d: paths.fill, fill: el.fill }));
    } else {
      const hatch = hatchPaths(geometry, style);
      const color = hatchColor(el.fill);
      nodes.push(h('path', { 'data-fill': style, d: paths.fill, fill: meshBase(el.fill) }));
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
  nodes.push(
    h('path', {
      'data-outline': '',
      d: paths.stroke,
      fill: 'none',
      stroke: auto ? undefined : el.stroke,
      style: auto ? AUTO_STROKE : undefined,
      'stroke-width': SHAPE_STROKE,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'stroke-dasharray': dashArray(el.strokeDash),
    }),
  );

  if (el.label?.text) {
    const label = labelLayout(el);
    // In the shape's frame, as the paths.
    nodes.push(
      textNode(label.layout, label.style, {
        ...label.box,
        x: label.box.x - box.x,
        y: label.box.y - box.y,
      }),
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
