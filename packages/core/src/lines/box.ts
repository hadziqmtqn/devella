// The box a line or arrow takes as drawn: its path (curves and elbows included), heads and
// label, with room for the stroke and a hand-drawn wobble. Culling, box selection and the
// selection outline use it through `localBox`.

import type { ShapeElement } from '../model';
import type { Box, Point } from '../model/geometry';
import type { Frozen } from '../store';
import { headStrokes } from './heads';
import { hasLineLabel, lineLabelLayout } from './label';
import { lineGeometry, linePolyline } from './route';

/** Room around the path for the stroke and its wobble, px. */
const PAD = 3;

/** The box `el` (a line or arrow) is drawn in, in its parent's coordinates. */
export function lineBox(el: Frozen<ShapeElement>): Box {
  const g = lineGeometry(el);
  const points: Point[] = [...linePolyline(g), ...headStrokes(el, g).flat()];
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const p of points) {
    x1 = Math.min(x1, p.x);
    y1 = Math.min(y1, p.y);
    x2 = Math.max(x2, p.x);
    y2 = Math.max(y2, p.y);
  }
  if (hasLineLabel(el)) {
    const { gap } = lineLabelLayout(el);
    x1 = Math.min(x1, gap.x);
    y1 = Math.min(y1, gap.y);
    x2 = Math.max(x2, gap.x + gap.width);
    y2 = Math.max(y2, gap.y + gap.height);
  }
  return { x: x1 - PAD, y: y1 - PAD, width: x2 - x1 + 2 * PAD, height: y2 - y1 + 2 * PAD };
}
