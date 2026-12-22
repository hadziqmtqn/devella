// The part of the editor the built-in UI is placed in: the editor's box less the insets kept clear
// at its edges (insets/). Parts placed by CSS use the `--dv-inset-*` properties below; parts placed
// by script use `edgesOf` with bounds read here. The root's padding holds the same insets: it moves
// nothing (everything in the root is absolutely positioned), but it turns the safe areas into px
// that can be read back, and a change of them changes the root's content box, which is what the
// UI's resize observers watch.

import { insetCss, type ResolvedUiInsets, SIDES, type Side } from '../insets';

export type EdgeInsets = Record<Side, number>;

/** The editor's size, and the room kept clear at its edges (none when left out), px. */
export interface Bounds {
  width: number;
  height: number;
  insets?: EdgeInsets;
}

export const BOUNDS_STYLE = `
.devella-ui {
  box-sizing: border-box;
  padding: var(--dv-inset-top, 0px) var(--dv-inset-right, 0px) var(--dv-inset-bottom, 0px) var(--dv-inset-left, 0px);
  --dv-inset-x: calc(var(--dv-inset-left, 0px) + var(--dv-inset-right, 0px));
  --dv-inset-y: calc(var(--dv-inset-top, 0px) + var(--dv-inset-bottom, 0px));
  --dv-center-x: calc(50% + (var(--dv-inset-left, 0px) - var(--dv-inset-right, 0px)) / 2);
}
`;

/** Sets the insets on the UI's root. */
export function applyInsets(root: HTMLElement, insets: ResolvedUiInsets): void {
  for (const side of SIDES) root.style.setProperty(`--dv-inset-${side}`, insetCss(insets, side));
}

/** The insets in use on the UI's root, safe areas counted, px. Forces a style update. */
export function readInsets(root: HTMLElement): EdgeInsets {
  const style = root.ownerDocument.defaultView?.getComputedStyle?.(root);
  const px = (value: string | undefined) => Number.parseFloat(value ?? '') || 0;
  return {
    top: px(style?.paddingTop),
    right: px(style?.paddingRight),
    bottom: px(style?.paddingBottom),
    left: px(style?.paddingLeft),
  };
}

/** The UI root's size and insets. Forces a layout. */
export function readBounds(root: HTMLElement): Bounds {
  const { width, height } = root.getBoundingClientRect?.() ?? { width: 0, height: 0 };
  return { width, height, insets: readInsets(root) };
}

/** Where the room for the UI starts and ends, px from the editor's top-left corner. */
export function edgesOf({ width, height, insets }: Bounds): EdgeInsets {
  return {
    top: insets?.top ?? 0,
    right: width - (insets?.right ?? 0),
    bottom: height - (insets?.bottom ?? 0),
    left: insets?.left ?? 0,
  };
}
