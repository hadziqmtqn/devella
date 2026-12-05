// The group frame in the overlay: one dashed box around a multi-selection, with square corner
// handles that scale and a round knob that turns, as the prototype. Sizes are divided by the zoom
// so the frame keeps its screen size.

import type { Document } from '../model';
import type { Box } from '../model/geometry';
import { h, num, type SvgNode } from '../render/svg';
import type { Frozen } from '../store';
import { GROUP_PAD, groupBox, groupHandlePoints } from './group-transform';

const SELECT = '#007aff';

/** The frame and handles around the selected `ids`, or nothing when they get no frame. */
export function groupFrameNodes(
  doc: Frozen<Document>,
  ids: readonly string[],
  z: number,
): SvgNode[] {
  const handles = groupHandlePoints(doc, ids, z);
  if (handles.length === 0) return [];
  const b = groupBox(doc, ids) as Box;
  const p = GROUP_PAD / z;
  const out: SvgNode[] = [
    h('rect', {
      'data-group-frame': '',
      x: b.x - p,
      y: b.y - p,
      width: b.width + 2 * p,
      height: b.height + 2 * p,
      fill: 'none',
      stroke: SELECT,
      'stroke-width': num(1.2 / z),
      'stroke-dasharray': `${num(5 / z)} ${num(4 / z)}`,
    }),
  ];
  const common = { fill: '#ffffff', stroke: SELECT, 'stroke-width': num(1.4 / z) };
  for (const { handle, at } of handles) {
    if (handle === 'rotate') {
      const k = 2.6 / z;
      out.push(
        h('circle', { ...common, 'data-group-handle': handle, cx: at.x, cy: at.y, r: num(6 / z) }),
        h('path', {
          fill: 'none',
          stroke: SELECT,
          'stroke-width': num(1.1 / z),
          'stroke-linecap': 'round',
          d: `M${num(at.x + k)} ${num(at.y)}A${num(k)} ${num(k)} 0 1 1 ${num(at.x)} ${num(at.y - k)}`,
        }),
      );
    } else {
      out.push(
        h('rect', {
          ...common,
          'data-group-handle': handle,
          x: at.x - 4 / z,
          y: at.y - 4 / z,
          width: 8 / z,
          height: 8 / z,
          rx: num(2 / z),
        }),
      );
    }
  }
  return out;
}
