// The world group: everything in world units, under the one transform pan and zoom set. Its
// layers, bottom to top.

import { h, toDom } from './svg';

export interface WorldLayers {
  world: SVGGElement;
  /** The desk's Grid, Lined or Dotted pattern, in world space (desk-lines.ts). */
  deskLines: SVGElement;
  sheets: SVGElement;
  loose: SVGElement;
  /** What is being drawn, so the rest is not redrawn every frame. */
  active: SVGGElement;
  /** Selection outlines, handles and guides. */
  overlay: SVGGElement;
}

/** Adds the world group, with its layers, at the end of `svg`. */
export function mountWorld(svg: SVGSVGElement): WorldLayers {
  const names = ['desk-lines', 'sheets', 'loose', 'active', 'overlay'];
  const layers = names.map((name) => h('g', { 'data-layer': name }));
  const world = toDom(h('g', { 'data-layer': 'world' }, layers), svg.ownerDocument) as SVGGElement;
  svg.appendChild(world);
  const [deskLines, sheets, loose, active, overlay] = Array.from(world.childNodes) as SVGElement[];
  return {
    world,
    deskLines: deskLines as SVGElement,
    sheets: sheets as SVGElement,
    loose: loose as SVGElement,
    active: active as SVGGElement,
    overlay: overlay as SVGGElement,
  };
}
