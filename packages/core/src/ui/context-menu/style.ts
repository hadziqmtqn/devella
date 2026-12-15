// The context menu's look, after the prototype's macOS menus: frosted glass, blue highlight,
// icons before action labels, shortcuts on the right, › for submenus, red for delete. The blur
// is fine here: the menu closes as soon as the canvas pans, so it is never recomputed while the
// canvas moves.

export const MENU_STYLE = `
.devella-ctx {
  position: absolute; left: 0; top: 0; z-index: 2; box-sizing: border-box;
  min-width: 232px; max-width: 300px; max-height: calc(100% - 16px); overflow-y: auto;
  padding: 5px; border-radius: 10px; outline: none;
  background: var(--dv-menu);
  -webkit-backdrop-filter: saturate(180%) blur(28px); backdrop-filter: saturate(180%) blur(28px);
  border: 0.5px solid var(--dv-line-strong); box-shadow: var(--dv-shadow-menu);
  color: var(--dv-label); user-select: none; -webkit-user-select: none;
  font: 13px/1.2 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}
.devella-ctx-item {
  display: flex; align-items: center; gap: 6px; height: 24px; padding: 0 10px 0 4px;
  border-radius: 5px; white-space: nowrap; cursor: default; outline: none;
}
.devella-ctx-item[data-active] { background: var(--dv-active); color: var(--dv-on-active); }
.devella-ctx-item[data-danger] { color: var(--dv-danger); }
.devella-ctx-item[data-danger][data-active] {
  background: var(--dv-danger-active); color: var(--dv-on-active);
}
.devella-ctx-item[aria-disabled='true'] { color: var(--dv-label-3); }
.devella-ctx-check { flex: none; width: 16px; text-align: center; visibility: hidden; }
.devella-ctx-icon { flex: none; display: flex; width: 16px; height: 16px; }
.devella-ctx-icon svg {
  width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.7;
  stroke-linecap: round; stroke-linejoin: round;
}
.devella-ctx-item[aria-checked='true'] .devella-ctx-check { visibility: visible; }
.devella-ctx-swatch {
  flex: none; width: 12px; height: 12px; border-radius: 50%;
  box-shadow: inset 0 0 0 0.5px var(--dv-dot-ring);
}
.devella-ctx-label { flex: 1; overflow: hidden; text-overflow: ellipsis; }
.devella-ctx-key { margin-left: 20px; color: var(--dv-label-2); letter-spacing: 0.02em; }
.devella-ctx-item[data-active] .devella-ctx-key { color: inherit; opacity: 0.85; }
.devella-ctx-sub { margin-left: 20px; font-size: 16px; line-height: 1; opacity: 0.55; }
.devella-ctx-item[data-active] .devella-ctx-sub { opacity: 0.9; }
.devella-ctx-sep { height: 1px; margin: 5px 10px; background: var(--dv-sep); }
@media (pointer: coarse) { .devella-ctx-item { height: 36px; } }
.devella-rename {
  position: absolute; z-index: 2; box-sizing: border-box; padding: 6px; border-radius: 10px;
  background: var(--dv-menu-solid); border: 0.5px solid var(--dv-line-strong);
  box-shadow: var(--dv-shadow-menu);
}
.devella-rename input {
  box-sizing: border-box; width: 220px; height: 28px; padding: 0 8px; border-radius: 6px;
  border: 1px solid var(--dv-field-line); background: var(--dv-field); color: var(--dv-label);
  font: 13px/1.2 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}
.devella-rename input:focus { outline: 2px solid var(--dv-sel); outline-offset: -1px; }
`;
