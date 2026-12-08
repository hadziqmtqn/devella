// The look of the settings panel, from the prototype: a 252 px glass card at the editor's right,
// 16 px corners, a head with the title, pin and close, then labelled rows of swatches and
// segmented controls; it scrolls inside itself. 220 px wide on narrow screens. Buttons and colour
// dots are the bubble's (bubble/style.ts). No backdrop blur, like the rest of the UI (spec,
// Performa).

export const SETTINGS_STYLE = `
.devella-settings {
  position: absolute; top: 64px; right: 12px; z-index: 2; box-sizing: border-box;
  width: 252px; max-height: calc(100% - 136px); display: flex; flex-direction: column;
  border-radius: 16px; background: var(--dv-surface);
  border: 0.5px solid var(--dv-line); box-shadow: var(--dv-shadow);
  color: var(--dv-label); user-select: none; -webkit-user-select: none;
  font: 500 12px/1.3 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  animation: devella-bar-in 0.12s ease-out;
}
.devella-settings[hidden] { display: none; }
.devella-sp-head {
  flex: none; display: flex; align-items: center; gap: 4px; padding: 10px 8px 6px 14px;
}
.devella-sp-title {
  flex: 1; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap; font-size: 13px; font-weight: 600;
}
.devella-sp-icon {
  flex: none; width: 28px; height: 28px; padding: 0; margin: 0; border: 0; border-radius: 7px;
  display: grid; place-items: center; background: transparent; color: var(--dv-label-2);
  cursor: default; -webkit-tap-highlight-color: transparent;
}
.devella-sp-icon:hover { background: var(--dv-fill); }
.devella-sp-icon[aria-pressed='true'] { background: var(--dv-sel-soft); color: var(--dv-sel); }
.devella-sp-icon:focus-visible { outline: 2px solid var(--dv-sel); outline-offset: 1px; }
.devella-sp-icon svg {
  width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.6;
  stroke-linecap: round; stroke-linejoin: round; pointer-events: none;
}
.devella-sp-body {
  overflow-y: auto; overscroll-behavior: contain; padding: 4px 14px 16px;
  display: flex; flex-direction: column; gap: 14px;
}
.devella-sp-section { display: flex; flex-direction: column; gap: 12px; }
.devella-sp-section + .devella-sp-section { padding-top: 14px; border-top: 0.5px solid var(--dv-sep); }
.devella-sp-label { margin-bottom: 6px; color: var(--dv-label-2); }
.devella-sp-row-more { margin-top: -6px; }
.devella-sp-items { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.devella-sp-seg {
  flex-wrap: wrap; gap: 2px; padding: 2px; border-radius: 9px;
  background: var(--dv-fill);
}
.devella-sp-seg .devella-bb { flex: 1 1 auto; height: 28px; border-radius: 7px; font-weight: 500; }
.devella-sp-items .devella-bb-swatch { min-width: 30px; height: 30px; }
.devella-sp-items .devella-dot { width: 22px; height: 22px; }
.devella-sp-field { width: 100%; }
.devella-sp-hint { margin: -4px 0 0; color: var(--dv-label-2); font-weight: 400; line-height: 1.4; }
.devella-sp-items + .devella-sp-items { margin-top: 6px; }
@media (max-width: 640px) { .devella-settings { width: 220px; } }
@media (prefers-reduced-motion: reduce) { .devella-settings { animation: none; } }
`;
