// The loop a lasso draws, in the overlay: a dashed path closed back to where it started, with a
// faint fill, as the prototype. Sizes are divided by the zoom so it keeps its screen size.

import type { Point } from '../model/geometry';
import { h, num, type SvgNode } from '../render/svg';

const SELECT = '#007aff';

/** The lasso's loop through `points` (world coordinates), or null while it is a single point. */
export function lassoNode(points: readonly Point[], z: number): SvgNode | null {
  if (points.length < 2) return null;
  const d = `M${points.map((p) => `${num(p.x)} ${num(p.y)}`).join('L')}Z`;
  return h('path', {
    'data-lasso': '',
    d,
    fill: SELECT,
    'fill-opacity': 0.06,
    stroke: SELECT,
    'stroke-width': num(1.5 / z),
    'stroke-dasharray': `${num(5 / z)} ${num(4 / z)}`,
    'stroke-linejoin': 'round',
  });
}
