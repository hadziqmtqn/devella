// The hint for where a line end will attach, drawn in the selection overlay: the block's outline
// (an ellipse, a diamond or a box, turned with the block) or the table row, a few screen px out.

import type { Document } from '../model';
import { centerOf, localBox, rotationOf } from '../model/geometry';
import { h, num, type SvgNode } from '../render/svg';
import { elementsById, originOf } from '../selection/hit';
import type { Frozen } from '../store';
import { rowBox } from '../table/layout';
import { canBind } from './attach';

const HINT = '#007aff';
const HINT_SOFT = 'rgba(0, 122, 255, 0.06)';

/** The block (and row) a line end will attach to. */
export interface BindHint {
  id: string;
  row?: number;
}

/** The hint for `bind` at zoom `z`, in world coordinates; null when the block is gone. */
export function bindHintNode(doc: Frozen<Document>, bind: BindHint, z: number): SvgNode | null {
  const el = elementsById(doc).get(bind.id);
  if (!canBind(el)) return null;
  const origin = originOf(doc, el);
  const look = {
    'data-bind-hint': bind.id,
    fill: HINT_SOFT,
    stroke: HINT,
    'stroke-width': num(2 / z),
    'stroke-linejoin': 'round',
  };
  const row = bind.row === undefined || el.type !== 'table' ? null : rowBox(el, bind.row);
  const pad = (row ? 3 : 5) / z;
  const b = row ?? localBox(el);
  const x1 = b.x - pad;
  const y1 = b.y - pad;
  const w = b.width + 2 * pad;
  const hh = b.height + 2 * pad;
  let node: SvgNode;
  if (row) {
    node = h('rect', {
      ...look,
      'data-bind-row': bind.row,
      x: x1,
      y: y1,
      width: w,
      height: hh,
      rx: num(4 / z),
    });
  } else if (el.type === 'shape' && el.shape === 'ellipse') {
    const c = centerOf(b);
    node = h('ellipse', { ...look, cx: c.x, cy: c.y, rx: w / 2, ry: hh / 2 });
  } else if (el.type === 'shape' && el.shape === 'diamond') {
    const c = centerOf(b);
    const q = pad * 0.5; // a diamond's corners stand further out
    const points = [
      [c.x, y1 - q],
      [x1 + w + q, c.y],
      [c.x, y1 + hh + q],
      [x1 - q, c.y],
    ]
      .map(([x, y]) => `${num(x as number)},${num(y as number)}`)
      .join(' ');
    node = h('polygon', { ...look, points });
  } else {
    node = h('rect', { ...look, x: x1, y: y1, width: w, height: hh, rx: num(8 / z) });
  }
  // In the block's parent coordinates, turned with it.
  const r = rotationOf(el);
  const c = centerOf(localBox(el));
  const turn = r ? ` rotate(${num(r)} ${num(c.x)} ${num(c.y)})` : '';
  return h('g', { transform: `translate(${num(origin?.x ?? 0)} ${num(origin?.y ?? 0)})${turn}` }, [
    node,
  ]);
}
