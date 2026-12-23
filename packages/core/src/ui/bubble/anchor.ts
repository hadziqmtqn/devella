// Keeps the bubble still while the block it belongs to changes. Changing a setting (a font, a
// size, a fill) grows or shrinks the block, and with it the box the bubble is centred on; placed
// afresh each time, the bubble would jump about under the pointer. So after the first placement
// it stays where it is until something else moves it: another selection, a pan or zoom, a resize
// of the editor or of a panel, or the block leaving where it was. Pure.

import { type Box, intersects } from '../../model/geometry';
import { type Bounds, edgesOf } from '../bounds';

/** What the bubble was placed by; it stays put while all of this is the same. */
export interface BubbleAnchor {
  /** The selection, the viewport, the editor, the toolbar line and the panels. */
  readonly key: string;
  /** The selection's box when the bubble was placed. */
  readonly box: Box;
  readonly at: { x: number; y: number };
}

/**
 * The place to keep: `anchor.at` (its x kept inside the editor, in case the bubble grew) while
 * the context is unchanged and the block still overlaps where it was; otherwise null, and the
 * bubble is placed afresh.
 */
export function keepAnchor(
  anchor: BubbleAnchor | null,
  key: string,
  box: Box,
  size: { width: number; height: number },
  host: Pick<Bounds, 'width' | 'insets'>,
  edge: number,
): { x: number; y: number } | null {
  if (!anchor || anchor.key !== key || !intersects(anchor.box, box)) return null;
  const { left, right } = edgesOf({ ...host, height: 0 });
  const x = Math.min(anchor.at.x, right - size.width - edge);
  return { x: Math.max(left + edge, x), y: anchor.at.y };
}
