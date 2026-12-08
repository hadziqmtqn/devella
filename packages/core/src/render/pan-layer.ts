// Panning through the browser's compositor (#65). The canvas `<svg>` is its own compositing layer
// (`will-change: transform`), painted a quarter screen past the screen on every side while the
// view is still (`overflow: visible`, bounded by a `clip-path`). A pan within that margin moves the
// layer with a CSS transform: what is painted moves without being painted again, and the world
// group keeps the transform it was painted with. Once the view settles, the world transform takes
// the new viewport and the CSS transform goes.
//
// A pan that runs past the margin, and any zoom, set the world transform every frame until the
// view settles, as without the layer, and the layer shrinks to the screen meanwhile, so such a
// frame paints no more than before. A zoom is so sharp at every moment. The nodes in the canvas
// stay what they are throughout: WebKit ties a trackpad gesture to the node under the pointer
// (#113).
//
// Why not paint further ahead when a pan runs past the margin: software WebKit (the CI runners)
// paints all of a layer at once. Painted again with a lane of one or two screens ahead of the pan,
// the median pan frame came down to the blank-page control, but each repaint took 110-200 ms in
// one frame, twice main's slowest frames (#65; CI runs 48024005364, 48026556376, 48028578721,
// 48031068042, bounding the layer with a CSS clip-path, an SVG clip or a nested <svg>).

import type { Document } from '../model';
import type { Frozen } from '../store';
import { shiftCanvas } from './canvas';

type Viewport = Frozen<Document['viewport']>;

/** Px painted past each edge of the screen. */
export interface Margins {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const NONE: Margins = { left: 0, right: 0, top: 0, bottom: 0 };

/** The margins painted while the view is still: a quarter screen all round. */
export function restMargins(size: { width: number; height: number }): Margins {
  const [x, y] = [Math.round(size.width / 4), Math.round(size.height / 4)];
  return { left: x, right: x, top: y, bottom: y };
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
  #margins: Margins = NONE;
  // A zoom, or a pan past the margin, in this gesture: the world transform follows every frame
  // until the view settles.
  #direct = false;
  #clip = '';

  // DIAGNOSTIC (#137): variant picked by the perf diagnostic spec. Reverted before review.
  readonly #variant: string;

  constructor(svg: SVGSVGElement) {
    this.#svg = svg;
    this.#variant = (globalThis as { __panVariant?: string }).__panVariant ?? 'cur';
    const v = this.#variant;
    if (v === 'cur' || v === 'nowc') svg.style.overflow = 'visible';
    if (v === 'cur' || v === 'noclip') svg.style.willChange = 'transform';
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
    const size = this.#size;
    const painted = this.#painted;
    if (!size || !painted || !moving) {
      this.#direct = false;
      const rest = this.#variant === 'cur' || this.#variant === 'nowc';
      return this.#paint(viewport, size && rest ? restMargins(size) : NONE);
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
    // Past the margin: drawn where the view is, every frame, until it settles.
    this.#direct = true;
    return this.#paint(viewport, NONE);
  }

  destroy(): void {
    shiftCanvas(this.#svg, 0, 0);
    const style = this.#svg.style;
    style.overflow = '';
    style.willChange = '';
    style.clipPath = '';
  }

  #paint(viewport: Viewport, margins: Margins): Shown {
    const repaint = this.#painted !== viewport;
    this.#painted = viewport;
    this.#margins = margins;
    shiftCanvas(this.#svg, 0, 0);
    const { left, right, top, bottom } = margins;
    const clip = `inset(${-top}px ${-right}px ${-bottom}px ${-left}px)`;
    if (clip !== this.#clip && (this.#variant === 'cur' || this.#variant === 'nowc')) {
      this.#clip = clip;
      this.#svg.style.clipPath = clip;
    }
    return { painted: viewport, repaint };
  }
}
