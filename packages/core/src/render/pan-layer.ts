// Panning through the browser's compositor (#65). The canvas `<svg>` is its own compositing layer
// (`will-change: transform`), painted a margin past the screen on every side (`overflow: visible`,
// the world group clipped to that box, which bounds the layer). A pan moves that layer with a CSS transform: what is painted moves
// without being painted again, and the world group keeps the transform it was painted with. Once
// the view settles, the world transform takes the new viewport and the CSS transform goes.
//
// Only pans. A zoom sets the world transform every frame, so it is sharp at every moment; for that
// the layer shrinks to the screen until the view settles, so a zoom frame paints no more than
// before. A pan that runs past the painted margin paints the layer again for where it is, with most
// of the margin ahead of the pan (a "lane"). The nodes in the canvas stay what they are throughout:
// WebKit ties a trackpad gesture to the node under the pointer (#113).
//
// Measured with the #65 prototype in software WebKit: a lane of two screens ahead and a quarter
// screen behind and to the sides cut the median pan frame by about a quarter; larger boxes cost
// more on every repaint, unbounded layers repainted in bands while moving.

import type { Document } from '../model';
import type { Frozen } from '../store';
import { shiftCanvas } from './canvas';
import { h, toDom } from './svg';

type Viewport = Frozen<Document['viewport']>;

/** Px painted past each edge of the screen. */
export interface Margins {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const NONE: Margins = { left: 0, right: 0, top: 0, bottom: 0 };

/** The margins painted while the view is still: half a screen all round. */
export function restMargins(size: { width: number; height: number }): Margins {
  const [x, y] = [Math.round(size.width / 2), Math.round(size.height / 2)];
  return { left: x, right: x, top: y, bottom: y };
}

/**
 * The margins painted for a pan moving the content by (`vx`, `vy`) px a frame: two screens ahead
 * on the axis it moves along, a quarter screen behind and on an axis it does not move along.
 */
export function laneMargins(
  size: { width: number; height: number },
  vx: number,
  vy: number,
): Margins {
  const axis = (v: number, other: number, screen: number): [number, number] => {
    const quarter = Math.round(screen / 4);
    if (v === 0 || Math.abs(v) < Math.abs(other) / 2) return [quarter, quarter];
    // Content moving right brings in what is left of the screen.
    return v > 0 ? [screen * 2, quarter] : [quarter, screen * 2];
  };
  const [left, right] = axis(vx, vy, Math.round(size.width));
  const [top, bottom] = axis(vy, vx, Math.round(size.height));
  return { left, right, top, bottom };
}

/** Whether content moved by (`x`, `y`) px still covers the screen with `margins` painted. */
export function covers(margins: Margins, x: number, y: number): boolean {
  return x <= margins.left && -x <= margins.right && y <= margins.top && -y <= margins.bottom;
}

/** What `PanLayer.show` decided for a frame. */
export interface Shown {
  /** The viewport the world group is drawn for. */
  painted: Viewport;
  /** True when the layer is painted again this frame (not only moved). */
  repaint: boolean;
}

export class PanLayer {
  readonly #svg: SVGSVGElement;
  #size: { width: number; height: number } | null = null;
  #painted: Viewport | null = null;
  #last: Viewport | null = null;
  #margins: Margins = NONE;
  // A zoom in this gesture: the world transform follows every frame until the view settles.
  #direct = false;
  // The rect of the clip around the world: how much of it the layer paints.
  readonly #clip: SVGElement;
  readonly #clipPath: SVGElement;
  readonly #painting: SVGElement;
  readonly #world: SVGElement;

  /**
   * Makes `svg` the layer. `world` (in `svg`) goes into a group clipped to what the layer paints,
   * which bounds the layer: `id` names the clip. Call before any gesture: it moves `world`.
   */
  constructor(svg: SVGSVGElement, world: SVGElement, id: string) {
    this.#svg = svg;
    this.#world = world;
    svg.style.overflow = 'visible';
    svg.style.willChange = 'transform';
    const doc = svg.ownerDocument;
    const clip = toDom(
      h('clipPath', { id, 'data-layer': 'painted-clip' }, [
        h('rect', { x: 0, y: 0, width: '100%', height: '100%' }),
      ]),
      doc,
    );
    const painting = toDom(h('g', { 'data-layer': 'painted', 'clip-path': `url(#${id})` }), doc);
    world.replaceWith(painting);
    painting.appendChild(world);
    svg.insertBefore(clip, painting);
    this.#painting = painting;
    this.#clipPath = clip;
    this.#clip = clip.firstChild as SVGElement;
  }

  /** The canvas size; null (no layout) turns the layer off. Takes effect on the next `show`. */
  setSize(size: { width: number; height: number } | null): void {
    this.#size = size;
    this.#painted = null;
  }

  /**
   * Shows `viewport`. `moving`: a pan or zoom is under way and nothing else changed; otherwise the
   * layer is painted for `viewport` with the margins of a still view.
   */
  show(viewport: Viewport, moving: boolean): Shown {
    const last = this.#last ?? viewport;
    this.#last = viewport;
    const size = this.#size;
    const painted = this.#painted;
    if (!size || !painted || !moving) {
      this.#direct = false;
      return this.#paint(viewport, size ? restMargins(size) : NONE);
    }
    if (this.#direct || viewport.zoom !== painted.zoom) {
      this.#direct = true;
      return this.#paint(viewport, NONE);
    }
    // Whole px, so the compositor does not resample what it moves; the rest of a pixel waits
    // for the view to settle.
    const x = Math.round(viewport.x - painted.x);
    const y = Math.round(viewport.y - painted.y);
    if (covers(this.#margins, x, y)) {
      shiftCanvas(this.#svg, x, y);
      return { painted, repaint: false };
    }
    return this.#paint(viewport, laneMargins(size, viewport.x - last.x, viewport.y - last.y));
  }

  destroy(): void {
    shiftCanvas(this.#svg, 0, 0);
    const style = this.#svg.style;
    style.overflow = '';
    style.willChange = '';
    this.#painting.replaceWith(this.#world);
    this.#clipPath.remove();
  }

  #paint(viewport: Viewport, margins: Margins): Shown {
    const repaint = this.#painted !== viewport;
    this.#painted = viewport;
    this.#margins = margins;
    shiftCanvas(this.#svg, 0, 0);
    const size = this.#size;
    if (size) {
      const { left, right, top, bottom } = margins;
      const box = {
        x: -left,
        y: -top,
        width: size.width + left + right,
        height: size.height + top + bottom,
      };
      for (const [name, value] of Object.entries(box)) {
        if (this.#clip.getAttribute(name) !== String(value)) {
          this.#clip.setAttribute(name, String(value));
        }
      }
    }
    return { painted: viewport, repaint };
  }
}
