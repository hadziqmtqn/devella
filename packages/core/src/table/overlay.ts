// The active cell's highlight, drawn in the selection overlay: the cell's box, tinted, turned
// with the table (the prototype's `cell-focus`).

import type { Document } from '../model';
import { centerOf, localBox, rotationOf } from '../model/geometry';
import { h, num, type SvgNode } from '../render/svg';
import { elementsById, originOf } from '../selection/hit';
import type { Frozen } from '../store';
import type { TableCell } from './active-cell';
import { cellBox } from './layout';

const ACTIVE = '#007aff';
const ACTIVE_SOFT = 'rgba(0, 122, 255, 0.1)';

/** The highlight for `cell` at zoom `z`, in world coordinates; null when the cell is gone. */
export function activeCellNode(doc: Frozen<Document>, cell: TableCell, z: number): SvgNode | null {
  const el = elementsById(doc).get(cell.id);
  if (el?.type !== 'table') return null;
  const box = cellBox(el, cell);
  if (!box) return null;
  const origin = originOf(doc, el);
  const r = rotationOf(el);
  const c = centerOf(localBox(el));
  const turn = r ? ` rotate(${num(r)} ${num(c.x)} ${num(c.y)})` : '';
  return h('g', { transform: `translate(${num(origin?.x ?? 0)} ${num(origin?.y ?? 0)})${turn}` }, [
    h('rect', {
      'data-active-cell': `${cell.row}:${cell.col}`,
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      fill: ACTIVE_SOFT,
      stroke: ACTIVE,
      'stroke-width': num(2 / z),
    }),
  ]);
}
