// The canvas background ("desk"): a colour and an optional Lined, Grid or Dotted pattern behind
// every sheet. Drawn in screen space, like the prototype's CSS background: lines stay 1 px at any
// zoom and the grid steps by 5 when it gets too dense. Panning only moves the lines.
//
// On screen, Grid and Lined are plain paths drawn with crisp edges, at whole-pixel offsets.
// WebKit without a GPU (the Linux CI runners) repaints the whole canvas on every pan frame, and
// what costs there is anti-aliasing: the grid as a pattern or as smooth paths took 28-64 ms a
// frame against 31 ms for a blank desk, and as crisp paths 22 ms. Desk lines are 1 px and
// screen-aligned, so crisp ones look the same. Dots stay a pattern (offset by whole pixels too):
// as geometry, a screen of dots at the densest spacing costs Chromium and Firefox more than the
// pattern costs software WebKit. `renderDesk` (the pattern) is also what export uses.

import { toneOfColor } from '../color';
import type { CanvasTemplate, Document } from '../model';
import type { Frozen } from '../store';
import type { RenderContext } from './scene';
import { h, num, SVG_NS, type SvgAttrs, type SvgNode, toDom } from './svg';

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

const vars = (set: (typeof DESK_THEME)['light' | 'dark']) =>
  `--devella-desk:${set.desk};--devella-desk-minor:${set.minor};` +
  `--devella-desk-major:${set.major};--devella-desk-dot:${set.dot};--devella-ink:${set.ink}`;

/**
 * Theme colours as CSS variables on the editor's `<svg>`. Dark follows the system unless the
 * svg says `data-theme="light"`; `data-theme="dark"` forces it. The svg's own background is the
 * theme's desk colour too, so code that reads the colour behind the canvas (the watermark's ink)
 * sees what the desk shows.
 */
// The scene's layer (render/pan-layer.ts) follows the canvas, so it gets the same variables.
const themed = (state: string) => `.devella-canvas${state},.devella-canvas${state}~.devella-scene`;

export const DESK_STYLE: string =
  `${themed('')}{${vars(DESK_THEME.light)}}` +
  '.devella-canvas{background-color:var(--devella-desk)}' +
  // The canvas takes focus on a press so its keys (Delete, arrows…) stay with this editor. No
  // ring: browsers count that focus as keyboard focus, as the press's default is prevented.
  '.devella-canvas:focus{outline:none}' +
  // A block being typed in shows its text in the editor's textarea instead.
  '[data-editing] [data-text]{visibility:hidden}' +
  `@media (prefers-color-scheme:dark){${themed(':not([data-theme=light])')}{${vars(DESK_THEME.dark)}}}` +
  `${themed('[data-theme=dark]')}{${vars(DESK_THEME.dark)}}`;

interface Ink {
  fill: SvgAttrs;
  minor: SvgAttrs;
  major: SvgAttrs;
  dot: SvgAttrs;
}

// A chosen colour gets lines that show on it; the theme colour uses the CSS variables.
function inkFor(color: string | null): Ink {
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

// The lines start one tile up and left of the screen and run one tile past it, so moving them by
// less than a tile always covers the screen.
function linesTransform(canvas: Frozen<Canvas>, viewport: Frozen<Viewport>): string | null {
  const tile = tileFor(canvas.template, viewport.zoom);
  if (!tile) return null;
  const x = Math.round(wrap(viewport.x - tile.dx, tile.width) - tile.width);
  const y = Math.round(wrap(viewport.y - tile.dy, tile.height) - tile.height);
  return `translate(${num(x)} ${num(y)})`;
}

// Fill colours as stroke colours: `{ fill }` or `{ style: 'fill:var(…)' }`.
function asStroke(ink: SvgAttrs): SvgAttrs {
  if (typeof ink.style === 'string') return { style: ink.style.replace(/^fill:/, 'stroke:') };
  return { stroke: ink.fill };
}

/** The desk's lines as paths covering a `size` screen, for the live canvas. */
function deskLines(
  template: CanvasTemplate,
  zoom: number,
  ink: Ink,
  size: { width: number; height: number },
): SvgNode[] {
  const tile = tileFor(template, zoom);
  if (!tile) return [];
  const { minor, lined } = deskSpacing(zoom);
  // Grid and Lined only; dots are drawn by `renderDesk`.
  const width = (Math.ceil(size.width / tile.width) + 2) * tile.width;
  const height = (Math.ceil(size.height / tile.height) + 2) * tile.height;
  const line = {
    fill: 'none',
    'stroke-width': 1,
    'shape-rendering': 'crispEdges',
    'pointer-events': 'none',
  };
  if (template === 'grid') {
    // A 1 px line every `minor`, every fifth one darker; the same as the pattern tile's rects.
    let minorPath = '';
    let majorPath = '';
    for (let i = 0; i * minor <= width; i += 1) {
      const d = `M${num(i * minor + 0.5)} 0V${num(height)}`;
      if (i % 5 === 0) majorPath += d;
      else minorPath += d;
    }
    for (let j = 0; j * minor <= height; j += 1) {
      const d = `M0 ${num(j * minor + 0.5)}H${num(width)}`;
      if (j % 5 === 0) majorPath += d;
      else minorPath += d;
    }
    return [
      h('path', { ...line, ...asStroke(ink.minor), d: minorPath }),
      h('path', { ...line, ...asStroke(ink.major), d: majorPath }),
    ];
  }
  if (template === 'lined') {
    let d = '';
    for (let j = 0; j * lined <= height; j += 1) d += `M0 ${num(j * lined + 0.5)}H${num(width)}`;
    return [h('path', { ...line, ...asStroke(ink.major), d })];
  }
  return [];
}

/** The live desk on a `size` screen: the colour, and the lines in a group that panning moves. */
function renderDeskOnScreen(
  canvas: Frozen<Canvas>,
  viewport: Frozen<Viewport>,
  size: { width: number; height: number },
): SvgNode {
  const ink = inkFor(canvas.color);
  const lines = deskLines(canvas.template, viewport.zoom, ink, size);
  return h('g', { 'data-layer': 'desk', 'data-template': canvas.template }, [
    h('rect', {
      class: 'desk',
      width: '100%',
      height: '100%',
      'pointer-events': 'none',
      ...ink.fill,
    }),
    lines.length > 0 &&
      h(
        'g',
        { class: 'desk-lines', transform: linesTransform(canvas, viewport) ?? undefined },
        lines,
      ),
  ]);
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

/** Keeps the desk behind the scene in step with the canvas settings and the viewport. */
export class Desk {
  readonly #ctx: RenderContext;
  readonly #style: SVGElement;
  #node: SVGElement;
  #pattern: SVGElement | null = null;
  #lines: SVGElement | null = null;
  #canvas: Frozen<Canvas> | null = null;
  #size: { width: number; height: number } | null = null;
  #key = '';
  // DIAGNOSTIC (#65 prototype 'desk'): lines and dots on their own compositor layer.
  readonly #layer: SVGSVGElement | null = null;
  #layerOn = false;

  /** Puts the desk first in `svg`, so everything added after it is drawn on top. */
  constructor(svg: SVGSVGElement, ctx: RenderContext) {
    this.#ctx = ctx;
    const doc = svg.ownerDocument;
    this.#style = toDom(h('style', {}, [DESK_STYLE]), doc);
    this.#node = toDom(h('g', { 'data-layer': 'desk' }), doc);
    svg.insertBefore(this.#node, svg.firstChild);
    svg.insertBefore(this.#style, this.#node);
    if ((globalThis as { __devellaDesk?: boolean }).__devellaDesk === true) {
      const layer = doc.createElementNS(SVG_NS, 'svg') as SVGSVGElement;
      layer.setAttribute('class', 'devella-desk-lines');
      const st = layer.style;
      st.position = 'absolute';
      st.left = '0';
      st.top = '0';
      st.width = '100%';
      st.height = '100%';
      st.overflow = 'visible';
      st.pointerEvents = 'none';
      st.willChange = 'transform';
      svg.after(layer);
      this.#layer = layer;
    }
  }

  #offset(canvas: Frozen<Canvas>, viewport: Frozen<Viewport>): string {
    const tile = tileFor(canvas.template, viewport.zoom);
    if (!tile) return '';
    const x = Math.round(wrap(viewport.x - tile.dx, tile.width) - tile.width);
    const y = Math.round(wrap(viewport.y - tile.dy, tile.height) - tile.height);
    return `translate(${x}px, ${y}px)`;
  }

  setCanvas(canvas: Frozen<Canvas>): void {
    this.#canvas = canvas;
  }

  /**
   * The screen size in CSS px, once known: Grid and Lined are then drawn as lines covering it.
   * Until then (no layout, as in Node) they are a pattern. Takes effect on the next `setViewport`.
   */
  setSize(size: { width: number; height: number } | null): void {
    this.#size = size;
  }

  /**
   * Called every pan or zoom frame: panning sets one attribute; zooming to a new line spacing, or
   * a new screen size, redraws the lines.
   */
  setViewport(viewport: Frozen<Viewport>): void {
    const canvas = this.#canvas;
    if (!canvas) return;
    const { width, height } = tileFor(canvas.template, viewport.zoom) ?? { width: 0, height: 0 };
    const size = this.#size;
    const key = [canvas.template, canvas.color, width, height, size?.width, size?.height].join('|');
    if (key === this.#key) {
      if (this.#layerOn && this.#layer) {
        this.#layer.style.transform = this.#offset(canvas, viewport);
      } else if (this.#lines) {
        const transform = linesTransform(canvas, viewport);
        if (transform) this.#lines.setAttribute('transform', transform);
      } else if (this.#pattern) {
        const transform = deskTransform(canvas, viewport);
        if (transform) this.#pattern.setAttribute('patternTransform', transform);
      }
      return;
    }
    this.#key = key;
    const layer = this.#layer;
    const tile = tileFor(canvas.template, viewport.zoom);
    if (layer && size && tile) {
      const ink = inkFor(canvas.color);
      const colour = h('g', { 'data-layer': 'desk', 'data-template': canvas.template }, [
        h('rect', {
          class: 'desk',
          width: '100%',
          height: '100%',
          'pointer-events': 'none',
          ...ink.fill,
        }),
      ]);
      const node = toDom(colour, this.#node.ownerDocument);
      this.#node.replaceWith(node);
      this.#node = node;
      this.#pattern = null;
      this.#lines = null;
      const width = (Math.ceil(size.width / tile.width) + 2) * tile.width;
      const height = (Math.ceil(size.height / tile.height) + 2) * tile.height;
      const id = `${this.#ctx.idPrefix}-desk-dots`;
      const content =
        canvas.template === 'dot'
          ? [
              h(
                'pattern',
                { id, width: tile.width, height: tile.height, patternUnits: 'userSpaceOnUse' },
                tileContent(canvas.template, viewport.zoom, ink),
              ),
              h('rect', { width, height, fill: `url(#${id})` }),
            ]
          : deskLines(canvas.template, viewport.zoom, ink, size);
      layer.replaceChildren(toDom(h('g', {}, content), layer.ownerDocument));
      layer.style.transform = this.#offset(canvas, viewport);
      this.#layerOn = true;
      return;
    }
    this.#layerOn = false;
    layer?.replaceChildren();
    const drawn =
      size && canvas.template !== 'dot'
        ? renderDeskOnScreen(canvas, viewport, size)
        : renderDesk(canvas, viewport, this.#ctx);
    const node = toDom(drawn, this.#node.ownerDocument);
    this.#node.replaceWith(node);
    this.#node = node;
    const child = (tag: string) =>
      (Array.from(node.childNodes) as SVGElement[]).find((n) => n.tagName === tag) ?? null;
    this.#pattern = child('pattern');
    this.#lines = child('g');
  }

  destroy(): void {
    this.#node.remove();
    this.#style.remove();
    this.#layer?.remove();
  }
}
