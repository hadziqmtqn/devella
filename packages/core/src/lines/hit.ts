// Whether a point is on a line or arrow: near its path as drawn (curves and elbows included),
// on one of its heads, or on its label.

import type { ShapeElement } from '../model';
import { contains, distanceToSegment, type Point } from '../model/geometry';
import type { Frozen } from '../store';
import { headStrokes } from './heads';
import { hasLineLabel, lineLabelLayout } from './label';
import { lineGeometry, linePolyline } from './route';

/** How far past a line's stroke a press still takes it, in world units (as the prototype). */
export const LINE_REACH = 4;

/** Whether `p` (in the line's parent coordinates) is within `tolerance` of line `el`. */
export function hitsLine(el: Frozen<ShapeElement>, p: Point, tolerance: number): boolean {
  const g = lineGeometry(el);
  const reach = tolerance + LINE_REACH;
  const near = (points: readonly Point[]) => {
    for (let i = 0; i < points.length - 1; i++) {
      if (distanceToSegment(p, points[i] as Point, points[i + 1] as Point) <= reach) return true;
    }
    return false;
  };
  if (near(linePolyline(g)) || headStrokes(el, g).some(near)) return true;
  return hasLineLabel(el) && contains(lineLabelLayout(el).gap, p.x, p.y, tolerance);
}
