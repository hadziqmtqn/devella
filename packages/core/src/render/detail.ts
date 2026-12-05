// How much detail the editor draws hand-drawn outlines with, by zoom. Sketchnote ink (sketch/ink.ts)
// is filled pen strokes of a few hundred points each; zoomed out, hundreds of them are on screen
// at once, each only a pixel or so wide, and rasterising them costs browsers without a GPU (Firefox
// on the Linux CI runners) whole frames while panning (#92). Below about half size the ink's taper
// can't be seen anyway, so there hand-drawn outlines are drawn as the plain wobbly stroke the ink
// follows, without shading. Exports always draw full detail.

import type { Element } from '../model';
import type { Frozen } from '../store';

/** `full`: as designed. `low`: hand-drawn outlines as plain strokes, without shading. */
export type Detail = 'full' | 'low';

/** Zoomed out below this, the editor draws low detail. */
export const LOW_DETAIL_BELOW = 0.45;
/** Zoomed back in past this, full detail again (the gap keeps a zoom near the line from flipping). */
export const FULL_DETAIL_FROM = 0.55;

/** The detail to draw at `zoom`, given the detail drawn now. */
export function detailFor(zoom: number, current: Detail): Detail {
  if (current === 'full') return zoom < LOW_DETAIL_BELOW ? 'low' : 'full';
  return zoom >= FULL_DETAIL_FROM ? 'full' : 'low';
}

/** Whether `el` is drawn differently in low detail (it has a hand-drawn outline). */
export function dependsOnDetail(el: Frozen<Element>): boolean {
  return (el.type === 'shape' || el.type === 'table') && el.strokeStyle === 'hand';
}

/**
 * Whether `el` is drawn differently while the view moves: natural handwriting, whose turned
 * letters are drawn upright then (motion.ts).
 */
export function dependsOnMotion(el: Frozen<Element>): boolean {
  return (el.type === 'text' || el.type === 'note') && el.style.natural === true;
}
