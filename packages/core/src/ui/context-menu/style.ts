// The context menu's look, after the prototype's macOS menus: frosted glass, blue highlight,
// shortcuts on the right, › for submenus, red for delete. The blur is fine here: the menu closes
// as soon as the canvas pans, so it is never recomputed while the canvas moves.

export const MENU_STYLE = `
.devella-ctx {
  position: absolute; left: 0; top: 0; z-index: 2; box-sizing: border-box;
  min-width: 232px; max-width: 300px; max-height: calc(100% - 16px); overflow-y: auto;
  padding: 5px; border-radius: 10px; outline: none;
  background: rgba(246, 245, 250, 0.8);
  -webkit-backdrop-filter: saturate(180%) blur(28px); backdrop-filter: saturate(180%) blur(28px);
  border: 0.5px solid rgba(0, 0, 0, 0.12);
  box-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.04), 0 14px 36px rgba(28, 25, 48, 0.2),
    0 3px 8px rgba(28, 25, 48, 0.08);
  color: rgba(0, 0, 0, 0.86); user-select: none; -webkit-user-select: none;
  font: 13px/1.2 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}
.devella-ctx-item {
  display: flex; align-items: center; gap: 6px; height: 24px; padding: 0 10px 0 4px;
  border-radius: 5px; white-space: nowrap; cursor: default; outline: none;
}
.devella-ctx-item[data-active] { background: #007aff; color: #fff; }
.devella-ctx-item[data-danger] { color: #e5372c; }
.devella-ctx-item[data-danger][data-active] { background: #ff3b30; color: #fff; }
.devella-ctx-item[aria-disabled='true'] { color: rgba(0, 0, 0, 0.32); }
.devella-ctx-check { flex: none; width: 14px; text-align: center; visibility: hidden; }
.devella-ctx-item[aria-checked='true'] .devella-ctx-check { visibility: visible; }
.devella-ctx-swatch {
  flex: none; width: 12px; height: 12px; border-radius: 50%;
  box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.3);
}
.devella-ctx-label { flex: 1; overflow: hidden; text-overflow: ellipsis; }
.devella-ctx-key { margin-left: 20px; color: rgba(0, 0, 0, 0.45); letter-spacing: 0.02em; }
.devella-ctx-item[data-active] .devella-ctx-key { color: rgba(255, 255, 255, 0.82); }
.devella-ctx-sub { margin-left: 20px; font-size: 16px; line-height: 1; opacity: 0.55; }
.devella-ctx-item[data-active] .devella-ctx-sub { opacity: 0.9; }
.devella-ctx-sep { height: 1px; margin: 5px 10px; background: rgba(0, 0, 0, 0.1); }
@media (pointer: coarse) { .devella-ctx-item { height: 36px; } }
.devella-rename {
  position: absolute; z-index: 2; box-sizing: border-box; padding: 6px; border-radius: 10px;
  background: rgba(246, 245, 250, 0.94); border: 0.5px solid rgba(0, 0, 0, 0.12);
  box-shadow: 0 14px 36px rgba(28, 25, 48, 0.2), 0 3px 8px rgba(28, 25, 48, 0.08);
}
.devella-rename input {
  box-sizing: border-box; width: 220px; height: 28px; padding: 0 8px; border-radius: 6px;
  border: 1px solid rgba(0, 0, 0, 0.18); background: #fff; color: rgba(0, 0, 0, 0.86);
  font: 13px/1.2 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}
.devella-rename input:focus { outline: 2px solid #007aff; outline-offset: -1px; }
`;
