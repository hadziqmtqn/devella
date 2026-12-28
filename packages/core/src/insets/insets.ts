// The room kept clear at the editor's edges for something drawn over it there: a host's own bar
// (Obsidian's floating navbar), or the system's (the home indicator, a gesture bar). The built-in
// UI and the watermark move in by it; the canvas still fills the editor. Pure.

/** Room at the editor's edges, CSS px. An edge left out is 0. */
export interface UiInsets {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
  /**
   * Adds the system's safe areas (`env(safe-area-inset-*)`) to each edge. Default true. They are 0
   * unless the page asks to be drawn under the system's bars (`viewport-fit=cover`). Set it to
   * false when the insets already count them, or when the editor does not reach the screen's edges.
   */
  safeArea?: boolean;
}

export const SIDES = ['top', 'right', 'bottom', 'left'] as const;
export type Side = (typeof SIDES)[number];

/** Room at each edge as it comes out on screen, px, safe areas counted. */
export type EdgeInsets = Record<Side, number>;

/** Insets with every edge filled in. */
export type ResolvedUiInsets = Required<UiInsets>;

/** `insets` with the missing edges filled in; an edge that is not a positive number is 0. */
export function resolveInsets(insets: UiInsets | null | undefined): ResolvedUiInsets {
  const px = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
  return {
    top: px(insets?.top),
    right: px(insets?.right),
    bottom: px(insets?.bottom),
    left: px(insets?.left),
    safeArea: insets?.safeArea !== false,
  };
}

/** The CSS length of one edge's inset, for use inside `calc()` too. */
export function insetCss(insets: ResolvedUiInsets, side: Side): string {
  const px = `${insets[side]}px`;
  return insets.safeArea ? `calc(${px} + env(safe-area-inset-${side}, 0px))` : px;
}
