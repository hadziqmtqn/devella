// Lays the typing surface (the textarea, or the rich text surface) exactly over a block's text:
// its place on screen at the zoom, font, size, line height, alignment, ink and turn.

import { toneOfColor } from '../color';
import type { Document, Element } from '../model';
import { centerOf, localBox, rotationOf } from '../model/geometry';
import { sheetOrigins } from '../pages';
import { TEXT_LIGATURES } from '../render/text';
import type { Frozen } from '../store';
import type { EditFrame } from './edit-target';
import { fontFamily } from './measure';

/** Places `node` over `frame` of block `el` in `doc` at its viewport, in `color`. */
export function placeOver(
  node: HTMLElement,
  frame: EditFrame,
  el: Frozen<Element>,
  doc: Frozen<Document>,
  color: string,
): void {
  const { x: left, y: top, width, style, wrap } = frame;
  const box = localBox(el);
  const { x: vx, y: vy, zoom } = doc.viewport;
  const origin = el.parentId === null ? undefined : sheetOrigins(doc).get(el.parentId);
  const ox = origin?.x ?? 0;
  const oy = origin?.y ?? 0;
  const sx = (ox + left) * zoom + vx;
  const sy = (oy + top) * zoom + vy;
  const s = node.style;
  s.left = `${sx}px`;
  s.top = `${sy}px`;
  s.width = `${Math.max(1, width * zoom)}px`;
  s.font = `${style.fontSize * zoom}px ${fontFamily(style.font)}`;
  // After `font`, which resets it: as the canvas draws the text (TEXT_LIGATURES in render/text.ts).
  s.fontVariantLigatures = TEXT_LIGATURES;
  s.setProperty?.('--devella-zoom', String(zoom));
  s.lineHeight = String(style.lineHeight);
  s.textAlign = style.align;
  s.whiteSpace = wrap ? 'pre-wrap' : 'pre';
  s.color = color;
  // The scheme of what the ink is on, and only that: a browser that darkens pages by itself
  // (Android's dark mode) would turn dark ink light on the paper.
  s.colorScheme = toneOfColor(color) === 'dark' ? 'only light' : 'only dark';
  // Turned with the block, around the block's centre.
  const rotation = rotationOf(el);
  const c = centerOf(box);
  s.transformOrigin = `${(ox + c.x) * zoom + vx - sx}px ${(oy + c.y) * zoom + vy - sy}px`;
  s.transform = rotation ? `rotate(${rotation}deg)` : '';
  s.height = '0px';
  s.height = `${node.scrollHeight ?? 0}px`;
}
