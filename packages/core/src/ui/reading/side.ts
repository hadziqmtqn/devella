// In a low, wide editor (a phone held sideways) reading mode's bar stands upright at the left edge.
// At the bottom it would take the height the page needs most, while the sides are empty. The
// watermark is at the bottom right, so the left edge is free.

/** Lower than this between the insets, px, the bar leaves the bottom edge. */
const LOW = 440;
/** The bar's height standing up, with some room above and below, px: with less it stays down. */
const NEEDED = 184;
/**
 * How much wider than high the room is at least. In a squarer one pages up to 16:9 would be shown
 * smaller beside the bar than above it (still wider ones are, on the smallest phones), and in a
 * small one the bar would reach the watermark.
 */
const WIDE = 1.7;
/** Room between the bar and the edge, and between the bar and the page, px. */
export const SIDE_GAP = 12;

/** Whether the bar stands at the side, by the room between the insets, px. */
export function standsAtSide({ width, height }: { width: number; height: number }): boolean {
  return height >= NEEDED && height < LOW && width >= WIDE * height;
}

export const READING_SIDE_STYLE: string = `
.devella-read[data-side] {
  left: calc(${SIDE_GAP}px + var(--dv-inset-left, 0px)); bottom: auto;
  top: var(--dv-center-y, 50%);
  transform: translateY(-50%); flex-direction: column; gap: 2px; padding: 4px; max-width: none;
}
.devella-read[data-side] .devella-read-info { padding: 3px 0; }
.devella-read[data-side] .devella-read-info::before { width: 44px; }
/* Too wide for a standing bar; screen readers still read it. */
.devella-read[data-side] .devella-read-name {
  position: absolute; width: 1px; height: 1px; clip-path: inset(50%);
}
.devella-read[data-side] .devella-read-sep { width: 22px; height: 1px; margin: 3px 0; }
/* One above the other, the arrows point up and down. */
.devella-read[data-side] button[data-read-turn] svg { transform: rotate(90deg); }
`;
