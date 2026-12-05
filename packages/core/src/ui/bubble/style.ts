// The look of the bubble and the strip, from the prototype: a 12 px rounded glass bar of 30 px
// buttons, chips with a small caret, colour dots with a blue ring for the one in use, a red delete
// button, and the open row under a hairline. No backdrop blur: the bubble moves every frame while
// the canvas pans (spec, Performa).

export const BAR_STYLE = `
.devella-bar {
  --dv-sel: #007aff; --dv-sep: rgba(60, 60, 67, 0.18); --dv-hover: rgba(118, 118, 128, 0.12);
  position: absolute; left: 0; top: 0; z-index: 1; box-sizing: border-box;
  display: flex; flex-direction: column; padding: 4px; border-radius: 12px;
  background: rgba(255, 255, 255, 0.94); border: 0.5px solid rgba(0, 0, 0, 0.08);
  box-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.05), 0 12px 32px rgba(28, 25, 48, 0.12),
    0 2px 6px rgba(28, 25, 48, 0.06);
  color: rgba(0, 0, 0, 0.86); white-space: nowrap; user-select: none; -webkit-user-select: none;
  font: 600 12.5px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  animation: devella-bar-in 0.12s ease-out;
}
.devella-bar[hidden] { display: none; }
.devella-bar-main, .devella-bar-row { display: flex; align-items: center; gap: 2px; }
.devella-bar-row {
  flex-wrap: wrap; max-width: 300px; margin-top: 4px; padding-top: 4px;
  border-top: 0.5px solid var(--dv-sep);
}
.devella-bar-row[hidden] { display: none; }
.devella-bar-sep { flex: none; width: 0.5px; height: 18px; margin: 0 3px; background: var(--dv-sep); }
.devella-bb {
  position: relative; flex: none; height: 30px; min-width: 30px; padding: 0 6px; margin: 0;
  box-sizing: border-box; border: 0; border-radius: 8px; background: transparent; color: inherit;
  display: inline-flex; align-items: center; justify-content: center; gap: 4px; font: inherit;
  cursor: default; -webkit-tap-highlight-color: transparent;
}
.devella-bb:hover, .devella-bb[aria-expanded='true'] { background: var(--dv-hover); }
.devella-bb[aria-pressed='true'], .devella-bb[data-on] {
  background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14), 0 0 0 0.5px rgba(0, 0, 0, 0.04);
}
.devella-bb:focus-visible { outline: 2px solid var(--dv-sel); outline-offset: 1px; }
.devella-bb svg {
  width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.6;
  stroke-linecap: round; stroke-linejoin: round; pointer-events: none;
}
.devella-bb-chip { padding: 0 5px 0 6px; }
.devella-bb-caret {
  width: 5px; height: 5px; border-right: 1.4px solid rgba(60, 60, 67, 0.6);
  border-bottom: 1.4px solid rgba(60, 60, 67, 0.6); transform: translateY(-2px) rotate(45deg);
}
.devella-bb-font { font-size: 17px; font-weight: 400; }
.devella-bb-choice .devella-bb-font { font-size: 16px; padding: 0 3px; }
.devella-bb-danger { color: #e5484d; }
.devella-bb-danger:hover { background: rgba(229, 72, 77, 0.14); }
.devella-bb-swatch { min-width: 28px; padding: 0; }
.devella-bb-swatch[aria-pressed='true'] { background: transparent; box-shadow: none; }
.devella-dot {
  display: block; width: 17px; height: 17px; border-radius: 50%; box-sizing: border-box;
  box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.25);
}
.devella-bb-chip .devella-dot { width: 15px; height: 15px; }
.devella-bb[aria-pressed='true'] .devella-dot {
  box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.25), 0 0 0 2px #fff, 0 0 0 3.5px var(--dv-sel);
}
.devella-dot-auto { background: linear-gradient(135deg, #f7f7fa 50%, #2b2840 50%); }
.devella-dot-none {
  background: linear-gradient(135deg, #fff 44%, #ff3b30 44%, #ff3b30 56%, #fff 56%);
}
.devella-dot-pick {
  background: conic-gradient(#ff5f6d, #ffc371, #f9f871, #5de0a5, #4fa3ff, #b57bff, #ff5f6d);
}
.devella-bb-picker input {
  position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0; border: 0;
  opacity: 0; cursor: default;
}
.devella-th { display: block; width: 16px; border-radius: 9px; background: currentColor; }
.devella-bar-field {
  width: 220px; height: 28px; box-sizing: border-box; padding: 0 8px; border-radius: 7px;
  border: 0.5px solid rgba(0, 0, 0, 0.18); background: #fff; color: inherit;
  font: 400 13px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}
.devella-bar-field:focus { outline: 2px solid var(--dv-sel); outline-offset: 0; }
.devella-bar-fieldbox { display: flex; flex-direction: column; gap: 4px; }
.devella-bar-suggest {
  display: flex; flex-direction: column; max-height: 196px; overflow-y: auto;
}
.devella-bar-suggest[hidden] { display: none; }
.devella-bar-option {
  flex: none; height: 28px; padding: 0 8px; margin: 0; border: 0; border-radius: 7px;
  background: transparent; color: inherit; text-align: left; cursor: default;
  font: 400 13px/28px -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  overflow: hidden; text-overflow: ellipsis;
}
.devella-bar-option:hover, .devella-bar-option[aria-selected='true'] { background: var(--dv-hover); }
@keyframes devella-bar-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .devella-bar { animation: none; } }
@media (forced-colors: active) {
  .devella-bb[aria-pressed='true'] { outline: 2px solid Highlight; outline-offset: -2px; }
}
`;
