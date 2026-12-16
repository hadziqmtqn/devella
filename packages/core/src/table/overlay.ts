// What a selected table adds to the selection overlay, turned with the table: the active cell's
// highlight (the prototype's `cell-focus`), the grips of the row and column under the pointer,
// and, while a grip is dragged, the row or column being moved and the gap it will land in.

import type { Document } from '../model';
import { centerOf, localBox, type Origin, rotationOf } from '../model/geometry';
import type { TableElement } from '../model/types';
import { h, num, type SvgNode } from '../render/svg';
import { elementsById, originOf } from '../selection/hit';
import type { Frozen } from '../store';
import type { TableCell } from './active-cell';
import type { TableDrop } from './grip-drag';
import { GRIP_LONG, GRIP_SHORT, type Grip, type GripsShown, gripCenter, gripTable } from './grips';
import { cellBox, tableLayout } from './layout';

const ACTIVE = '#007aff';
const ACTIVE_SOFT = 'rgba(0, 122, 255, 0.1)';

/** The highlight for `cell` at zoom `z`, in world coordinates; null when the cell is gone. */
export function activeCellNode(doc: Frozen<Document>, cell: TableCell, z: number): SvgNode | null {
  const el = elementsById(doc).get(cell.id);
  if (el?.type !== 'table') return null;
  const box = cellBox(el, cell);
  if (!box) return null;
  return inFrame(el, originOf(doc, el), [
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

/**
 * The grips in `shown`, when its table is the one selected (`ids`) and not locked, at zoom `z`.
 * The header row has none.
 */
export function gripNodes(
  doc: Frozen<Document>,
  ids: readonly string[],
  shown: GripsShown,
  z: number,
): SvgNode | null {
  const el = gripTable(doc, ids);
  if (el?.id !== shown.id) return null;
  const grips: Grip[] = [];
  if (shown.row !== null) grips.push({ axis: 'row', index: shown.row });
  if (shown.col !== null) grips.push({ axis: 'column', index: shown.col });
  const nodes: SvgNode[] = [];
  for (const grip of grips) {
    const c = gripCenter(el, grip, z);
    if (c) nodes.push(gripNode(grip, c.x, c.y, z));
  }
  return nodes.length ? inFrame(el, originOf(doc, el), nodes) : null;
}

/** A grip drag under way: the row or column tinted and a line across the gap it lands in. */
export function dropNode(doc: Frozen<Document>, drop: TableDrop, z: number): SvgNode | null {
  const el = elementsById(doc).get(drop.id);
  if (el?.type !== 'table') return null;
  const layout = tableLayout(el);
  const row = drop.axis === 'row';
  const edges = row ? layout.rowY : layout.colX;
  const from = edges[drop.from];
  const to = edges[drop.from + 1];
  const gap = edges[drop.gap];
  if (from === undefined || to === undefined || gap === undefined) return null;
  const moved = row
    ? { x: el.x, y: el.y + from, width: layout.width, height: to - from }
    : { x: el.x + from, y: el.y, width: to - from, height: layout.height };
  const line = row
    ? { x1: el.x, y1: el.y + gap, x2: el.x + layout.width, y2: el.y + gap }
    : { x1: el.x + gap, y1: el.y, x2: el.x + gap, y2: el.y + layout.height };
  return inFrame(el, originOf(doc, el), [
    h('rect', { 'data-table-moving': `${drop.axis}:${drop.from}`, ...moved, fill: ACTIVE_SOFT }),
    h('line', {
      'data-table-drop': `${drop.axis}:${drop.gap}`,
      ...line,
      stroke: ACTIVE,
      'stroke-width': num(3 / z),
      'stroke-linecap': 'round',
    }),
  ]);
}

// A grip: a white pill with two columns of dots, long along its row (upright) or its column.
function gripNode(grip: Grip, cx: number, cy: number, z: number): SvgNode {
  const upright = grip.axis === 'row';
  const w = (upright ? GRIP_SHORT : GRIP_LONG) / z;
  const h2 = (upright ? GRIP_LONG : GRIP_SHORT) / z;
  const dots: SvgNode[] = [];
  const step = 3.5 / z;
  for (const a of [-1, 0, 1]) {
    for (const b of [-0.5, 0.5]) {
      const [dx, dy] = upright ? [b * step, a * step] : [a * step, b * step];
      dots.push(h('circle', { cx: cx + dx, cy: cy + dy, r: num(1 / z), fill: ACTIVE }));
    }
  }
  return h('g', { 'data-table-grip': `${grip.axis}:${grip.index}` }, [
    h('rect', {
      x: cx - w / 2,
      y: cy - h2 / 2,
      width: w,
      height: h2,
      rx: num(3 / z),
      fill: '#ffffff',
      stroke: ACTIVE,
      'stroke-width': num(1.2 / z),
    }),
    ...dots,
  ]);
}

// `nodes`, drawn in table `el`'s frame: its sheet's origin, turned with it.
function inFrame(el: Frozen<TableElement>, origin: Origin, nodes: SvgNode[]): SvgNode {
  const r = rotationOf(el);
  const c = centerOf(localBox(el));
  const turn = r ? ` rotate(${num(r)} ${num(c.x)} ${num(c.y)})` : '';
  return h(
    'g',
    { transform: `translate(${num(origin?.x ?? 0)} ${num(origin?.y ?? 0)})${turn}` },
    nodes,
  );
}
