// The desk's Grid, Lined and Dotted patterns in world space, for the live canvas (#118). They sit
// in the world group, so a pan or zoom moves and scales them with everything else: the world
// group's transform is the only thing that changes under a gesture.
//
// The spacing is in world units and only steps (grid ×5, lined ×2, see `deskSpacing`) when the
// view settles, so within a gesture lines keep their place on the desk. Lines stay 1 px at any
// zoom (`vector-effect: non-scaling-stroke`) and are drawn with crisp edges: WebKit without a GPU
// anti-aliases in software, which made smooth lines expensive and blurry there (see desk.ts).
//
// They cover the screen plus a margin of screens on every side (`deskArea`), so a pan or a zoom
// out within one gesture stays covered. The area moves when the view settles, or during a long pan
// on a frame that paints the canvas again anyway (`panArea`, desk-view.ts).

import { visibleWorld } from '../input/viewport';
import type { CanvasTemplate, Document } from '../model';
import { type Box, coversBox, growBox } from '../model/geometry';
import type { Frozen } from '../store';
import { asStroke, deskSpacing, type Ink } from './desk';
import { h, num, type SvgNode } from './svg';

type Viewport = Document['viewport'];

// DIAGNOSTIC (#137): desk variant picked by the perf diagnostic spec. Reverted before review.
const dv = () => (globalThis as { __deskVariant?: string }).__deskVariant ?? 'cur';
const small = () => dv() === 'm1';

/** Screens of desk drawn past the screen on every side. */
export const DESK_MARGIN = 4;

/**
 * The world area the desk's lines cover for `viewport` on a `size` screen. `current` is kept while
 * at least `keep` screens of it are left on every side and it is not much larger than needed
 * (after zooming in); otherwise the area is the screen plus `DESK_MARGIN` screens on every side.
 */
export function deskArea(
  viewport: Frozen<Viewport>,
  size: { width: number; height: number },
  current: Box | null,
  keep = 1,
): Box {
  const screen = visibleWorld(viewport, Math.max(1, size.width), Math.max(1, size.height));
  const margin = small() ? 1 : DESK_MARGIN;
  const span = 2 * margin + 1;
  if (
    current &&
    current.width <= screen.width * span * 2 &&
    coversBox(current, growBox(screen, screen.width * keep, screen.height * keep))
  ) {
    return current;
  }
  return growBox(screen, screen.width * margin, screen.height * margin);
}

/** Screens of desk drawn ahead and behind along a long pan, and across it (`panArea`). */
export const PAN_AHEAD = 8;
export const PAN_ACROSS = 2;

/**
 * The world area the desk's lines cover on a frame of a long pan (one past the pan layer's margin,
 * drawn again anyway). `current` is kept while half a screen of it is left on every side.
 * Otherwise the area runs `PAN_AHEAD` screens both ways along each axis the screen neared the
 * edge on, and `PAN_ACROSS` screens on the others: a long strip is drawn again less often than a
 * square of the same area, and each time costs no more (software WebKit, #65).
 */
export function panArea(
  viewport: Frozen<Viewport>,
  size: { width: number; height: number },
  current: Box,
): Box {
  const screen = visibleWorld(viewport, Math.max(1, size.width), Math.max(1, size.height));
  const near = growBox(screen, screen.width / 2, screen.height / 2);
  const alongX = near.x < current.x || near.x + near.width > current.x + current.width;
  const alongY = near.y < current.y || near.y + near.height > current.y + current.height;
  if (!alongX && !alongY) return current;
  return growBox(
    screen,
    screen.width * (alongX ? (small() ? 2 : PAN_AHEAD) : small() ? 1 : PAN_ACROSS),
    screen.height * (alongY ? (small() ? 2 : PAN_AHEAD) : small() ? 1 : PAN_ACROSS),
  );
}

/** World-space spacing at `zoom`: what `deskSpacing` gives on screen, divided by the zoom. */
export function worldSpacing(zoom: number): { minor: number; lined: number } {
  const z = zoom > 0 && Number.isFinite(zoom) ? zoom : 1;
  const { minor, lined } = deskSpacing(z);
  return { minor: minor / z, lined: lined / z };
}

// Indexes of the lines `step` apart inside [from, to].
function steps(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  for (let i = Math.ceil(from / step); i * step <= to; i += 1) out.push(i);
  return out;
}

const LINE = {
  fill: 'none',
  'stroke-width': 1,
  'vector-effect': 'non-scaling-stroke',
  'shape-rendering': 'crispEdges',
  'pointer-events': 'none',
};

/**
 * What the desk-lines layer holds for `template` at `zoom` over world area `area`: paths for Grid
 * and Lined, a pattern-filled rect for dots, nothing for Blank. `id` names the dots' pattern.
 */
export function deskLinesInWorld(
  template: CanvasTemplate,
  zoom: number,
  ink: Ink,
  area: Box,
  id: string,
): SvgNode[] {
  const { minor, lined } = worldSpacing(zoom);
  const x2 = area.x + area.width;
  const y2 = area.y + area.height;
  const [x1, y1] = [area.x, area.y];
  const z0 = zoom > 0 && Number.isFinite(zoom) ? zoom : 1;
  const line = () => {
    const v = dv();
    const out: Record<string, string | number> = { ...LINE };
    if (v === 'nonss') {
      delete out['vector-effect'];
      out['stroke-width'] = 1 / z0;
    }
    if (v === 'nocrisp') delete out['shape-rendering'];
    return out;
  };
  if (template === 'grid' && dv() === 'pattern') {
    const tile = { x: 0, y: 0, width: minor * 5, height: minor * 5 };
    const w = 1 / z0;
    let dMinor = '';
    for (let i = 1; i < 5; i++)
      dMinor += `M${num(i * minor)} 0V${num(minor * 5)}M0 ${num(i * minor)}H${num(minor * 5)}`;
    const dMajor = `M0 0V${num(minor * 5)}M0 0H${num(minor * 5)}`;
    return [
      h('pattern', { id, ...tile, patternUnits: 'userSpaceOnUse' }, [
        h('path', { fill: 'none', 'stroke-width': w, ...asStroke(ink.minor), d: dMinor }),
        h('path', { fill: 'none', 'stroke-width': w, ...asStroke(ink.major), d: dMajor }),
      ]),
      h('rect', {
        x: x1,
        y: y1,
        width: area.width,
        height: area.height,
        fill: `url(#${id})`,
        'pointer-events': 'none',
      }),
    ];
  }
  const nb = dv() === 'b9' ? 9 : dv() === 'b3' ? 3 : 0;
  if (template === 'grid' && nb > 0) {
    // Vertical lines grouped by column band, horizontal ones by row band: one path per band and
    // tone, so a tile only meets the paths of the bands it lies in.
    const out: SvgNode[] = [];
    for (const [axis, from, to] of [
      ['x', x1, x2],
      ['y', y1, y2],
    ] as const) {
      const minors = Array.from({ length: nb }, () => '');
      const majors = Array.from({ length: nb }, () => '');
      const width = (to - from) / nb;
      for (const i of steps(from, to, minor)) {
        const b = Math.min(nb - 1, Math.floor((i * minor - from) / width));
        const d =
          axis === 'x'
            ? `M${num(i * minor)} ${num(y1)}V${num(y2)}`
            : `M${num(x1)} ${num(i * minor)}H${num(x2)}`;
        if (i % 5 === 0) majors[b] += d;
        else minors[b] += d;
      }
      for (let b = 0; b < nb; b++) {
        out.push(h('path', { ...LINE, ...asStroke(ink.minor), d: minors[b] ?? '' }));
        out.push(h('path', { ...LINE, ...asStroke(ink.major), d: majors[b] ?? '' }));
      }
    }
    return out;
  }
  if (template === 'grid') {
    // A line every `minor`, every fifth one (counted from world 0) darker.
    let minorPath = '';
    let majorPath = '';
    for (const i of steps(x1, x2, minor)) {
      const d = `M${num(i * minor)} ${num(y1)}V${num(y2)}`;
      if (i % 5 === 0) majorPath += d;
      else minorPath += d;
    }
    for (const j of steps(y1, y2, minor)) {
      const d = `M${num(x1)} ${num(j * minor)}H${num(x2)}`;
      if (j % 5 === 0) majorPath += d;
      else minorPath += d;
    }
    return [
      h('path', { ...line(), ...asStroke(ink.minor), d: minorPath }),
      h('path', { ...line(), ...asStroke(ink.major), d: majorPath }),
    ];
  }
  if (template === 'lined') {
    let d = '';
    for (const j of steps(y1, y2, lined)) d += `M${num(x1)} ${num(j * lined)}H${num(x2)}`;
    return [h('path', { ...LINE, ...asStroke(ink.major), d })];
  }
  if (template === 'dot') {
    // A dot every `minor`, one on world (0, 0), 1.3 px in radius on screen at the drawn zoom. The
    // tile starts half a cell before it, so the dot sits whole in the tile's middle.
    const z = zoom > 0 && Number.isFinite(zoom) ? zoom : 1;
    const tile = { x: -minor / 2, y: -minor / 2, width: minor, height: minor };
    return [
      h('pattern', { id, ...tile, patternUnits: 'userSpaceOnUse' }, [
        h('circle', { ...ink.dot, cx: minor / 2, cy: minor / 2, r: 1.3 / z }),
      ]),
      h('rect', {
        x: x1,
        y: y1,
        width: area.width,
        height: area.height,
        fill: `url(#${id})`,
        'pointer-events': 'none',
      }),
    ];
  }
  return [];
}
