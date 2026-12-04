// A to-do item's checkbox: round (a circle, filled green with a white tick when checked) or a
// square drawn by hand (a green tick over it when checked). The hand-drawn square is seeded from
// the list's id, so it is drawn the same way after a reload or in an export.

import { h, num, type SvgNode } from '../render/svg';
import { seededRandom } from '../sketch';
import { jitteredCorners, sketchPolygon } from '../table/sketch';
import { CHECK_COLOR, type TodoItemLayout } from './layout';

/** How one list's checkboxes are drawn. */
export interface CheckDrawing {
  round: boolean;
  ink: string;
  /** Line width, px. */
  stroke: number;
  /** Seeds the hand-drawn squares: `checkSeed(el.id)`. */
  seed: number;
}

const pt = (x: number, y: number) => `${num(x)} ${num(y)}`;
const LINE = { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };

/** Item `index`'s checkbox, on a card whose top-left corner is `x`, `y`. */
export function renderCheck(
  item: TodoItemLayout,
  x: number,
  y: number,
  index: number,
  style: CheckDrawing,
): SvgNode {
  const marks = style.round
    ? roundCheck(item, x, y, style)
    : squareCheck(item, x, y, style, style.seed + index * 104729);
  return h('g', { 'data-todo-check': index, 'data-done': item.done ? '' : undefined }, marks);
}

function roundCheck(item: TodoItemLayout, x: number, y: number, style: CheckDrawing) {
  const s = item.check.size;
  const cx = x + item.check.x + s / 2;
  const cy = y + item.check.y + s / 2;
  const r = s * 0.56;
  if (!item.done) {
    return [
      h('circle', {
        cx,
        cy,
        r,
        fill: 'none',
        stroke: style.ink,
        'stroke-opacity': 0.55,
        'stroke-width': style.stroke,
      }),
    ];
  }
  const tick = `M${pt(cx - r * 0.42, cy + r * 0.02)}L${pt(cx - r * 0.1, cy + r * 0.34)}L${pt(cx + r * 0.44, cy - r * 0.3)}`;
  return [
    h('circle', { cx, cy, r, fill: CHECK_COLOR }),
    h('path', { ...LINE, d: tick, stroke: '#ffffff', 'stroke-width': style.stroke * 1.15 }),
  ];
}

function squareCheck(
  item: TodoItemLayout,
  x: number,
  y: number,
  style: CheckDrawing,
  seed: number,
) {
  const s = item.check.size;
  const bx = x + item.check.x;
  const by = y + item.check.y;
  const random = seededRandom(seed);
  const amount = Math.max(0.4, s * 0.05);
  const corners = jitteredCorners(bx, by, s, s, random, amount);
  const marks = [
    h('path', {
      ...LINE,
      d: sketchPolygon(corners, random, amount),
      stroke: style.ink,
      'stroke-width': style.stroke,
    }),
  ];
  if (item.done) {
    const tick =
      `M${pt(bx + s * 0.16, by + s * 0.5)}Q${pt(bx + s * 0.3, by + s * 0.6)} ${pt(bx + s * 0.42, by + s * 0.84)}` +
      `Q${pt(bx + s * 0.62, by + s * 0.3)} ${pt(bx + s * 1.08, by - s * 0.14)}`;
    marks.push(
      h('path', { ...LINE, d: tick, stroke: CHECK_COLOR, 'stroke-width': style.stroke * 1.4 }),
    );
  }
  return marks;
}

/** A seed from a list's id (FNV-1a), for its hand-drawn squares. */
export function checkSeed(id: string): number {
  let v = 2166136261;
  for (let i = 0; i < id.length; i++) {
    v ^= id.charCodeAt(i);
    v = Math.imul(v, 16777619);
  }
  return v >>> 0;
}
