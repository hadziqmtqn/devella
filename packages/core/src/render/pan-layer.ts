// The scene's own compositing layer. Pan and zoom move what is already painted with a CSS
// transform instead of repainting it: the browser's compositor moves the layer, and only content
// that changes (or comes in at the edges) is painted. Once the viewport settles, the content is
// drawn again for it, so text is sharp at the new zoom.

import type { Document } from '../model';
import type { Frozen } from '../store';
import { SVG_NS } from './svg';

type Viewport = Document['viewport'];

/** The CSS transform that shows content painted for `painted` as `viewport` shows it. */
export function layerTransform(
  painted: Frozen<Viewport>,
  viewport: Frozen<Viewport>,
): { x: number; y: number; scale: number } {
  const scale = viewport.zoom / painted.zoom;
  return { x: viewport.x - painted.x * scale, y: viewport.y - painted.y * scale, scale };
}

const SETTLE_MS = 200;

/** Keeps the scene's `<svg>` as a layer the compositor moves while the viewport changes. */
export class PanLayer {
  readonly node: SVGSVGElement;
  readonly #win: Window | null;
  readonly #settled: () => void;
  #painted: Frozen<Viewport> | null = null;
  #anchor = true;
  #timer: ReturnType<typeof setTimeout> | null = null;
  readonly #mode: string;

  /** Puts the layer right after `canvas`, over it. `settled` asks for a frame once a pan stops. */
  constructor(canvas: SVGSVGElement, settled: () => void, mode = 'layer') {
    this.#mode = mode;
    this.#win = canvas.ownerDocument.defaultView;
    this.#settled = settled;
    const node = canvas.ownerDocument.createElementNS(SVG_NS, 'svg') as SVGSVGElement;
    node.setAttribute('class', 'devella-scene');
    const s = node.style;
    s.position = 'absolute';
    s.left = '0';
    s.top = '0';
    s.width = '100%';
    s.height = '100%';
    s.overflow = 'visible';
    s.pointerEvents = 'none';
    s.transformOrigin = '0 0';
    s.willChange = 'transform';
    canvas.after(node);
    this.node = node;
  }

  /**
   * Shows `viewport`. Returns the viewport the content must be drawn for: the same object as
   * before while the layer only moves, a new one when the content is drawn again.
   */
  show(viewport: Frozen<Viewport>): Frozen<Viewport> {
    const painted = this.#painted;
    if (!painted || this.#anchor || !this.#win) {
      this.#anchor = false;
      this.#painted = viewport;
      this.node.style.transform = '';
      return viewport;
    }
    const { x, y, scale } = layerTransform(painted, viewport);
    const move =
      this.#mode === '3d' ? `translate3d(${x}px, ${y}px, 0)` : `translate(${x}px, ${y}px)`;
    this.node.style.transform = scale === 1 ? move : `${move} scale(${scale})`;
    if (x !== 0 || y !== 0 || scale !== 1) this.#wait();
    return painted;
  }

  destroy(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.node.remove();
  }

  #wait(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#timer = null;
      this.#anchor = true;
      this.#settled();
    }, SETTLE_MS);
  }
}
