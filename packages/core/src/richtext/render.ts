// Rich text as SVG, from its layout (layout.ts): one `<text data-text>` with a `<tspan>` per line
// (a nested one per piece in another format), highlight bands behind the words, underlines and
// link underlines as strokes, and list markers (bullet dots, numbers, checkboxes) beside the
// lines. Plain text draws exactly as before: one `<text>`, a plain `<tspan>` per line.

import { type Palette, toneOfColor } from '../color';
import { lineSeed, naturalAttrs } from '../handwriting/natural';
import type { CheckStyle, TextStyle } from '../model';
import type { Box } from '../model/geometry';
import { h, type SvgChild, type SvgNode } from '../render/svg';
import { UPRIGHT_ROTATE } from '../render/upright';
import type { Frozen } from '../store';
import { fontFamily } from '../text/measure';
import { CHECK_INK, LINK_INK } from './highlights';
import { checkBox, lineLeft, type RichLayout, type RichLine, type RichPiece } from './layout';

/** Dark ink for highlighted words, so they read on the pale band on any surface. */
const HIGHLIGHT_INK = '#2b2840';
/** The automatic ink, from `--devella-ink` (see render/text.ts). */
const AUTO_INK = `var(--devella-ink,${HIGHLIGHT_INK})`;

export interface RichDrawOptions {
  /** The colours of what the block sits on: links take its tone of the link ink. */
  palette: Palette;
  /** Round (`bullet`, the default) or square checklist boxes. */
  checkStyle?: CheckStyle;
  /**
   * Natural handwriting: the id of the block, which seeds each letter's lean and baseline
   * (handwriting/natural.ts). Absent: uniform letters.
   */
  natural?: string;
  /**
   * Natural handwriting with upright letters (low detail): the wavy baseline, the angles kept in
   * `data-rotate` so the view can turn the letters in place (render/upright.ts).
   */
  upright?: boolean;
}

/**
 * Laid-out rich text in `box` (its left, top and width). `style.color` is the ink (`auto`: the
 * automatic ink from `--devella-ink`).
 */
export function richTextNode(
  layout: RichLayout,
  style: Frozen<TextStyle>,
  box: Box,
  options: RichDrawOptions,
): SvgNode {
  const { align } = style;
  const auto = style.color === 'auto';
  const ink = auto ? AUTO_INK : style.color;
  const link = options.palette.ink(LINK_INK);
  const anchor = align === 'center' ? 'middle' : align === 'right' ? 'end' : undefined;
  const marked = auto || toneOfColor(style.color) === 'light' ? HIGHLIGHT_INK : style.color;

  const bands: SvgNode[] = [];
  const strokes: SvgNode[] = [];
  const markers: SvgNode[] = [];
  const lines = layout.lines.map((line, index) => {
    const left = box.x + lineLeft(line, box.width, align);
    const base = box.y + line.y + line.baseline;
    for (const piece of line.pieces) decorate(piece, line, left, base, bands, strokes, ink, link);
    if (line.marker) markers.push(marker(line, box, align, ink, options.checkStyle));
    const x =
      align === 'center'
        ? box.x + line.indent + (box.width - line.indent) / 2
        : align === 'right'
          ? box.x + box.width
          : box.x + line.indent;
    const plain = line.pieces.length <= 1 && plainLook(line.pieces[0]);
    const natural =
      options.natural === undefined
        ? null
        : naturalAttrs(line.text, line.size, lineSeed(options.natural, index, line.text));
    return h(
      'tspan',
      {
        x,
        y: base,
        'font-size': line.size === style.fontSize ? undefined : line.size,
        'fill-opacity': line.done ? 0.5 : undefined,
        rotate: options.upright ? undefined : natural?.rotate,
        [UPRIGHT_ROTATE]: options.upright ? natural?.rotate : undefined,
        dy: natural?.dy,
      },
      plain ? [line.text] : line.pieces.map((piece) => pieceNode(piece, link, marked)),
    );
  });
  const text = h(
    'text',
    {
      'data-text': '',
      'font-family': fontFamily(style.font),
      'font-size': style.fontSize,
      'text-anchor': anchor,
      fill: auto ? undefined : style.color,
      // Spaces are kept as typed, as the lines were measured.
      style: auto ? `white-space:pre;fill:${AUTO_INK}` : 'white-space:pre',
    },
    lines,
  );
  if (!bands.length && !strokes.length && !markers.length) return text;
  return h('g', { 'data-rich': '' }, [...bands, text, ...strokes, ...markers]);
}

function plainLook(piece: RichPiece | undefined): boolean {
  if (!piece) return true;
  const { bold, link, highlight } = piece.marks;
  return !bold && !link && !highlight;
}

function pieceNode(piece: RichPiece, link: string, marked: string): SvgChild {
  const { bold, link: href, highlight } = piece.marks;
  if (!bold && !href && !highlight) return piece.text;
  return h(
    'tspan',
    {
      'font-weight': bold ? 700 : undefined,
      'data-link': href ?? undefined,
      fill: href ? link : highlight ? marked : undefined,
    },
    [piece.text],
  );
}

// A piece's highlight band (behind the words) and underline (over them).
function decorate(
  piece: RichPiece,
  line: RichLine,
  left: number,
  base: number,
  bands: SvgNode[],
  strokes: SvgNode[],
  ink: string,
  link: string,
): void {
  const { size } = line;
  const x = left + piece.x;
  const inked = piece.text.trim() === '' ? 0 : piece.width;
  if (piece.marks.highlight && piece.width > 0) {
    bands.push(
      h('rect', {
        'data-highlight': '',
        x: x - 2,
        y: base - size * 0.3 - size * 0.42,
        width: piece.width + 4,
        height: size * 0.84,
        rx: size * 0.16,
        fill: piece.marks.highlight,
        'fill-opacity': 0.9,
      }),
    );
  }
  if ((piece.marks.underline || piece.marks.link) && inked > 0) {
    const y = base + size * 0.12;
    const color = piece.marks.link ? link : ink;
    strokes.push(
      h('path', {
        [piece.marks.link ? 'data-link-line' : 'data-underline']: '',
        d: `M${round(x)} ${round(y)}h${round(piece.width)}`,
        fill: 'none',
        'stroke-width': round(size / 17),
        style: `stroke:${color}`,
      }),
    );
  }
}

// A list item's marker: a dot, a number or a checkbox.
function marker(
  line: RichLine,
  box: Box,
  align: 'left' | 'center' | 'right',
  ink: string,
  checkStyle: CheckStyle | undefined,
): SvgNode {
  const { size } = line;
  const textLeft = box.x + lineLeft(line, box.width, align);
  const base = box.y + line.y + line.baseline;
  const m = line.marker as NonNullable<RichLine['marker']>;
  if (m.kind === 'bullet') {
    return h('circle', {
      'data-marker': 'bullet',
      cx: textLeft - line.indent * 0.5,
      cy: base - size * 0.3,
      r: size * 0.085,
      style: `fill:${ink}`,
    });
  }
  if (m.kind === 'number') {
    return h(
      'text',
      {
        'data-marker': 'number',
        x: textLeft - size * 0.3,
        y: base,
        'font-size': size,
        'text-anchor': 'end',
        style: `fill:${ink}`,
      },
      [`${m.number ?? 1}.`],
    );
  }
  const geo = checkBox(line, box.width, align);
  const x = box.x + geo.x;
  const y = box.y + line.y + geo.y;
  const s = geo.size;
  const paint = {
    style: m.checked ? `fill:${CHECK_INK};stroke:${CHECK_INK}` : `fill:none;stroke:${ink}`,
    'stroke-width': round(s / 10),
  };
  const frame =
    checkStyle === 'box'
      ? h('rect', { x, y, width: s, height: s, rx: s * 0.22, ...paint })
      : h('circle', { cx: x + s / 2, cy: y + s / 2, r: s / 2, ...paint });
  const parts: SvgNode[] = [frame];
  if (m.checked) {
    parts.push(
      h('path', {
        d: `M${round(x + s * 0.27)} ${round(y + s * 0.52)}l${round(s * 0.16)} ${round(s * 0.17)}l${round(s * 0.31)} ${round(-s * 0.36)}`,
        fill: 'none',
        stroke: '#ffffff',
        'stroke-width': round(s / 8),
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
    );
  }
  return h('g', { 'data-marker': 'check', 'data-checked': m.checked ? '' : undefined }, parts);
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
