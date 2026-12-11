// A built-in sticker as SVG, without a DOM, so the editor, the sticker picker and every export
// draw it alike: its art (art.ts) stretched from the 100 × 100 box to the element's size and
// turned around its centre. A sticker always shows its own colours, on any paper or canvas.

import type { StickerElement } from '../model/types';
import { h, num, type SvgNode } from '../render/svg';
import type { Frozen } from '../store';
import { STICKER_ART, type StickerPart } from './art';

/** The art's paths, in the 100 × 100 box. */
export function stickerParts(parts: readonly StickerPart[]): SvgNode[] {
  return parts.map((part) =>
    h('path', {
      d: part.d,
      fill: part.fill ?? 'none',
      stroke: part.stroke,
      'stroke-width': part.stroke ? (part.strokeWidth ?? 3) : undefined,
      'stroke-linecap': part.stroke ? 'round' : undefined,
      'stroke-linejoin': part.stroke ? 'round' : undefined,
    }),
  );
}

/** A built-in sticker, or null for a name this build does not have (drawn as a placeholder). */
export function renderSticker(el: Frozen<StickerElement>): SvgNode | null {
  const parts = STICKER_ART[el.name];
  if (!parts) return null;
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  const turn = el.rotation ? `rotate(${num(el.rotation)} ${num(cx)} ${num(cy)}) ` : '';
  return h(
    'g',
    {
      'data-sticker': el.name,
      transform: `${turn}translate(${num(el.x)} ${num(el.y)}) scale(${num(el.width / 100)} ${num(el.height / 100)})`,
    },
    stickerParts(parts),
  );
}
