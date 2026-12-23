// The canvas background ("desk"): a colour and an optional Lined, Grid or Dotted pattern behind
// every sheet. Lines stay 1 px at any zoom and the grid steps by 5 when it gets too dense.
//
// This module has the colours, the spacing and `renderDesk`, the desk as a screen-space pattern:
// what export draws, and the live canvas while its size is unknown. On a live canvas of known size
// the pattern is drawn in world space instead (desk-lines.ts), so pan and zoom leave it alone.
//
// What costs in WebKit without a GPU (the Linux CI runners) is anti-aliasing: the grid as a
// pattern or as smooth paths took 28-64 ms a pan frame against 31 ms for a blank desk, and as
// crisp paths 22 ms. Desk lines are 1 px, so crisp ones look the same.

import { toneOfColor } from '../color';
import type { CanvasTemplate, Document } from '../model';
import type { Frozen } from '../store';
import type { RenderContext } from './scene';
import { h, num, type SvgAttrs, type SvgNode } from './svg';
import { TEXT_LIGATURES, TEXT_RENDERING } from './text';

type Canvas = Document['canvas'];
type Viewport = Document['viewport'];

/** Desk colours when `canvas.color` is null; the light or dark set follows the theme. */
export const DESK_THEME = {
  light: {
    desk: '#efeef5',
    minor: 'rgba(43, 40, 64, 0.045)',
    major: 'rgba(43, 40, 64, 0.085)',
    dot: 'rgba(43, 40, 64, 0.2)',
    /** Automatic text ink on the desk. */
    ink: '#2b2840',
  },
  dark: {
    desk: '#1b1926',
    minor: 'rgba(255, 255, 255, 0.03)',
    major: 'rgba(255, 255, 255, 0.06)',
    dot: 'rgba(255, 255, 255, 0.14)',
    ink: '#ecebf3',
  },
} as const;

/** The theme's desk colours as CSS variables, for a `style` attribute (export sets them itself). */
export const deskVars = (tone: 'light' | 'dark'): string => vars(DESK_THEME[tone]);

const vars = (set: (typeof DESK_THEME)['light' | 'dark']) =>
  `--devella-desk:${set.desk};--devella-desk-minor:${set.minor};` +
  `--devella-desk-major:${set.major};--devella-desk-dot:${set.dot};--devella-ink:${set.ink}`;

/**
 * Theme colours as CSS variables on the editor's `<svg>`. Dark follows the system unless the
 * svg says `data-theme="light"`; `data-theme="dark"` forces it. The svg's own background is the
 * theme's desk colour too, so code that reads the colour behind the canvas (the watermark's ink)
 * sees what the desk shows.
 */
export const DESK_STYLE: string =
  `.devella-canvas{${vars(DESK_THEME.light)};background-color:var(--devella-desk)}` +
  // The canvas takes focus on a press so its keys (Delete, arrows…) stay with this editor. No
  // ring: browsers count that focus as keyboard focus, as the press's default is prevented.
  '.devella-canvas:focus{outline:none}' +
  // Glyphs at their exact size and position, unhinted (TEXT_RENDERING in text.ts).
  `.devella-canvas{text-rendering:${TEXT_RENDERING}}` +
  // The theme is the editor's own, so a browser that darkens pages by itself (WebViews on Android
  // in dark mode) leaves these colours alone.
  '.devella-canvas{color-scheme:only light}.devella-canvas[data-theme=dark]{color-scheme:only dark}' +
  // Its pictures too, but in the system's scheme: it picks the version that an SVG with a dark one of
  // its own shows, and an export does not see the editor's theme.
  '.devella-canvas image{color-scheme:only light}' +
  '@media (prefers-color-scheme:dark){.devella-canvas image{color-scheme:only dark}}' +
  // One shape per letter (TEXT_LIGATURES in text.ts).
  `.devella-canvas{font-variant-ligatures:${TEXT_LIGATURES}}` +
  // A block being typed in shows its text in the editor's textarea instead.
  '[data-editing] [data-text],[data-editing] [data-rich]{visibility:hidden}' +
  // Reading mode (reading/): only the page being read; nothing loose, no selection or guides.
  '.devella-canvas[data-reading] [data-sheet]:not([data-read]),' +
  '.devella-canvas[data-reading] [data-layer=loose],' +
  '.devella-canvas[data-reading] [data-layer=active],' +
  '.devella-canvas[data-reading] [data-layer=overlay]{display:none}' +
  // A recall cover peeked open (tape/peek.ts): a faint body and its rim, nothing else.
  '[data-peek] [data-tape-body]{fill-opacity:.16}[data-peek] [data-tape-deco]{display:none}' +
  // Picture files dragged over the canvas (image/drop.ts).
  '.devella-canvas[data-dropping]{outline:3px dashed #007aff;outline-offset:-10px}' +
  `@media (prefers-color-scheme:dark){.devella-canvas:not([data-theme=light]){${vars(DESK_THEME.dark)}}}` +
  `.devella-canvas[data-theme=dark]{${vars(DESK_THEME.dark)}}`;

export interface Ink {
  fill: SvgAttrs;
  minor: SvgAttrs;
  major: SvgAttrs;
  dot: SvgAttrs;
}

// A chosen colour gets lines that show on it; the theme colour uses the CSS variables.
export function inkFor(color: string | null): Ink {
  if (color === null) {
    const v = (name: string) => ({ style: `fill:var(--devella-desk-${name})` });
    return {
      fill: { style: 'fill:var(--devella-desk)' },
      minor: v('minor'),
      major: v('major'),
      dot: v('dot'),
    };
  }
  const dark = toneOfColor(color) === 'dark';
  const line = (alpha: number) =>
    dark ? `rgba(255, 255, 255, ${alpha})` : `rgba(43, 40, 64, ${alpha})`;
  return {
    fill: { fill: color },
    minor: { fill: line(0.05) },
    major: { fill: line(dark ? 0.09 : 0.095) },
    dot: { fill: line(dark ? 0.18 : 0.22) },
  };
}

/** Screen-space spacing at `zoom`: grid and dots every `minor` px, bold lines every 5. */
export function deskSpacing(zoom: number): { minor: number; major: number; lined: number } {
  const z = zoom > 0 && Number.isFinite(zoom) ? zoom : 1;
  let minor = 24 * z;
  while (minor < 10) minor *= 5;
  let lined = 32 * z;
  while (lined < 10) lined *= 2;
  return { minor, major: minor * 5, lined };
}

interface Tile {
  width: number;
  height: number;
  /** Where world (0, 0) falls inside the tile. */
  dx: number;
  dy: number;
}

function tileFor(template: CanvasTemplate, zoom: number): Tile | null {
  const { minor, major, lined } = deskSpacing(zoom);
  if (template === 'grid') return { width: major, height: major, dx: 0, dy: 0 };
  if (template === 'lined') return { width: lined, height: lined, dx: 0, dy: 0 };
  if (template === 'dot') return { width: minor, height: minor, dx: minor / 2, dy: minor / 2 };
  return null;
}

const wrap = (value: number, period: number) => ((value % period) + period) % period;

/** The pattern offset for a viewport: the only thing that changes while panning. */
export function deskTransform(canvas: Frozen<Canvas>, viewport: Frozen<Viewport>): string | null {
  const tile = tileFor(canvas.template, viewport.zoom);
  if (!tile) return null;
  const x = Math.round(wrap(viewport.x - tile.dx, tile.width));
  const y = Math.round(wrap(viewport.y - tile.dy, tile.height));
  return `translate(${num(x)} ${num(y)})`;
}

/** Fill colours as stroke colours: `{ fill }` or `{ style: 'fill:var(…)' }`. */
export function asStroke(ink: SvgAttrs): SvgAttrs {
  if (typeof ink.style === 'string') return { style: ink.style.replace(/^fill:/, 'stroke:') };
  return { stroke: ink.fill };
}

function tileContent(template: CanvasTemplate, zoom: number, ink: Ink): SvgNode[] {
  const { minor, major, lined } = deskSpacing(zoom);
  if (template === 'grid') {
    const lines: SvgNode[] = [];
    for (let k = 1; k < 5; k += 1) {
      lines.push(h('rect', { ...ink.minor, x: k * minor, width: 1, height: major }));
      lines.push(h('rect', { ...ink.minor, y: k * minor, width: major, height: 1 }));
    }
    lines.push(h('rect', { ...ink.major, width: 1, height: major }));
    lines.push(h('rect', { ...ink.major, width: major, height: 1 }));
    return lines;
  }
  if (template === 'lined') return [h('rect', { ...ink.major, width: lined, height: 1 })];
  return [h('circle', { ...ink.dot, cx: minor / 2, cy: minor / 2, r: 1.3 })];
}

/**
 * The desk for one viewport, filling the `<svg>` it is drawn in. Without a DOM, so the same
 * drawing works for export later.
 */
export function renderDesk(
  canvas: Frozen<Canvas>,
  viewport: Frozen<Viewport>,
  ctx: RenderContext,
): SvgNode {
  const ink = inkFor(canvas.color);
  const fill = { width: '100%', height: '100%', 'pointer-events': 'none' };
  const tile = tileFor(canvas.template, viewport.zoom);
  const id = `${ctx.idPrefix}-desk`;
  return h('g', { 'data-layer': 'desk', 'data-template': canvas.template }, [
    h('rect', { class: 'desk', ...fill, ...ink.fill }),
    tile &&
      h(
        'pattern',
        {
          id,
          width: tile.width,
          height: tile.height,
          patternUnits: 'userSpaceOnUse',
          patternTransform: deskTransform(canvas, viewport) ?? undefined,
        },
        tileContent(canvas.template, viewport.zoom, ink),
      ),
    tile && h('rect', { ...fill, fill: `url(#${id})` }),
  ]);
}
