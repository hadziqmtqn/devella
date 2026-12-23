// The zoom bar's look, from the prototype: a 40 px bar bottom-left with 34 px icon buttons, the
// zoom in the middle, a divider before Canvas background; and the background popover above it.
// `--dv-zoom-lift` raises both above the watermark in a narrow editor (clearance.ts).

export const ZOOM_STYLE = `
.devella-zoom {
  position: absolute; left: calc(12px + var(--dv-inset-left, 0px)); bottom: calc(12px + var(--dv-inset-bottom, 0px) + var(--dv-zoom-lift, 0px)); height: 40px; box-sizing: border-box;
  display: flex; align-items: center; gap: 1px; padding: 3px; border-radius: 12px;
  background: var(--dv-surface); border: 0.5px solid var(--dv-line); box-shadow: var(--dv-shadow);
  color: var(--dv-label); user-select: none; -webkit-user-select: none;
  font: 500 12px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}
.devella-zoom button, .devella-bg button {
  -webkit-tap-highlight-color: transparent; font: inherit; color: inherit; margin: 0; border: 0;
  padding: 0; background: transparent; cursor: default;
}
.devella-zoom-button {
  width: 34px; height: 34px; border-radius: 9px; display: grid; place-items: center; flex: none;
}
.devella-zoom-button:hover, .devella-zoom-label:hover { background: var(--dv-fill); }
.devella-zoom-button[aria-pressed='true'] { color: var(--dv-tint); background: var(--dv-tint-soft); }
.devella-zoom svg, .devella-bg svg {
  width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.6;
  stroke-linecap: round; stroke-linejoin: round; pointer-events: none;
}
.devella-zoom-label {
  min-width: 50px; height: 34px; display: grid; place-items: center; padding: 0 4px;
  box-sizing: border-box; border-radius: 9px; font-variant-numeric: tabular-nums;
}
.devella-zoom-sep { width: 1px; height: 20px; margin: 0 3px; background: var(--dv-line); flex: none; }
.devella-zoom button:focus-visible, .devella-bg button:focus-visible {
  outline: 2px solid var(--dv-sel); outline-offset: 1px;
}
.devella-bg {
  position: absolute; left: calc(12px + var(--dv-inset-left, 0px)); bottom: calc(64px + var(--dv-inset-bottom, 0px) + var(--dv-zoom-lift, 0px)); width: 304px; box-sizing: border-box; z-index: 12;
  padding: 14px 14px 16px; border-radius: 16px; background: var(--dv-surface-solid);
  border: 0.5px solid var(--dv-line); box-shadow: var(--dv-shadow); color: var(--dv-label);
  font: 13px/1.3 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}
.devella-bg[hidden] { display: none; }
.devella-bg-title { display: block; font-weight: 600; margin-bottom: 12px; }
.devella-bg-sub { font-size: 12px; font-weight: 600; color: var(--dv-label-2); margin: 14px 0 8px; }
.devella-bg-tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
.devella-bg-tile { display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 12px; }
.devella-bg-thumb {
  width: 100%; aspect-ratio: 1; border-radius: 10px; box-sizing: border-box;
  border: 0.5px solid var(--dv-line); background-color: var(--bg);
}
.devella-bg-tile[aria-pressed='true'] .devella-bg-thumb { outline: 2px solid var(--dv-sel); outline-offset: 1px; }
.devella-bg-thumb[data-template='lined'] {
  background-image: linear-gradient(var(--ln) 1px, transparent 1px); background-size: 100% 12px;
}
.devella-bg-thumb[data-template='grid'] {
  background-image: linear-gradient(var(--ln) 1px, transparent 1px),
    linear-gradient(90deg, var(--ln) 1px, transparent 1px);
  background-size: 12px 12px;
}
.devella-bg-thumb[data-template='dot'] {
  background-image: radial-gradient(var(--ln) 1.2px, transparent 1.4px); background-size: 12px 12px;
}
.devella-bg-colors { display: flex; flex-wrap: wrap; gap: 8px; }
.devella-bg-swatch {
  width: 26px; height: 26px; border-radius: 50%; box-sizing: border-box;
  border: 0.5px solid var(--dv-line) !important; background: var(--c) !important;
}
/* Laid out from the border box and not repeated: with the default padding-box origin the half
   border leaves a 1 px strip that the repeated tile fills, which squares off the white half. */
.devella-bg-swatch[data-auto] {
  background: linear-gradient(135deg, #ffffff 0 50%, #2b2840 50% 100%) border-box no-repeat
    !important;
}
.devella-bg-swatch[aria-pressed='true'] { outline: 2px solid var(--dv-sel); outline-offset: 2px; }
@media (pointer: coarse) {
  .devella-zoom { height: 46px; }
  .devella-zoom-button, .devella-read-open { width: 40px; height: 40px; }
  .devella-zoom-label { height: 40px; min-width: 54px; }
  .devella-bg { bottom: calc(70px + var(--dv-inset-bottom, 0px) + var(--dv-zoom-lift, 0px)); }
  .devella-bg-swatch { width: 36px; height: 36px; }
}
`;
