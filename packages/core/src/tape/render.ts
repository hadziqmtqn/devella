// Washi tape as SVG, without a DOM, so the editor and every export draw it alike (prototype,
// 9 Dec): a soft two-layer shadow on the paper, the strip in its colour at 78% (a recall cover is
// opaque), its pattern in white, then what makes it read as real tape: slanted sheens, a light top
// edge, a dark bottom edge and faint grain lines along it. The ends are torn, from the strip's
// seed. The strip is drawn in its own frame (x along it, y across it) and turned into place.
//
// A peeked recall cover (peek.ts) is the same drawing with the stylesheet showing only a faint
// body and rim: the parts it hides carry `data-tape-deco`, the body `data-tape-body`.

import type { Palette } from '../color';
import type { TapeElement } from '../model/types';
import type { RenderContext } from '../render/scene';
import { h, num, type SvgNode } from '../render/svg';
import { seededRandom } from '../sketch/random';
import type { Frozen } from '../store';

/** How see-through tape is: writing under it stays readable. A recall cover is opaque. */
export const TAPE_OPACITY = 0.78;

/** The strip in its own frame: where it starts, its length, angle (degrees) and width. */
export interface TapeGeometry {
  x0: number;
  y0: number;
  length: number;
  angle: number;
  width: number;
}

export function tapeGeometry(el: Frozen<TapeElement>): TapeGeometry {
  const [a, b] = el.points;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  return {
    x0: el.x + a[0],
    y0: el.y + a[1],
    length: Math.max(1, Math.hypot(dx, dy)),
    angle: (Math.atan2(dy, dx) * 180) / Math.PI,
    width: el.size,
  };
}

const pt = (x: number, y: number) => `${num(x)} ${num(y)}`;

/** The strip's outline with torn, zigzag ends. */
export function tapeOutline(g: TapeGeometry, seed: number): string {
  const rand = seededRandom(seed);
  const h2 = g.width / 2;
  const n = Math.max(4, Math.round(g.width / 4));
  const a = Math.min(2.6, g.width * 0.1);
  const p: string[] = [pt(rand() * a, -h2), pt(g.length - rand() * a, -h2)];
  for (let k = 1; k < n; k++) {
    p.push(pt(g.length - (k % 2 ? a : 0) - rand() * a * 0.4, -h2 + (g.width * k) / n));
  }
  p.push(pt(g.length - rand() * a, h2), pt(rand() * a, h2));
  for (let k = n - 1; k > 0; k--) {
    p.push(pt((k % 2 ? a : 0) + rand() * a * 0.4, -h2 + (g.width * k) / n));
  }
  return `M${p.join('L')}Z`;
}

const circle = (cx: number, cy: number, r: number) =>
  `M${pt(cx - r, cy)}a${pt(r, r)} 0 1 0 ${pt(2 * r, 0)}a${pt(r, r)} 0 1 0 ${pt(-2 * r, 0)}Z`;

/** The pattern's shapes, in the strip's frame: filled (stripes, dots) or stroked (grid). */
export function tapePattern(
  g: TapeGeometry,
  pattern: TapeElement['pattern'],
): { d: string; fill: boolean } {
  const h2 = g.width / 2;
  const d: string[] = [];
  if (pattern === 'stripes') {
    const step = Math.max(8, g.width * 0.42);
    const w = step * 0.45;
    for (let x = -g.width; x < g.length + g.width; x += step) {
      d.push(`M${pt(x, -h2)}h${num(w)}l${pt(-g.width * 0.6, g.width)}h${num(-w)}z`);
    }
    return { d: d.join(''), fill: true };
  }
  if (pattern === 'dots') {
    const step = Math.max(6, g.width * 0.3);
    const r = Math.max(1.1, g.width * 0.065);
    let row = 0;
    for (let y = -h2 + step / 2; y < h2; y += step, row++) {
      for (let x = step / 2 + (row % 2 ? step / 2 : 0); x < g.length; x += step) {
        d.push(circle(x, y, r));
      }
    }
    return { d: d.join(''), fill: true };
  }
  if (pattern === 'grid') {
    const step = Math.max(5, g.width / 4);
    for (let y = -h2 + step; y < h2 - 0.5; y += step) d.push(`M0 ${num(y)}H${num(g.length)}`);
    for (let x = step; x < g.length; x += step) d.push(`M${num(x)} ${num(-h2)}V${num(h2)}`);
    return { d: d.join(''), fill: false };
  }
  return { d: '', fill: true };
}

// Slanted sheens, the light top edge, the dark bottom edge and three faint grain lines.
function shine(g: TapeGeometry): SvgNode[] {
  const h2 = g.width / 2;
  const band = (x: number, w: number, opacity: number) =>
    h('path', {
      d: `M${pt(x, -h2)}h${num(w)}l${pt(-g.width * 0.45, g.width)}h${num(-w)}z`,
      fill: '#ffffff',
      'fill-opacity': opacity,
    });
  const line = (y: number, stroke: string, opacity: number, width: number) =>
    h('path', {
      d: `M0 ${num(y)}H${num(g.length)}`,
      fill: 'none',
      stroke,
      'stroke-opacity': opacity,
      'stroke-width': width,
    });
  const nodes = [
    band(g.length * 0.24, Math.max(4, g.width * 0.45), 0.22),
    band(g.length * 0.24 + g.width * 0.7, Math.max(1.5, g.width * 0.12), 0.18),
  ];
  if (g.length > 120) nodes.push(band(g.length * 0.7, Math.max(3, g.width * 0.28), 0.16));
  nodes.push(line(-h2 + 1, '#ffffff', 0.5, 1), line(h2 - 0.8, '#000000', 0.12, 1.2));
  for (const k of [-0.42, 0.02, 0.4]) nodes.push(line(h2 * k, '#ffffff', 0.1, 0.6));
  return nodes;
}

/** A strip of washi tape, or a recall cover, in `palette`'s colours. */
export function renderTape(
  el: Frozen<TapeElement>,
  ctx: Pick<RenderContext, 'idPrefix'>,
  palette: Palette,
): SvgNode {
  const g = tapeGeometry(el);
  const outline = tapeOutline(g, el.seed);
  const pattern = tapePattern(g, el.pattern);
  const clipId = `${ctx.idPrefix}-tape-${el.id}`;
  const clip = `url(#${clipId})`;
  const shadow = (x: number, y: number, opacity: number) =>
    h('path', {
      'data-tape-deco': '',
      d: outline,
      transform: `translate(${num(x)} ${num(y)})`,
      fill: '#000000',
      'fill-opacity': opacity,
    });
  return h(
    'g',
    {
      'data-tape': el.cover ? 'cover' : '',
      transform: `translate(${pt(g.x0, g.y0)}) rotate(${num(g.angle)})`,
    },
    [
      h('clipPath', { id: clipId }, [h('path', { d: outline })]),
      shadow(1.4, 2.8, 0.05),
      shadow(0.6, 1.4, 0.1),
      h('path', {
        'data-tape-body': '',
        d: outline,
        fill: palette.fill(el.color),
        'fill-opacity': el.cover ? 1 : TAPE_OPACITY,
      }),
      pattern.d &&
        h('path', {
          'data-tape-deco': '',
          d: pattern.d,
          'clip-path': clip,
          ...(pattern.fill
            ? { fill: '#ffffff', 'fill-opacity': 0.42 }
            : {
                fill: 'none',
                stroke: '#ffffff',
                'stroke-opacity': 0.55,
                'stroke-width': Math.max(0.8, g.width / 26),
              }),
        }),
      h('g', { 'data-tape-deco': '', 'clip-path': clip }, shine(g)),
      h('path', {
        d: outline,
        fill: 'none',
        stroke: '#000000',
        'stroke-opacity': 0.09,
        'stroke-width': 0.6,
      }),
    ],
  );
}
