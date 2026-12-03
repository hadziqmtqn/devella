// A table as SVG, as the prototype's `tableSvg`: the header row's fill, the grid, the outline and
// each cell's text, wrapped by core. Neat tables have a rounded outline and straight lines;
// hand-drawn ones (`strokeStyle: 'hand'`) wobble, seeded by `seed`. Colours go through the
// palette of what the table sits on (derived tones on a dark canvas). Runs without a DOM.

import { AS_CHOSEN, luminance, type Palette } from '../color';
import type { TableElement, TextStyle } from '../model';
import { centerOf, rotationOf } from '../model/geometry';
import type { RenderContext } from '../render/scene';
import { h, num, type SvgNode } from '../render/svg';
import { INK } from '../render/text';
import type { Frozen } from '../store';
import { fontFamily } from '../text/measure';
import {
  CELL_PAD_X,
  CELL_PAD_Y,
  type CellRef,
  cellTextWidth,
  type TableLayout,
  tableLayout,
} from './layout';
import { jitteredCorners, seededRandom, sketchLine, sketchPolygon } from './sketch';

/** Outline width, px: the shapes' stroke, a little thinner. Inner lines are thinner still. */
const STROKE = 2.2 * 0.9;
/** Corner radius of a neat table, px. */
const RADIUS = 10;

const AUTO_INK = `var(--devella-ink,${INK.dark})`;

type Table = Frozen<TableElement>;

/** The `data-part` of cell `at`'s text: what the editor hides while that cell is typed in. */
export function cellPart(at: CellRef): string {
  return `${at.row}:${at.col}`;
}

/** Whether the table draws a filled header row. */
function hasHeaderFill(el: Table): boolean {
  return el.header && el.headerFill !== '' && el.headerFill !== 'none';
}

/**
 * The colour cell text in `row` is drawn in as `palette` shows it, or null for the automatic ink
 * (`--devella-ink`). Automatic text on a filled header is dark or light by the fill as drawn, so
 * it reads on any paper and on a dark canvas.
 */
export function cellInk(el: Table, row: number, palette: Palette = AS_CHOSEN): string | null {
  if (el.style.color !== 'auto') return palette.ink(el.style.color);
  if (row !== 0 || !hasHeaderFill(el)) return null;
  const l = luminance(palette.fill(el.headerFill));
  if (l === null) return null;
  return l < 0.35 ? INK.light : INK.dark;
}

/** The table's outline, grid and header in its parent's coordinates. */
export function tablePaths(
  el: Table,
  layout: TableLayout,
): { outer: string; inner: string; head: string } {
  const hand = el.strokeStyle === 'hand';
  const random = seededRandom(el.seed || 1);
  const { x, y } = el;
  const w = layout.width;
  const ht = layout.height;
  const r = hand ? 0 : Math.min(RADIUS, w / 2, ht / 2);
  const n = num;

  let outer: string;
  if (hand) {
    const amount = Math.min(2.5, Math.max(0.8, Math.min(w, ht) * 0.01));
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

  const h0 = layout.rowH[0] ?? 0;
  const rh = Math.min(r, h0);
  const head =
    `M${n(x)} ${n(y + rh)}Q${n(x)} ${n(y)} ${n(x + rh)} ${n(y)}H${n(x + w - rh)}` +
    `Q${n(x + w)} ${n(y)} ${n(x + w)} ${n(y + rh)}V${n(y + h0)}H${n(x)}Z`;
  return { outer, inner, head };
}

// One cell's lines, inside its padding.
function cellText(el: Table, layout: TableLayout, at: CellRef, palette: Palette): SvgNode | null {
  const lines = layout.cells[at.row]?.[at.col];
  if (!lines || lines.lines.every((line) => line.text === '')) return null;
  const style: Frozen<TextStyle> = el.style;
  const width = cellTextWidth(el, at.col);
  const left = el.x + (layout.colX[at.col] as number) + CELL_PAD_X;
  const top = el.y + (layout.rowY[at.row] as number) + CELL_PAD_Y;
  const x =
    style.align === 'center' ? left + width / 2 : style.align === 'right' ? left + width : left;
  const anchor = style.align === 'center' ? 'middle' : style.align === 'right' ? 'end' : undefined;
  const ink = cellInk(el, at.row, palette);
  return h(
    'text',
    {
      'data-part': cellPart(at),
      'font-family': fontFamily(style.font),
      'font-size': style.fontSize,
      'text-anchor': anchor,
      fill: ink ?? undefined,
      // Spaces are kept as typed, as the lines were measured.
      style: ink ? 'white-space:pre' : `white-space:pre;fill:${AUTO_INK}`,
    },
    lines.lines.map((line, i) =>
      h('tspan', { x, y: top + lines.baseline + i * lines.lineHeight }, [line.text]),
    ),
  );
}

/** A table: header fill, grid, outline and cell text in `palette`, turned around its centre. */
export function renderTable(
  el: Table,
  _ctx?: RenderContext,
  palette: Palette = AS_CHOSEN,
): SvgNode {
  const layout = tableLayout(el);
  const paths = tablePaths(el, layout);
  const auto = el.stroke === 'auto';
  const stroke = auto ? undefined : palette.ink(el.stroke);
  const strokeStyle = auto ? `stroke:${AUTO_INK}` : undefined;
  const nodes: SvgNode[] = [];
  if (hasHeaderFill(el) && el.cells.length > 0) {
    const fill = palette.fill(el.headerFill);
    nodes.push(h('path', { 'data-header': '', d: paths.head, fill }));
  }
  if (paths.inner) {
    nodes.push(
      h('path', {
        'data-grid': '',
        d: paths.inner,
        fill: 'none',
        stroke,
        style: strokeStyle,
        'stroke-width': num(STROKE * 0.7),
        'stroke-linecap': 'round',
        'stroke-opacity': 0.75,
      }),
    );
  }
  nodes.push(
    h('path', {
      'data-outline': '',
      d: paths.outer,
      fill: 'none',
      stroke,
      style: strokeStyle,
      'stroke-width': num(STROKE),
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );
  el.cells.forEach((row, r) => {
    row.forEach((_, c) => {
      if (c >= el.colWidths.length) return;
      const text = cellText(el, layout, { row: r, col: c }, palette);
      if (text) nodes.push(text);
    });
  });

  const rotation = rotationOf(el);
  const center = centerOf({ x: el.x, y: el.y, width: layout.width, height: layout.height });
  const transform = rotation
    ? `rotate(${num(rotation)} ${num(center.x)} ${num(center.y)})`
    : undefined;
  return h('g', { 'data-table': '', transform }, nodes);
}
