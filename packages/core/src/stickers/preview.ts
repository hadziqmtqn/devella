// A sticker drawn on its own as an SVG string, for the sticker picker's buttons: a built-in one's
// art, or the blocks and ink of one of the user's own, in their own colours. Pure.

import { payloadBox } from '../clipboard/paste';
import type { ClipboardPayload } from '../clipboard/payload';
import { renderElement } from '../render/scene';
import { h, num, SVG_NS, toSvgString } from '../render/svg';
import { INK, inkStyle } from '../render/text';
import { STICKER_ART } from './art';
import { stickerParts } from './render';

/** Space around a saved sticker's drawing, px of its own size. */
const PAD = 6;

let previews = 0;

/** Built-in sticker `name` as an SVG string, or null for an unknown name. */
export function builtInPreview(name: string): string | null {
  const parts = STICKER_ART[name];
  if (!parts) return null;
  return toSvgString(
    h('svg', { xmlns: SVG_NS, viewBox: '0 0 100 100', 'aria-hidden': 'true' }, stickerParts(parts)),
  );
}

/** One of the user's own stickers as an SVG string, or null when it has nothing to draw. */
export function savedPreview(payload: ClipboardPayload): string | null {
  const box = payloadBox(payload);
  if (!box) return null;
  previews += 1;
  const ctx = { idPrefix: `dvst${previews}` };
  const viewBox = [box.x - PAD, box.y - PAD, box.width + PAD * 2, box.height + PAD * 2]
    .map(num)
    .join(' ');
  return toSvgString(
    h(
      'svg',
      { xmlns: SVG_NS, viewBox, 'aria-hidden': 'true', style: inkStyle(INK.dark) },
      payload.elements.map((el) => renderElement(el, ctx)),
    ),
  );
}
