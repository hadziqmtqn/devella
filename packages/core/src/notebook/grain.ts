// The Grain texture: fine paper speckle over a page, the cover included. One noise tile, made in
// code from a fixed seed, filled over the page as a pattern. The tile is the same picture on
// screen and in every export, and it is drawn once with the page: panning and zooming only move
// it, so a grainy page costs no more per frame than a dotted one.
//
// The spec draws grain with an SVG feTurbulence filter on screen and a canvas noise tile in
// exports. One tile for both keeps the two pictures equal and keeps filters off the pan and zoom
// path (filters are redrawn on every zoom step, WebKit's worst case).

import type { Sheet } from '../model';
import type { RenderContext } from '../render/scene';
import { h, type SvgNode } from '../render/svg';
import type { Frozen } from '../store';
import { greyAlphaPng, pngDataUrl } from './png';

/** The tile's side, px. */
export const GRAIN_TILE = 128;
/** Strongest speckle, as alpha (0–255): faint on every paper colour. */
const MAX_ALPHA = 28;
const SEED = 0x5eed;

// mulberry32: small, fast and the same everywhere.
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * The tile's pixels, grey and alpha: dark and light specks, so the grain shows on white paper
 * and on a dark cover alike. Mostly faint, a few stronger.
 */
export function grainPixels(size: number = GRAIN_TILE, seed: number = SEED): Uint8Array {
  const next = random(seed);
  const pixels = new Uint8Array(size * size * 2);
  for (let i = 0; i < size * size; i += 1) {
    const dark = next() < 0.62;
    const strength = next() ** 2.2;
    pixels[i * 2] = dark ? 0 : 255;
    pixels[i * 2 + 1] = Math.round(strength * (dark ? MAX_ALPHA : MAX_ALPHA * 0.7));
  }
  return pixels;
}

let tile: string | null = null;

/** The grain tile as a PNG data URL, made once. */
export function grainTile(): string {
  tile ??= pngDataUrl(greyAlphaPng(GRAIN_TILE, GRAIN_TILE, grainPixels()));
  return tile;
}

/** The id of a sheet's grain pattern. */
export const grainId = (idPrefix: string, sheetId: string): string =>
  `${idPrefix}-grain-${sheetId}`;

/** A sheet's grain over its paper, in its own coordinates; null when the page is Smooth. */
export function renderGrain(sheet: Frozen<Sheet>, ctx: RenderContext): SvgNode | null {
  if (sheet.paper.texture !== 'grain') return null;
  const id = grainId(ctx.idPrefix, sheet.id);
  return h('g', { class: 'paper-grain', 'pointer-events': 'none' }, [
    h('pattern', { id, width: GRAIN_TILE, height: GRAIN_TILE, patternUnits: 'userSpaceOnUse' }, [
      h('image', { href: grainTile(), width: GRAIN_TILE, height: GRAIN_TILE }),
    ]),
    h('rect', { width: sheet.width, height: sheet.height, fill: `url(#${id})` }),
  ]);
}
