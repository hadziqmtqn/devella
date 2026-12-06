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
