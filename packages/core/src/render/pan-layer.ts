// The scene's own compositing layer. Pan and zoom move what is already painted with a CSS
// transform instead of repainting it: the browser's compositor moves the layer, and only content
// that changes (or comes in at the edges) is painted. Once the viewport settles, the content is
// drawn again for it, so text is sharp at the new zoom.
//
// DIAGNOSTIC (#65 prototype): modes 'layer' (overflow visible), 'pin' (overflow visible with the
// layer's bounds pinned) and 'box' (a fixed box of screen + margins, overflow hidden).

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
const PIN = 20000;

/** Keeps the scene's `<svg>` as a layer the compositor moves while the viewport changes. */
export class PanLayer {
  readonly node: SVGSVGElement;
  readonly #win: Window | null;
  readonly #settled: () => void;
  readonly #mode: string;
  #painted: Frozen<Viewport> | null = null;
  #anchor = true;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #size: { width: number; height: number } | null = null;
  #margin = { x: 0, y: 0 };
  #last: Frozen<Viewport> | null = null;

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
    s.overflow = mode === 'box' || mode === 'dir' ? 'hidden' : 'visible';
    s.pointerEvents = 'none';
    s.transformOrigin = '0 0';
    s.willChange = 'transform';
    if (mode === 'pin') {
      for (const at of [-PIN, PIN]) {
        const pin = canvas.ownerDocument.createElementNS(SVG_NS, 'rect');
        pin.setAttribute('x', String(at));
        pin.setAttribute('y', String(at));
        pin.setAttribute('width', '1');
        pin.setAttribute('height', '1');
        pin.setAttribute('fill', 'none');
        node.appendChild(pin);
      }
    }
    canvas.after(node);
    this.node = node;
  }

  setSize(size: { width: number; height: number } | null): void {
    this.#size = size;
    this.#anchor = true;
  }

  /**
   * Shows `viewport`. Returns the viewport the content must be drawn for (the same object while
   * the layer only moves) and where, in the layer, the screen's top-left corner was then.
   */
  show(viewport: Frozen<Viewport>): { painted: Frozen<Viewport>; dx: number; dy: number } {
    const last = this.#last ?? viewport;
    this.#last = viewport;
    const painted = this.#painted;
    if (painted && !this.#anchor && this.#win) {
      const { x, y, scale } = layerTransform(painted, viewport);
      const m = this.#margin;
      if (scale >= 0.5 && scale <= 2 && this.#covers(x - m.x * scale, y - m.y * scale, scale)) {
        const tx = x - m.x * scale;
        const ty = y - m.y * scale;
        const move = `translate(${tx}px, ${ty}px)`;
        this.node.style.transform = scale === 1 ? move : `${move} scale(${scale})`;
        if (x !== 0 || y !== 0 || scale !== 1) this.#wait();
        return { painted, dx: m.x, dy: m.y };
      }
    }
    this.#anchor = false;
    this.#painted = viewport;
    const g = globalThis as { __devellaAnchors?: number };
    g.__devellaAnchors = (g.__devellaAnchors ?? 0) + 1;
    const size = this.#size;
    if ((this.#mode === 'box' || this.#mode === 'dir') && size) {
      // 'dir': most of the margin goes where the pan is heading.
      const vx = viewport.x - last.x;
      const vy = viewport.y - last.y;
      const lead = (v: number, other: number, screen: number) => {
        if (this.#mode !== 'dir' || Math.abs(v) < Math.abs(other) / 2 || v === 0) return screen;
        return v < 0 ? screen / 4 : (screen * 7) / 4;
      };
      this.#margin = { x: lead(vx, vy, size.width), y: lead(vy, vx, size.height) };
      const s = this.node.style;
      s.width = `${size.width * 3}px`;
      s.height = `${size.height * 3}px`;
      s.transform = `translate(${-this.#margin.x}px, ${-this.#margin.y}px)`;
    } else {
      this.node.style.transform = '';
    }
    return { painted: viewport, dx: this.#margin.x, dy: this.#margin.y };
  }

  destroy(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.node.remove();
  }

  // Whether the layer, moved by (tx, ty) and scaled, still covers the screen.
  #covers(tx: number, ty: number, scale: number): boolean {
    const size = this.#size;
    if (!size) return true;
    if (this.#mode === 'box' || this.#mode === 'dir') {
      const w = size.width * 3 * scale;
      const h = size.height * 3 * scale;
      return tx <= 0 && ty <= 0 && tx + w >= size.width && ty + h >= size.height;
    }
    if (this.#mode === 'pin') return Math.abs(tx) < PIN / 2 && Math.abs(ty) < PIN / 2;
    return true;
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
