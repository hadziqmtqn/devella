// Keeps the live desk in step with the canvas settings and the view. The colour fills the screen
// behind the world; the pattern is drawn in world space, in the world group's first layer
// (desk-lines.ts), so a pan or zoom changes nothing here. While the view moves the pattern stays
// as drawn; once it settles it is spaced for the new zoom and moved to cover the new screen.

import type { Document } from '../model';
import type { Box } from '../model/geometry';
import type { Frozen } from '../store';
import { DESK_STYLE, deskSpacing, inkFor, renderDesk } from './desk';
import { deskArea, deskLinesInWorld, worldSpacing } from './desk-lines';
import type { RenderContext } from './scene';
import { h, patchChildren, patchDom, type SvgNode, toDom } from './svg';

type Canvas = Document['canvas'];
type Viewport = Document['viewport'];

export class Desk {
  readonly #ctx: RenderContext;
  readonly #style: SVGElement;
  readonly #lines: SVGElement;
  #node: SVGElement;
  #pattern: SVGElement | null = null;
  #canvas: Frozen<Canvas> | null = null;
  #size: { width: number; height: number } | null = null;
  // What the screen-space node and the world-space lines were last drawn from.
  #key = '';
  #linesKey = '';
  #area: Box | null = null;

  /**
   * Puts the desk's colour first in `svg`, so everything added after it is drawn on top. `lines`
   * is the world group's layer for the pattern.
   */
  constructor(svg: SVGSVGElement, lines: SVGElement, ctx: RenderContext) {
    this.#ctx = ctx;
    this.#lines = lines;
    const doc = svg.ownerDocument;
    this.#style = toDom(h('style', {}, [DESK_STYLE]), doc);
    this.#node = toDom(h('g', { 'data-layer': 'desk' }), doc);
    svg.insertBefore(this.#node, svg.firstChild);
    svg.insertBefore(this.#style, this.#node);
  }

  setCanvas(canvas: Frozen<Canvas>): void {
    this.#canvas = canvas;
  }

  /**
   * The screen size in CSS px, once known: the pattern is then drawn in world space. Until then
   * (no layout, as in Node) it is a screen-space pattern. Takes effect on the next `setViewport`.
   */
  setSize(size: { width: number; height: number } | null): void {
    this.#size = size;
  }

  /**
   * Shows `viewport`. While `moving` (a pan or zoom gesture, nothing else changed) nothing is
   * drawn: the world group's transform moves the pattern.
   */
  setViewport(viewport: Frozen<Viewport>, moving = false): void {
    const canvas = this.#canvas;
    if (!canvas) return;
    const size = this.#size;
    if (!size) {
      const { minor, lined } = deskSpacing(viewport.zoom);
      const key = `pattern|${canvas.template}|${canvas.color}|${minor}|${lined}`;
      this.#drawScreen(renderDesk(canvas, viewport, this.#ctx), key);
      this.#drawLines([], 'none', null);
      return;
    }
    const ink = inkFor(canvas.color);
    const look = `${canvas.template}|${canvas.color}`;
    this.#drawScreen(
      h('g', { 'data-layer': 'desk', 'data-template': canvas.template }, [
        h('rect', {
          class: 'desk',
          width: '100%',
          height: '100%',
          'pointer-events': 'none',
          ...ink.fill,
        }),
      ]),
      `colour|${look}`,
    );
    if (moving && this.#linesKey.startsWith(`${look}|`)) return;
    const { minor, lined } = worldSpacing(viewport.zoom);
    // Dots are sized for the zoom they are drawn at; lines keep 1 px themselves.
    const scale = canvas.template === 'dot' ? viewport.zoom : '';
    const key = `${look}|${minor}|${lined}|${scale}`;
    const area = deskArea(viewport, size, key === this.#linesKey ? this.#area : null);
    if (key === this.#linesKey && area === this.#area) return;
    const id = `${this.#ctx.idPrefix}-desk`;
    this.#drawLines(deskLinesInWorld(canvas.template, viewport.zoom, ink, area, id), key, area);
  }

  destroy(): void {
    this.#node.remove();
    this.#style.remove();
    this.#lines.replaceChildren();
  }

  // The screen-space node: patched in place when only the viewport changed it.
  #drawScreen(drawn: SvgNode, key: string): void {
    if (key === this.#key && this.#pattern) {
      const transform = (drawn.children[1] as SvgNode | undefined)?.attrs.patternTransform;
      if (transform !== undefined)
        this.#pattern.setAttribute('patternTransform', String(transform));
      return;
    }
    if (key === this.#key) return;
    this.#key = key;
    if (patchDom(this.#node, drawn)) return;
    const node = toDom(drawn, this.#node.ownerDocument);
    this.#node.replaceWith(node);
    this.#node = node;
    const pattern = Array.from(node.childNodes).find((n) => (n as Element).tagName === 'pattern');
    this.#pattern = (pattern as SVGElement | undefined) ?? null;
  }

  // The world-space pattern: the same nodes when only spacing and area changed.
  #drawLines(nodes: SvgNode[], key: string, area: Box | null): void {
    this.#linesKey = key;
    this.#area = area;
    if (patchChildren(this.#lines, nodes)) return;
    const doc = this.#lines.ownerDocument;
    this.#lines.replaceChildren(...nodes.map((node) => toDom(node, doc)));
  }
}
