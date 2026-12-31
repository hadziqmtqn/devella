// An image block as SVG: the picture as an `<image>` (an SVG file too: it is never put into the
// DOM, so nothing in it runs), stretched to the block; a tint as a filter that paints the
// picture's shape in one colour; the caption under it; and while the file is loading or not at
// hand, a dashed placeholder that says so. Turned around the block's centre.

import { AS_CHOSEN, type Palette } from '../color';
import type { ImageElement } from '../model';
import { centerOf, rotationOf } from '../model/geometry';
import type { RenderContext } from '../render/scene';
import { h, num, type SvgNode } from '../render/svg';
import { INK, shownStyle, textNode } from '../render/text';
import type { Frozen } from '../store';
import { UI_FONT } from '../text/measure';
import { captionLayout, imageBox, pictureBox } from './layout';

const PLACEHOLDER_INK = 'rgba(120, 120, 128, 0.9)';

/** The id of the filter that tints picture `id`. */
export function tintFilterId(idPrefix: string, id: string): string {
  return `${idPrefix}-tint-${id}`;
}

export function renderImage(
  el: Frozen<ImageElement>,
  ctx: RenderContext,
  palette: Palette = AS_CHOSEN,
): SvgNode {
  const box = pictureBox(el);
  const href = ctx.images ? ctx.images.href(el.assetId) : null;
  const nodes: SvgNode[] = [];
  if (href) {
    const filter = el.tint ? tintFilterId(ctx.idPrefix, el.id) : undefined;
    if (filter && el.tint) {
      nodes.push(tintFilter(filter, el.tint === 'auto' ? null : palette.ink(el.tint)));
    }
    nodes.push(
      h('image', {
        'data-image': el.assetId,
        href,
        ...box,
        preserveAspectRatio: 'none',
        filter: filter && `url(#${filter})`,
      }),
    );
  } else {
    // Words only where pictures can load: thumbnails draw without files, and say nothing.
    const t = ctx.images ? ctx.t : undefined;
    let text = t?.('image.loading');
    if (href === null) {
      text = ctx.images?.elsewhere?.(el.assetId) ? t?.('image.unavailable') : t?.('image.missing');
    }
    nodes.push(placeholder(box, text ?? '', href === null ? 'missing' : 'loading'));
  }
  if (el.caption) {
    const caption = captionLayout(el);
    nodes.push(textNode(caption.layout, shownStyle(caption.style, palette), caption.box));
  }
  const rotation = rotationOf(el);
  const c = centerOf(imageBox(el));
  const transform = rotation ? `rotate(${num(rotation)} ${num(c.x)} ${num(c.y)})` : undefined;
  return h('g', { transform }, nodes);
}

// Paints everything the picture covers in `color`, keeping its edges' softness; null is the
// automatic ink of the surface under it (`--devella-ink`, as text has).
function tintFilter(id: string, color: string | null): SvgNode {
  const flood =
    color === null
      ? { style: `flood-color:var(--devella-ink,${INK.dark})` }
      : { 'flood-color': color };
  return h('filter', { id, 'color-interpolation-filters': 'sRGB' }, [
    h('feFlood', flood),
    h('feComposite', { in2: 'SourceAlpha', operator: 'in' }),
  ]);
}

function placeholder(
  box: { x: number; y: number; width: number; height: number },
  text: string,
  state: 'loading' | 'missing',
): SvgNode {
  const size = Math.min(15, Math.max(9, Math.min(box.width, box.height) / 9));
  return h('g', { 'data-image-placeholder': state }, [
    h('rect', {
      ...box,
      rx: 6,
      fill: 'rgba(120, 120, 128, 0.1)',
      stroke: 'rgba(120, 120, 128, 0.45)',
      'stroke-width': 1,
      'stroke-dasharray': '6 5',
    }),
    text
      ? h(
          'text',
          {
            x: box.x + box.width / 2,
            y: box.y + box.height / 2,
            'text-anchor': 'middle',
            'dominant-baseline': 'central',
            'font-family': UI_FONT,
            'font-size': size,
            fill: PLACEHOLDER_INK,
          },
          [text],
        )
      : null,
  ]);
}
