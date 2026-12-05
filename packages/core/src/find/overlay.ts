// Find highlights on the canvas: a thin yellow box around every hit and a stronger one around the
// active hit (the prototype's colours). Drawn in world coordinates in their own layer under the
// selection overlay. A pan costs nothing; a zoom only sets the two groups' stroke widths, so the
// boxes keep their screen size.

import type { Box } from '../model/geometry';
import { h, num, type SvgNode, toDom } from '../render/svg';

const FILL = '#ffd84d';
const STROKE = '#e0a526';
/** Screen px of the boxes' lines, and the room left around each hit. */
const LINE = 1.4;
const ACTIVE_LINE = 2.2;
const PAD = 3;

export interface FindHighlightState {
  boxes: readonly Box[];
  /** Index into `boxes` of the active hit, or -1. */
  active: number;
}

/** The highlight groups, without a DOM: every hit, then the active one. */
export function renderFindHighlights(state: FindHighlightState, zoom: number): SvgNode[] {
  const rect = (b: Box, i: number) =>
    h('rect', {
      'data-find-hit': i,
      x: b.x - PAD,
      y: b.y - PAD,
      width: b.width + 2 * PAD,
      height: b.height + 2 * PAD,
      rx: 4,
    });
  const active = state.boxes[state.active];
  return [
    h(
      'g',
      {
        'data-find': 'hits',
        fill: FILL,
        'fill-opacity': 0.14,
        stroke: STROKE,
        'stroke-opacity': 0.6,
        'stroke-width': num(LINE / zoom),
      },
      state.boxes.map((b, i) => (i === state.active ? null : rect(b, i))),
    ),
    h(
      'g',
      {
        'data-find': 'active',
        fill: FILL,
        'fill-opacity': 0.3,
        stroke: STROKE,
        'stroke-width': num(ACTIVE_LINE / zoom),
      },
      [active && rect(active, state.active)],
    ),
  ];
}

/** Keeps the find layer in step with the hits. */
export class FindHighlights {
  readonly #layer: SVGElement;
  #state: FindHighlightState | null = null;
  #zoom = 0;

  /** Puts the layer into `world`, before `before` (the selection overlay). */
  constructor(world: SVGElement, before: SVGElement) {
    const doc = world.ownerDocument;
    this.#layer = toDom(h('g', { 'data-layer': 'find', 'pointer-events': 'none' }), doc);
    world.insertBefore(this.#layer, before);
  }

  update(state: FindHighlightState | null, zoom: number): void {
    const layer = this.#layer;
    if (state === this.#state) {
      if (zoom === this.#zoom || !state) return;
      this.#zoom = zoom;
      // Only the line widths depend on the zoom.
      const [hits, active] = Array.from(layer.childNodes) as SVGElement[];
      hits?.setAttribute('stroke-width', num(LINE / zoom));
      active?.setAttribute('stroke-width', num(ACTIVE_LINE / zoom));
      return;
    }
    this.#state = state;
    this.#zoom = zoom;
    while (layer.firstChild) layer.removeChild(layer.firstChild);
    if (!state || state.boxes.length === 0) return;
    const doc = layer.ownerDocument;
    for (const node of renderFindHighlights(state, zoom)) layer.appendChild(toDom(node, doc));
  }

  destroy(): void {
    this.#layer.remove();
  }
}
