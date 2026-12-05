// The preview of text on the rules, drawn in the overlay: while the text tool is over ruled paper,
// a thin blue line on the rule the text will sit on and a blinking caret where it starts; while a
// text box is moved, the line under its first baseline. World coordinates, sizes divided by the
// zoom so they keep their screen size.

import { h, num, type SvgNode } from '../render/svg';
import type { RuledArea } from './rules';

const SELECT = '#007aff';

/** A rule to show: from `x` to `x2` at `y` (world), with a caret `size` px tall at `x`. */
export interface RulePreview {
  x: number;
  x2: number;
  y: number;
  size: number;
  /** The blinking caret where typing will start (the text tool). */
  caret?: boolean;
}

/**
 * The preview of writing at `x` on rule `y` of `area` in text `size` px tall: the line runs a
 * little way along (at least 160 px, about nine letters), never past the sheet's edge.
 */
export function rulePreview(
  area: RuledArea,
  x: number,
  y: number,
  size: number,
  caret: boolean,
): RulePreview {
  return { x, x2: Math.max(x, Math.min(area.right, x + Math.max(160, size * 9))), y, size, caret };
}

/** The preview's nodes at `zoom`. */
export function rulePreviewNodes(preview: RulePreview, zoom: number): SvgNode[] {
  const { x, x2, y, size } = preview;
  const nodes: SvgNode[] = [
    h('path', {
      'data-rule-preview': '',
      d: `M${num(x)} ${num(y)}H${num(x2)}`,
      fill: 'none',
      stroke: SELECT,
      'stroke-opacity': 0.45,
      'stroke-width': num(2 / zoom),
      'stroke-linecap': 'round',
      'pointer-events': 'none',
    }),
  ];
  if (preview.caret) {
    const cx = x + 1 / zoom;
    nodes.push(
      h(
        'path',
        {
          'data-rule-caret': '',
          d: `M${num(cx)} ${num(y - size * 0.82)}V${num(y + size * 0.1)}`,
          fill: 'none',
          stroke: SELECT,
          'stroke-width': num(1.6 / zoom),
          'stroke-linecap': 'round',
          'pointer-events': 'none',
        },
        [
          h('animate', {
            attributeName: 'opacity',
            values: '1;0',
            dur: '1.05s',
            calcMode: 'discrete',
            repeatCount: 'indefinite',
          }),
        ],
      ),
    );
  }
  return nodes;
}
