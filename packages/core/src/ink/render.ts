// Pen and highlighter strokes as SVG, without a DOM, so the editor, thumbnails and exports draw
// them alike. A pen stroke is one filled path; `auto` ink follows the surface (`--devella-ink`).
// A highlighter stroke is a wide line with flat ends, see-through by its own opacity and with no
// blend mode (spec, "Performa": "Stabilo tanpa blend mode"). Both are drawn at the element's x, y
// with a transform, so moving a stroke reuses its cached path. A stroke still being drawn takes
// the same look from an uncached path (`renderLiveInk`), so the cache keeps finished strokes only.

import type { Palette } from '../color';
import type { HighlightElement, StrokeElement } from '../model/types';
import { h, num, type SvgNode } from '../render/svg';
import { AUTO_FILL } from '../render/text';
import type { Frozen } from '../store';
import { markPath, penOutline, penPath, polygonPath, smoothLine } from './outline';

const at = (el: { x: number; y: number }) =>
  el.x === 0 && el.y === 0 ? undefined : `translate(${num(el.x)} ${num(el.y)})`;

function penNode(el: Frozen<StrokeElement>, palette: Palette, d: string): SvgNode {
  const auto = el.color === 'auto';
  return h('path', {
    'data-ink': 'pen',
    d,
    transform: at(el),
    fill: auto ? undefined : palette.ink(el.color),
    style: auto ? AUTO_FILL : undefined,
  });
}

function markNode(el: Frozen<HighlightElement>, palette: Palette, d: string): SvgNode {
  return h('path', {
    'data-ink': 'highlighter',
    d,
    transform: at(el),
    fill: 'none',
    stroke: palette.fill(el.color),
    'stroke-width': el.size,
    'stroke-linecap': 'butt',
    'stroke-linejoin': 'round',
    opacity: el.opacity,
  });
}

/** A pen stroke: its outline filled with its ink, as `palette` shows it. */
export function renderStroke(el: Frozen<StrokeElement>, _ctx: unknown, palette: Palette): SvgNode {
  return penNode(el, palette, penPath(el.points, el.size));
}

/** A highlighter stroke: a see-through line of its size along its points. */
export function renderHighlight(
  el: Frozen<HighlightElement>,
  _ctx: unknown,
  palette: Palette,
): SvgNode {
  return markNode(el, palette, markPath(el.points));
}

/** A stroke being drawn: as it will look, its pen outline's end still following the pointer. */
export function renderLiveInk(
  el: Frozen<StrokeElement> | Frozen<HighlightElement>,
  palette: Palette,
): SvgNode {
  return el.type === 'stroke'
    ? penNode(el, palette, polygonPath(penOutline(el.points, el.size, false)))
    : markNode(el, palette, smoothLine(el.points));
}
