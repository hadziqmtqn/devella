// The toolbar's look, from the prototype: a 46 px glass bar of 38 px buttons, pink for the tool
// in use, a small corner triangle on group buttons, menus that fade in. At the "bottom" size it
// spans the bottom edge above the zoom bar and the watermark (both stay where they are) and
// scrolls sideways when it does not fit. No backdrop blur on the bar: it would be recomputed every
// frame while the canvas pans under it (spec, Performa). Menus close when the canvas pans, so
// they may blur.

export const TOOLBAR_STYLE = `
.devella-toolbar {
  --dv-tint: #e0457b; --dv-tint-soft: rgba(224, 69, 123, 0.13);
  --dv-fill: rgba(118, 118, 128, 0.12); --dv-label: rgba(0, 0, 0, 0.86);
  position: absolute; top: 12px; left: 50%; transform: translateX(-50%);
  height: 46px; box-sizing: border-box; display: flex; align-items: center; gap: 2px;
  padding: 4px; border-radius: 14px; max-width: calc(100% - 24px);
  background: rgba(255, 255, 255, 0.9); border: 0.5px solid rgba(0, 0, 0, 0.08);
  box-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.05), 0 12px 32px rgba(28, 25, 48, 0.12),
    0 2px 6px rgba(28, 25, 48, 0.06);
  color: var(--dv-label); user-select: none; -webkit-user-select: none;
  scrollbar-width: none;
}
.devella-toolbar::-webkit-scrollbar { display: none; }
.devella-toolbar[data-size='bottom'] {
  top: auto; bottom: 60px; left: 12px; right: 12px; transform: none; max-width: none;
  overflow-x: auto; overflow-y: hidden; justify-content: safe center;
}
.devella-tool, .devella-tool-menu-item {
  -webkit-tap-highlight-color: transparent; font: inherit; color: inherit; margin: 0;
}
.devella-tool {
  position: relative; flex: none; width: 38px; height: 38px; padding: 0; border: 0;
  border-radius: 10px; background: transparent; display: grid; place-items: center;
  cursor: default; transition: background-color 0.15s ease, color 0.15s ease, transform 0.12s ease;
}
.devella-tool:hover { background: var(--dv-fill); }
.devella-tool:active { transform: scale(0.92); }
.devella-tool[aria-pressed='true'], .devella-tool[aria-checked='true'] {
  background: var(--dv-tint-soft); color: var(--dv-tint);
}
.devella-tool[aria-disabled='true'] { opacity: 0.35; }
.devella-tool[aria-disabled='true']:hover { background: transparent; }
.devella-tool[aria-disabled='true']:active { transform: none; }
.devella-tool svg, .devella-tool-menu-item svg {
  fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round;
  stroke-linejoin: round; pointer-events: none;
}
.devella-tool svg { width: 22px; height: 22px; }
.devella-tool-caret {
  position: absolute; right: 5px; bottom: 5px; width: 0; height: 0; pointer-events: none;
  border-left: 4px solid transparent; border-bottom: 4px solid currentColor; opacity: 0.5;
}
.devella-toolbar-sep {
  flex: none; width: 1px; height: 22px; margin: 0 5px; background: rgba(60, 60, 67, 0.18);
}
.devella-toolbar [data-folds] { display: grid; }
.devella-toolbar[data-grouped] [data-folds], .devella-toolbar [data-grouped-only] { display: none; }
.devella-toolbar[data-grouped] [data-grouped-only] { display: grid; }
.devella-toolbar[data-grouped] [data-replaced] { display: none; }
.devella-tool:focus-visible, .devella-tool-menu-item:focus-visible {
  outline: 2px solid #007aff; outline-offset: 2px;
}
.devella-tool-menu {
  --dv-tint: #e0457b; --dv-tint-soft: rgba(224, 69, 123, 0.13);
  --dv-fill: rgba(118, 118, 128, 0.12);
  position: absolute; left: 0; top: 0; z-index: 2; box-sizing: border-box;
  background: rgba(255, 255, 255, 0.82);
  -webkit-backdrop-filter: saturate(180%) blur(22px); backdrop-filter: saturate(180%) blur(22px);
  border: 0.5px solid rgba(0, 0, 0, 0.08);
  box-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.05), 0 12px 32px rgba(28, 25, 48, 0.12),
    0 2px 6px rgba(28, 25, 48, 0.06);
  color: rgba(0, 0, 0, 0.86); user-select: none; -webkit-user-select: none;
  animation: devella-tool-menu-in 0.12s ease-out;
}
.devella-tool-menu-row { display: flex; gap: 2px; padding: 4px; border-radius: 12px; }
.devella-tool-menu-list {
  display: grid; gap: 2px; padding: 6px; min-width: 210px; border-radius: 14px;
}
.devella-tool-menu-item {
  display: flex; align-items: center; gap: 10px; border: 0; border-radius: 9px;
  background: transparent; padding: 7px 10px; cursor: default; text-align: left;
  font: 500 13.5px/1.2 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}
.devella-tool-menu-item:hover, .devella-tool-menu-item:focus-visible {
  background: var(--dv-fill); outline: none;
}
.devella-tool-menu-item[aria-disabled='true'] { color: rgba(0, 0, 0, 0.36); }
.devella-tool-menu-item[aria-disabled='true']:hover { background: transparent; }
.devella-tool-menu-item svg { width: 20px; height: 20px; flex: none; }
.devella-tool-menu-label { flex: 1; }
.devella-tool-menu-note { font-size: 11px; font-weight: 400; }
.devella-tool-menu-item kbd {
  font: 500 11px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  color: rgba(60, 60, 67, 0.64); background: var(--dv-fill); padding: 3px 6px; border-radius: 5px;
}
.devella-tooltip {
  position: absolute; z-index: 3; pointer-events: none; display: flex; align-items: center;
  gap: 8px; padding: 5px 9px; border-radius: 7px; background: rgba(28, 28, 30, 0.92);
  color: #fff; white-space: nowrap; box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18);
  font: 500 12px/1.2 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}
.devella-tooltip[hidden] { display: none; }
.devella-tooltip kbd {
  font: inherit; font-size: 11px; color: rgba(255, 255, 255, 0.72); padding: 2px 5px;
  border: 0.5px solid rgba(255, 255, 255, 0.28); border-radius: 4px;
}
@keyframes devella-tool-menu-in { from { opacity: 0; transform: scale(0.97); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) {
  .devella-tool { transition: none; }
  .devella-tool:active { transform: none; }
  .devella-tool-menu { animation: none; }
}
@media (pointer: coarse) { .devella-tooltip { display: none; } }
@media (forced-colors: active) {
  .devella-tool[aria-pressed='true'], .devella-tool[aria-checked='true'] {
    outline: 2px solid Highlight; outline-offset: -2px;
  }
}
`;
