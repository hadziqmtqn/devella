// The export dialog's look, from the prototype: the Export button top-right, and a modal card
// over a dimmed editor with the preview (on a checkerboard, for transparency) at the left and
// segmented option rows at the right; one column on a narrow editor. No backdrop blur (spec,
// Performa).

export const EXPORT_STYLE = `
.devella-export-button {
  -webkit-tap-highlight-color: transparent; font: inherit; margin: 0; cursor: default;
  position: absolute; top: 12px; right: 12px; height: 46px; box-sizing: border-box;
  display: flex; align-items: center; gap: 6px; padding: 0 14px 0 11px; border-radius: 14px;
  background: rgba(255, 255, 255, 0.9); color: rgba(0, 0, 0, 0.86);
  border: 0.5px solid rgba(0, 0, 0, 0.08);
  box-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.05), 0 12px 32px rgba(28, 25, 48, 0.12),
    0 2px 6px rgba(28, 25, 48, 0.06);
  font: 600 13px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}
.devella-export-button:hover { background: #f1f1f4; }
.devella-export-button[data-size='icon'] { width: 46px; padding: 0; justify-content: center; }
.devella-export-button[data-size='icon'] .devella-export-button-label { display: none; }
.devella-export-button svg, .devella-export-close svg {
  width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.6;
  stroke-linecap: round; stroke-linejoin: round; pointer-events: none;
}
.devella-export-button:focus-visible, .devella-export button:focus-visible {
  outline: 2px solid #007aff; outline-offset: 1px;
}
.devella-export-backdrop {
  position: absolute; inset: 0; z-index: 10; display: grid; place-items: center;
  padding: 16px; box-sizing: border-box; background: rgba(28, 25, 48, 0.28);
}
.devella-export-backdrop[hidden] { display: none; }
.devella-export {
  width: min(640px, 100%); max-height: 100%; overflow: auto; box-sizing: border-box;
  padding: 16px 20px 18px; border-radius: 18px; background: #fff; color: rgba(0, 0, 0, 0.86);
  box-shadow: 0 24px 64px rgba(28, 25, 48, 0.28), 0 2px 8px rgba(28, 25, 48, 0.1);
  font: 13px/1.35 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  user-select: none; -webkit-user-select: none;
}
.devella-export button {
  -webkit-tap-highlight-color: transparent; font: inherit; color: inherit; margin: 0;
  cursor: default;
}
.devella-export-head { display: flex; align-items: center; margin-bottom: 12px; }
.devella-export-head h2 { flex: 1; margin: 0; font-size: 17px; font-weight: 600; }
.devella-export-close {
  width: 30px; height: 30px; padding: 0; border: 0; border-radius: 8px; display: grid;
  place-items: center; background: transparent; color: rgba(60, 60, 67, 0.75);
}
.devella-export-close:hover { background: rgba(118, 118, 128, 0.12); }
.devella-export-body { display: grid; grid-template-columns: 250px 1fr; gap: 20px; }
.devella-export-preview {
  position: relative; min-height: 250px; border-radius: 12px; display: grid;
  place-items: center; padding: 10px; box-sizing: border-box; overflow: hidden;
  background-color: #f4f4f7;
  background-image: linear-gradient(45deg, #e6e6ec 25%, transparent 25%),
    linear-gradient(-45deg, #e6e6ec 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #e6e6ec 75%),
    linear-gradient(-45deg, transparent 75%, #e6e6ec 75%);
  background-size: 16px 16px; background-position: 0 0, 0 8px, 8px -8px, -8px 0;
}
.devella-export-preview img {
  max-width: 100%; max-height: 320px; display: block;
  box-shadow: 0 1px 4px rgba(28, 25, 48, 0.18);
}
.devella-export-preview img:not([src]) { visibility: hidden; }
.devella-export-badge {
  position: absolute; right: 8px; bottom: 8px; padding: 2px 8px; border-radius: 6px;
  background: rgba(28, 25, 48, 0.72); color: #fff; font-size: 11.5px; font-weight: 600;
}
.devella-export-badge[hidden] { display: none; }
.devella-export-options { display: grid; gap: 12px; align-content: start; }
.devella-export-row[hidden] { display: none; }
.devella-export-label {
  margin-bottom: 6px; font-size: 11.5px; font-weight: 600; color: rgba(60, 60, 67, 0.66);
}
.devella-export-seg {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(84px, 1fr)); gap: 2px;
  padding: 2px; border-radius: 9px; background: rgba(118, 118, 128, 0.12);
}
.devella-export-row[data-row='scope'] .devella-export-seg { grid-template-columns: 1fr 1fr; }
.devella-export-seg button {
  border: 0; padding: 7px 8px; border-radius: 7px; background: transparent;
  font-weight: 500; white-space: nowrap;
}
.devella-export-seg button[aria-checked='true'] {
  background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12); font-weight: 600;
}
.devella-export-seg button:disabled { opacity: 0.35; }
.devella-export-info, .devella-export-status {
  margin: 0; font-size: 12px; color: rgba(60, 60, 67, 0.75);
}
.devella-export-status:empty { display: none; }
.devella-export-status { color: rgba(0, 0, 0, 0.86); font-weight: 500; }
.devella-export-actions { display: flex; align-items: center; gap: 8px; margin-top: 16px; }
.devella-export-spacer { flex: 1; }
.devella-export-actions button {
  border: 0; padding: 9px 14px; border-radius: 10px; font-weight: 600;
  background: rgba(118, 118, 128, 0.12);
}
.devella-export-actions button:hover { background: rgba(118, 118, 128, 0.2); }
.devella-export-actions button[hidden] { display: none; }
.devella-export-actions .devella-export-go { background: #e0457b; color: #fff; }
.devella-export-actions .devella-export-go:hover { background: #cf3a6e; }
.devella-export-actions button:disabled { opacity: 0.5; }
@media (max-width: 640px) {
  .devella-export-body { grid-template-columns: 1fr; }
}
@media (forced-colors: active) {
  .devella-export-seg button[aria-checked='true'] { outline: 2px solid Highlight; }
}
`;
