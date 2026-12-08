// The editor's <svg>: the canvas everything is drawn on, filling its container.

import { SVG_NS } from './svg';

/** Adds the canvas to `container`; `label` is what assistive technology calls it. */
export function mountCanvas(container: HTMLElement, label: string): SVGSVGElement {
  const svg = container.ownerDocument.createElementNS(SVG_NS, 'svg') as SVGSVGElement;
  svg.setAttribute('class', 'devella-canvas');
  svg.setAttribute('role', 'application');
  svg.setAttribute('aria-label', label);
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  // Focusable, so the editor's keys stay with it when a page has more than one.
  svg.setAttribute('tabindex', '0');
  svg.style.display = 'block';
  container.append(svg);
  return svg;
}

/**
 * The canvas size in px, which culling needs; null without layout (Node, a detached container),
 * and then all is drawn.
 */
export function canvasSize(svg: SVGSVGElement): { width: number; height: number } | null {
  if (typeof svg.getBoundingClientRect !== 'function' || !svg.isConnected) return null;
  const { width, height } = svg.getBoundingClientRect();
  return { width, height };
}

/** Calls `onResize` when the canvas changes size. Returns the function that stops watching. */
export function watchSize(svg: SVGSVGElement, onResize: () => void): () => void {
  const Observer = svg.ownerDocument.defaultView?.ResizeObserver;
  if (!Observer) return () => {};
  const observer = new Observer(onResize);
  observer.observe(svg);
  return () => observer.disconnect();
}

// How far the canvas is moved on the compositor while a pan is under way (pan-layer.ts).
const shifts = new WeakMap<Element, { x: number; y: number }>();

/**
 * Moves the canvas by (`x`, `y`) px with a CSS transform: what it painted moves without being
 * painted again. (0, 0) puts it back. `canvasRect` keeps measuring from where it stands.
 */
export function shiftCanvas(svg: SVGSVGElement, x: number, y: number): void {
  const transform = x === 0 && y === 0 ? '' : `translate(${x}px, ${y}px)`;
  if (svg.style.transform !== transform) svg.style.transform = transform;
  if (transform) shifts.set(svg, { x, y });
  else shifts.delete(svg);
}

/**
 * Where the canvas is on the page, for turning a pointer's client position into screen px: its
 * box without the shift of a pan in progress.
 */
export function canvasRect(svg: Element): {
  left: number;
  top: number;
  width: number;
  height: number;
} {
  const { left, top, width, height } = svg.getBoundingClientRect();
  const shift = shifts.get(svg);
  if (!shift) return { left, top, width, height };
  return { left: left - shift.x, top: top - shift.y, width, height };
}
