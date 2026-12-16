// A table as SVG, as the prototype's `tableSvg`: the header row's fill, the grid, the outline and
// each cell's text, wrapped by core. Neat tables have a rounded outline and straight lines;
// hand-drawn ones (`strokeStyle: 'hand'`) are drawn in ink, seeded by `seed` (paths.ts). Colours
// go through the palette of what the table sits on (derived tones on a dark canvas). Runs without
// a DOM.

import { AS_CHOSEN, luminance, type Palette } from '../color';
import type { TableElement, TextStyle } from '../model';
import { centerOf, rotationOf } from '../model/geometry';
import { type NaturalLines, naturalLine } from '../render/natural-line';
import type { RenderContext } from '../render/scene';
import { h, num, type SvgNode } from '../render/svg';
import { INK } from '../render/text';
import { naturalOf } from '../render/upright';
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
import { RULE_SHARE, TABLE_STROKE, tablePaths } from './paths';

/** Opacity of the rules between rows and columns. */
const RULE_OPACITY = 0.75;

const AUTO_INK = `var(--devella-ink,${INK.dark})`;

type Table = Frozen<TableElement>;

/** The `data-part` of cell `at`'s text: what the editor hides while that cell is typed in. */
export function cellPart(at: CellRef): string {
  return `${at.row}:${at.col}`;
}

/** The cell a `cellPart` names, or null for any other part. */
export function partCell(part: string | null | undefined): CellRef | null {
  const m = part ? /^(\d+):(\d+)$/.exec(part) : null;
  return m ? { row: Number(m[1]), col: Number(m[2]) } : null;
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

// One cell's lines, inside its padding.
function cellText(
  el: Table,
  layout: TableLayout,
  at: CellRef,
  palette: Palette,
  natural: NaturalLines | undefined,
): SvgNode | null {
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
      h(
        'tspan',
        {
          x,
          y: top + lines.baseline + i * lines.lineHeight,
          ...naturalLine(
            natural && { ...natural, seed: `${natural.seed}:${at.row}:${at.col}` },
            i,
            line.text,
            style.fontSize,
          ),
        },
        [line.text],
      ),
    ),
  );
}

/** A table: header fill, grid, outline and cell text in `palette`, turned around its centre. */
export function renderTable(el: Table, ctx?: RenderContext, palette: Palette = AS_CHOSEN): SvgNode {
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
  // Zoomed out (render/detail.ts), a hand-drawn table's ink gives way to its plain strokes.
  if (paths.outerInk && ctx?.detail !== 'low') {
    const fill = { fill: stroke, style: auto ? `fill:${AUTO_INK}` : undefined };
    if (paths.innerInk) {
      nodes.push(
        h('path', {
          'data-grid': '',
          'data-ink': '',
          d: paths.innerInk,
          ...fill,
          'fill-opacity': RULE_OPACITY,
        }),
      );
    }
    nodes.push(h('path', { 'data-outline': '', 'data-ink': '', d: paths.outerInk, ...fill }));
  } else {
    if (paths.inner) {
      nodes.push(
        h('path', {
          'data-grid': '',
          d: paths.inner,
          fill: 'none',
          stroke,
          style: strokeStyle,
          'stroke-width': num(TABLE_STROKE * RULE_SHARE),
          'stroke-linecap': 'round',
          'stroke-opacity': RULE_OPACITY,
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
        'stroke-width': num(TABLE_STROKE),
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
    );
  }
  const natural = naturalOf(el, ctx?.detail);
  el.cells.forEach((row, r) => {
    row.forEach((_, c) => {
      if (c >= el.colWidths.length) return;
      const text = cellText(el, layout, { row: r, col: c }, palette, natural);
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
