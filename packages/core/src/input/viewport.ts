// Pan and zoom math. Pure functions, so they run (and are tested) without a DOM.
//
// The world group is drawn as `translate(x y) scale(zoom)`, so
//   screen = world × zoom + (x, y)   and   world = (screen − (x, y)) / zoom.
// Screen points are CSS px from the canvas's top-left corner.

import type { Document } from '../model';
import type { Box, Point } from '../model/geometry';

export type Viewport = Document['viewport'];

export type { Point };

/** 10%. */
export const MIN_ZOOM = 0.1;
/** 400%. */
export const MAX_ZOOM = 4;

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function screenToWorld(viewport: Viewport, point: Point): Point {
  return {
    x: (point.x - viewport.x) / viewport.zoom,
    y: (point.y - viewport.y) / viewport.zoom,
  };
}

export function worldToScreen(viewport: Viewport, point: Point): Point {
  return {
    x: point.x * viewport.zoom + viewport.x,
    y: point.y * viewport.zoom + viewport.y,
  };
}

/** Moves the canvas by (dx, dy) screen px: content follows the pointer. */
export function panBy(viewport: Viewport, dx: number, dy: number): Viewport {
  return { x: viewport.x + dx, y: viewport.y + dy, zoom: viewport.zoom };
}

/** Zooms to `zoom` (clamped to 10–400%) keeping the world point under `at` where it is. */
export function zoomAt(viewport: Viewport, at: Point, zoom: number): Viewport {
  const next = clampZoom(zoom);
  if (next === viewport.zoom) return viewport;
  const world = screenToWorld(viewport, at);
  return { x: at.x - world.x * next, y: at.y - world.y * next, zoom: next };
}

/** The part of the world a `width` × `height` canvas shows. */
export function visibleWorld(viewport: Viewport, width: number, height: number): Box {
  return {
    x: -viewport.x / viewport.zoom,
    y: -viewport.y / viewport.zoom,
    width: width / viewport.zoom,
    height: height / viewport.zoom,
  };
}

/** Room left around what `fitViewport` fits, screen px. */
export const FIT_PADDING = 48;

/**
 * The viewport that shows world box `box` whole, centred on a `width` × `height` canvas with
 * `padding` px around it, zoomed in no further than `maxZoom` (default 100%).
 */
export function fitViewport(
  box: Box,
  width: number,
  height: number,
  padding: number = FIT_PADDING,
  maxZoom = 1,
): Viewport {
  const zoom = clampZoom(
    Math.min(
      maxZoom,
      Math.max(1, width - 2 * padding) / Math.max(1, box.width),
      Math.max(1, height - 2 * padding) / Math.max(1, box.height),
    ),
  );
  return centerViewport(box, width, height, zoom);
}

/**
 * The viewport panned, at the same zoom, so world box `box` is centred on a `width` × `height`
 * canvas; `viewport` itself when the box is already wholly on screen.
 */
export function revealViewport(
  viewport: Viewport,
  box: Box,
  width: number,
  height: number,
): Viewport {
  const s = visibleWorld(viewport, width, height);
  const inside =
    box.x >= s.x &&
    box.y >= s.y &&
    box.x + box.width <= s.x + s.width &&
    box.y + box.height <= s.y + s.height;
  return inside ? viewport : centerViewport(box, width, height, viewport.zoom);
}

/** The viewport at `zoom` that centres world box `box` on a `width` × `height` canvas. */
export function centerViewport(box: Box, width: number, height: number, zoom: number): Viewport {
  return {
    x: width / 2 - (box.x + box.width / 2) * zoom,
    y: height / 2 - (box.y + box.height / 2) * zoom,
    zoom,
  };
}

/** What the input layer needs from a `WheelEvent`. */
export interface WheelInput {
  deltaX: number;
  deltaY: number;
  /** 0 pixels, 1 lines, 2 pages (`WheelEvent.DOM_DELTA_*`). */
  deltaMode: number;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

const LINE_PX = 16;
const PAGE_PX = 400;
// One mouse-wheel notch is about 100 px; capping it keeps a notch at ×1.5 while a trackpad pinch,
// which sends many small deltas, zooms smoothly.
const MAX_ZOOM_DELTA = 40;
const ZOOM_SPEED = 0.01;

/**
 * The viewport after one wheel event at screen point `at`:
 * - Ctrl or Cmd + wheel, and a trackpad pinch (browsers send it as a wheel event with `ctrlKey`),
 *   zoom around the pointer;
 * - otherwise the wheel pans: vertical, horizontal with Shift, both ways on a trackpad.
 */
export function wheelViewport(viewport: Viewport, wheel: WheelInput, at: Point): Viewport {
  const unit = wheel.deltaMode === 1 ? LINE_PX : wheel.deltaMode === 2 ? PAGE_PX : 1;
  let dx = wheel.deltaX * unit;
  let dy = wheel.deltaY * unit;
  if (wheel.ctrlKey || wheel.metaKey) {
    const step = Math.min(MAX_ZOOM_DELTA, Math.max(-MAX_ZOOM_DELTA, dy));
    return zoomAt(viewport, at, viewport.zoom * Math.exp(-step * ZOOM_SPEED));
  }
  // A mouse wheel with Shift: most browsers already turn it sideways, but not all.
  if (wheel.shiftKey && dx === 0) {
    dx = dy;
    dy = 0;
  }
  return panBy(viewport, -dx, -dy);
}
