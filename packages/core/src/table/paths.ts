// A table's outline, grid and header row as SVG path data, without a DOM, in its parent's
// coordinates (the prototype's `tablePaths`). Neat tables have a rounded outline and straight
// lines. Hand-drawn ones (`strokeStyle: 'hand'`) wobble, seeded by `seed`, and are drawn in ink
// (sketch/ink.ts): the frame side by side like a box, with overshooting corners, the rules lighter
// and thinner. Hand-drawn paths are cached until the table's geometry changes.

import type { TableElement } from '../model';
import { num } from '../render/svg';
import {
  INK_SCALE,
  INK_SHAPES,
  inkSides,
  inkStroke,
  jit,
  type P,
  PathCache,
  quadPoints,
  seededRandom,
} from '../sketch';
import type { Frozen } from '../store';
import type { TableLayout } from './layout';
import { clamp, jitteredCorners, sketchLine, sketchPolygon } from './sketch';

/** Outline width, px: the shapes' stroke, a little thinner. Inner lines are thinner still. */
export const TABLE_STROKE: number = 2.2 * 0.9;
/** The rules' width as a share of the outline's, for plain lines and ink alike. */
export const RULE_SHARE = 0.7;
/** Corner radius of a neat table, px. */
const RADIUS = 10;

export interface TablePaths {
  /** The outline, as a line to stroke. */
  outer: string;
  /** The row and column rules, as lines to stroke. */
  inner: string;
  /** The header row's area. */
  head: string;
  /** Hand-drawn: the outline in ink, closed polygons to fill. Empty for neat tables. */
  outerInk: string;
  /** Hand-drawn: the rules in ink. Empty for neat tables and tables of one cell. */
  innerInk: string;
}

// The table's paths, worked out (see `tablePaths`).
function computeTablePaths(el: Frozen<TableElement>, layout: TableLayout): TablePaths {
  const hand = el.strokeStyle === 'hand';
  const random = seededRandom(el.seed || 1);
  const { x, y } = el;
  const w = layout.width;
  const ht = layout.height;
  const r = hand ? 0 : Math.min(RADIUS, w / 2, ht / 2);
  const n = num;

  let outer: string;
  if (hand) {
    const amount = clamp(Math.min(w, ht) * 0.01, 0.8, 2.5);
    outer = sketchPolygon(jitteredCorners(x, y, w, ht, random, amount), random, amount);
  } else {
    outer =
      `M${n(x + r)} ${n(y)}H${n(x + w - r)}Q${n(x + w)} ${n(y)} ${n(x + w)} ${n(y + r)}` +
      `V${n(y + ht - r)}Q${n(x + w)} ${n(y + ht)} ${n(x + w - r)} ${n(y + ht)}` +
      `H${n(x + r)}Q${n(x)} ${n(y + ht)} ${n(x)} ${n(y + ht - r)}V${n(y + r)}` +
      `Q${n(x)} ${n(y)} ${n(x + r)} ${n(y)}Z`;
  }

  let inner = '';
  for (let i = 1; i < layout.colX.length - 1; i++) {
    const cx = x + (layout.colX[i] as number);
    inner += sketchLine(cx, y, cx, y + ht, random, hand);
  }
  for (let j = 1; j < layout.rowY.length - 1; j++) {
    const ry = y + (layout.rowY[j] as number);
    inner += sketchLine(x, ry, x + w, ry, random, hand);
  }

  let outerInk = '';
  let innerInk = '';
  if (hand) {
    // Drawn after the plain lines, from the same generator: the frame, then the rules.
    const amount = clamp(Math.min(w, ht) * 0.01, 0.8, 2.5);
    const width = TABLE_STROKE * INK_SCALE;
    const corners = jitteredCorners(x, y, w, ht, random, amount) as P[];
    outerInk = inkSides(corners, random, amount, width);
    const rule = (x1: number, y1: number, x2: number, y2: number) => {
      const length = Math.hypot(x2 - x1, y2 - y1) || 1;
      const bow = jit(random, clamp(length * 0.012, 0.6, 2.4));
      const nx = -(y2 - y1) / length;
      const ny = (x2 - x1) / length;
      const start: P = [x1 + jit(random, 1), y1 + jit(random, 1)];
      const mid: P = [(x1 + x2) / 2 + nx * bow, (y1 + y2) / 2 + ny * bow];
      const end: P = [x2 + jit(random, 1.5), y2 + jit(random, 1.5)];
      const points = quadPoints(start, mid, end, Math.max(6, Math.ceil(length / 14)));
      return inkStroke(points, width * RULE_SHARE, random, INK_SHAPES.rule);
    };
    for (let i = 1; i < layout.colX.length - 1; i++) {
      const cx = x + (layout.colX[i] as number);
      innerInk += rule(cx, y + 1, cx, y + ht - 1);
    }
    for (let j = 1; j < layout.rowY.length - 1; j++) {
      const ry = y + (layout.rowY[j] as number);
      innerInk += rule(x + 1, ry, x + w - 1, ry);
    }
  }

  const h0 = layout.rowH[0] ?? 0;
  const rh = Math.min(r, h0);
  const head =
    `M${n(x)} ${n(y + rh)}Q${n(x)} ${n(y)} ${n(x + rh)} ${n(y)}H${n(x + w - rh)}` +
    `Q${n(x + w)} ${n(y)} ${n(x + w)} ${n(y + rh)}V${n(y + h0)}H${n(x)}Z`;
  return { outer, inner, head, outerInk, innerInk };
}

const handCache = new PathCache<TablePaths>();

/**
 * The table's outline, grid and header in its parent's coordinates, and its ink when it is
 * hand-drawn. Hand-drawn paths are cached by everything they depend on: where the table is, its
 * columns and rows as laid out, and its seed.
 */
export function tablePaths(el: Frozen<TableElement>, layout: TableLayout): TablePaths {
  if (el.strokeStyle !== 'hand') return computeTablePaths(el, layout);
  const key = [el.seed, el.x, el.y, layout.colX.join(','), layout.rowY.join(',')].join('|');
  return handCache.get(key, () => computeTablePaths(el, layout));
}

/** Drops every cached table path (tests). */
export function clearTableCache(): void {
  handCache.clear();
}
