// Reading mode's look, from the prototype: the book button in the zoom bar, and a bar at the
// bottom centre with Previous, the page's name and number, Next, and Done. While reading, the
// rest of the built-in UI is hidden, except for a short message, such as about a file that was
// still being saved; the watermark is the editor's, outside it, and stays. In a narrow editor
// `--dv-bar-lift` raises the bar above it (../clearance.ts); in a low, wide one the bar stands at the
// side (side.ts).

import { READING_SIDE_STYLE } from './side';

/** Always in the UI's stylesheet: whatever parts are shown, they hide while reading. */
export const READING_CHROME_STYLE = `
.devella-ui[data-reading] > :not(.devella-read):not(.devella-toast):not(.devella-opening):not(style) {
  display: none !important;
}
`;

/** The bar's distance from the bottom edge, px, before insets and the lift. */
export const READING_BAR_BOTTOM = 18;
/** The widest a page's name gets in the bar before it is cut off, and the room at its sides, px. */
export const NAME_MAX = 180;
export const NAME_PADDING = 6;
/** The room the bar has for a name however short, where the editor is wide enough, px. */
const NAME_ROOM = 120;

export const READING_STYLE: string = `
.devella-read-open, .devella-read button {
  -webkit-tap-highlight-color: transparent; font: inherit; color: inherit; margin: 0; border: 0;
  padding: 0; display: grid; place-items: center; background: transparent; cursor: default;
  flex: none; transition: background-color 0.15s ease, transform 0.12s ease;
}
.devella-read-open { width: 34px; height: 34px; border-radius: 9px; }
.devella-read-open:hover:not(:disabled), .devella-read button:hover:not(:disabled) {
  background: var(--dv-fill);
}
.devella-read-open:active:not(:disabled), .devella-read button:active:not(:disabled) {
  transform: scale(0.92);
}
.devella-read-open:disabled, .devella-read button:disabled { opacity: 0.3; }
.devella-read-open:focus-visible, .devella-read button:focus-visible {
  outline: 2px solid var(--dv-sel); outline-offset: -2px;
}
.devella-read-open svg, .devella-read svg {
  width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.6;
  stroke-linecap: round; stroke-linejoin: round; pointer-events: none;
}
.devella-read {
  position: absolute; left: var(--dv-center-x, 50%); bottom: calc(${READING_BAR_BOTTOM}px + var(--dv-inset-bottom, 0px) + var(--dv-bar-lift, 0px)); transform: translateX(-50%); z-index: 2;
  display: flex; align-items: center; gap: 4px; padding: 4px 6px; box-sizing: border-box;
  max-width: calc(100% - 16px - var(--dv-inset-x, 0px)); border-radius: 14px; background: var(--dv-surface);
  border: 0.5px solid var(--dv-line); box-shadow: var(--dv-shadow); color: var(--dv-label);
  user-select: none; -webkit-user-select: none;
  font: 13px/1.15 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}
.devella-read[hidden] { display: none; }
.devella-read button[data-read-turn] { width: 38px; height: 38px; border-radius: 10px; }
/* The page's name and number. In a bar with no room for all its parts this one gives way, never the
   buttons. A min-width would hold it open, so the name's room is only asked for, by the ::before,
   which has no height. */
.devella-read-info { padding: 0 ${NAME_PADDING}px; overflow: hidden; }
.devella-read-info::before { content: ''; display: block; width: ${NAME_ROOM}px; }
/* A box of its own: as a grid, the one above would not get narrower than its ::before. */
.devella-read-text {
  display: grid; grid-template-columns: minmax(0, 1fr); justify-items: center;
  max-width: ${NAME_MAX}px; margin: 0 auto;
}
.devella-read-name, .devella-read-position {
  max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.devella-read-name { font-weight: 600; }
.devella-read-position {
  font-size: 11px; color: var(--dv-label-2); font-variant-numeric: tabular-nums;
}
.devella-read-sep { flex: none; width: 1px; height: 22px; margin: 0 5px; background: var(--dv-sep); }
.devella-read button[data-read-done] {
  height: 32px; padding: 0 12px; border-radius: 9px; font-weight: 500;
  background: var(--dv-fill); white-space: nowrap;
}
.devella-read button[data-read-done]:hover { background: var(--dv-fill-2); }
${READING_SIDE_STYLE}`;
