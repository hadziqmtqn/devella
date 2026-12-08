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
//
// The lines are split into bands (`DESK_BANDS`): vertical lines grouped by the column of the area
// they lie in, horizontal ones by row, one path per band and tone. Firefox rasterizes the desk in
// tiles and, for each tile, walks every path whose box meets it: with one path per tone, every
// tile walked all the lines of the whole area (9 × 9 screens), on every frame of a zoom or a pan
// past the pan layer's margin. On the CI runners that dropped up to 4 times as many frames as a
// blank desk (#137). Banded, a tile meets the paths of its column and its row only. Lines are not
// cut at band edges, so there are no seams.

import { visibleWorld } from '../input/viewport';
import type { CanvasTemplate, Document } from '../model';
import { type Box, coversBox, growBox } from '../model/geometry';
import type { Frozen } from '../store';
import { asStroke, deskSpacing, type Ink } from './desk';
import { h, num, type SvgNode } from './svg';

type Viewport = Document['viewport'];

/** Screens of desk drawn past the screen on every side. */
export const DESK_MARGIN = 4;

/** Bands the lines are split into along each axis: about a screen each while still. */
export const DESK_BANDS: number = 2 * DESK_MARGIN + 1;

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
  const span = 2 * DESK_MARGIN + 1;
  if (
    current &&
    current.width <= screen.width * span * 2 &&
    coversBox(current, growBox(screen, screen.width * keep, screen.height * keep))
  ) {
    return current;
  }
  return growBox(screen, screen.width * DESK_MARGIN, screen.height * DESK_MARGIN);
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
    screen.width * (alongX ? PAN_AHEAD : PAN_ACROSS),
    screen.height * (alongY ? PAN_AHEAD : PAN_ACROSS),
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

/**
 * The lines `step` apart across `area` along `axis` (`x`: vertical lines), as `DESK_BANDS` bands.
 * With `major` (true for the i-th line from world 0 drawn darker), each band is a minor and a major
 * path; without, one major path. A band with no line keeps an empty path, so the layer always
 * holds the same nodes and a new area only patches their `d` (no node is replaced during a
 * gesture, #113).
 */
function bandedLines(
  axis: 'x' | 'y',
  area: Box,
  step: number,
  ink: Ink,
  major?: (i: number) => boolean,
): SvgNode[] {
  const [from, size] = axis === 'x' ? [area.x, area.width] : [area.y, area.height];
  const [x2, y2] = [area.x + area.width, area.y + area.height];
  const minors = Array.from({ length: DESK_BANDS }, () => '');
  const majors = Array.from({ length: DESK_BANDS }, () => '');
  const band = size / DESK_BANDS;
  for (const i of steps(from, from + size, step)) {
    const at = i * step;
    const b = Math.min(DESK_BANDS - 1, Math.max(0, Math.floor((at - from) / band)));
    const d =
      axis === 'x'
        ? `M${num(at)} ${num(area.y)}V${num(y2)}`
        : `M${num(area.x)} ${num(at)}H${num(x2)}`;
    if (!major || major(i)) majors[b] += d;
    else minors[b] += d;
  }
  return majors.flatMap((d, b) => [
    ...(major ? [h('path', { ...LINE, ...asStroke(ink.minor), d: minors[b] ?? '' })] : []),
    h('path', { ...LINE, ...asStroke(ink.major), d }),
  ]);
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
  if (template === 'grid') {
    // A line every `minor`, every fifth one (counted from world 0) darker.
    const fifth = (i: number) => i % 5 === 0;
    return [
      ...bandedLines('x', area, minor, ink, fifth),
      ...bandedLines('y', area, minor, ink, fifth),
    ];
  }
  if (template === 'lined') return bandedLines('y', area, lined, ink);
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
        x: area.x,
        y: area.y,
        width: area.width,
        height: area.height,
        fill: `url(#${id})`,
        'pointer-events': 'none',
      }),
    ];
  }
  return [];
}
