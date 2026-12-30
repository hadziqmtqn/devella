// The look of the bubble and the strip, from the prototype: a 12 px rounded glass bar of 30 px
// buttons, chips with a small caret (a colour chip is its dot alone), colour dots with a blue
// ring for the one in use, a red delete button, and a chip's sub-bubble (`.ebsub`) with its arrow
// at the chip, flipped when it sits above; the font list writes each name in its font with a
// check on the one in use. No backdrop blur: the bubble moves every frame while the canvas pans
// (spec, Performa).

export const BAR_STYLE = `
.devella-bar {
  position: absolute; left: 0; top: 0; z-index: 1; box-sizing: border-box;
  display: flex; flex-direction: column; padding: 4px; border-radius: 12px;
  background: var(--dv-surface); border: 0.5px solid var(--dv-line); box-shadow: var(--dv-shadow);
  color: var(--dv-label); white-space: nowrap; user-select: none; -webkit-user-select: none;
  font: 600 12.5px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  animation: devella-bar-in 0.12s ease-out;
}
.devella-bar[hidden] { display: none; }
.devella-bar-main, .devella-sub-row { display: flex; align-items: center; gap: 2px; }
.devella-bar-sub {
  position: absolute; left: 0; top: 0; box-sizing: border-box; width: max-content; padding: 6px;
  border-radius: 12px; background: var(--dv-surface); border: 0.5px solid var(--dv-line);
  box-shadow: var(--dv-shadow); animation: devella-bar-in 0.12s ease-out;
}
.devella-bar-sub[hidden] { display: none; }
.devella-bar-sub::before {
  content: ''; position: absolute; top: -5px; left: calc(var(--devella-arrow, 50%) - 5px);
  width: 10px; height: 10px; transform: rotate(45deg); background: var(--dv-surface-solid);
  border-top: 0.5px solid var(--dv-line); border-left: 0.5px solid var(--dv-line);
  border-top-left-radius: 2px;
}
.devella-bar-sub[data-up]::before { top: auto; bottom: -5px; transform: rotate(225deg); }
.devella-sub-row { flex-wrap: wrap; max-width: 300px; }
.devella-sub-favs {
  display: flex; flex-wrap: wrap; align-items: center; gap: 2px; max-width: 300px; min-height: 28px;
  margin-top: 4px; padding-top: 4px; border-top: 0.5px solid var(--dv-line);
}
.devella-fav { position: relative; }
.devella-fav[data-flash] .devella-dot { animation: devella-fav-pop 0.5s cubic-bezier(0.3, 1.6, 0.5, 1); }
@keyframes devella-fav-pop { from { transform: scale(0.4); } }
.devella-fav-badge {
  position: absolute; top: 1px; right: 1px; width: 12px; height: 12px; border-radius: 50%;
  display: grid; place-items: center; box-sizing: border-box; color: #fff;
  box-shadow: 0 0 0 1.5px var(--dv-surface-solid); font: 700 11px/1 system-ui, sans-serif;
  pointer-events: none;
}
.devella-fav-badge svg { width: 10px; height: 10px; }
.devella-fav-del { background: #e5484d; }
.devella-fav-new { background: #2f9e6f; }
.devella-dot-add {
  border: 1.4px dashed var(--dv-label-2); box-shadow: none; position: relative;
}
.devella-dot-add::before, .devella-dot-add::after {
  content: ''; position: absolute; left: 50%; top: 50%; width: 7px; height: 1.4px;
  background: var(--dv-label-2); transform: translate(-50%, -50%);
}
.devella-dot-add::after { transform: translate(-50%, -50%) rotate(90deg); }
.devella-fav-add:hover .devella-dot-add { border-color: var(--dv-tint); }
.devella-fav-add:hover .devella-dot-add::before,
.devella-fav-add:hover .devella-dot-add::after { background: var(--dv-tint); }
.devella-fav-edit {
  margin-left: auto; height: 22px; padding: 0 8px; border: 0; border-radius: 6px;
  background: transparent; color: var(--dv-tint); font: 600 11px/1 inherit; cursor: default;
}
.devella-fav-edit:hover { background: var(--dv-tint-soft); }
.devella-fav-edit[aria-pressed='true'] { background: var(--dv-tint); color: var(--dv-on-tint); }
.devella-fav-edit:focus-visible { outline: 2px solid var(--dv-sel); outline-offset: 1px; }
.devella-sub-list { display: flex; flex-direction: column; gap: 1px; min-width: 200px; }
.devella-sub-list .devella-bb {
  width: 100%; height: 36px; padding: 0 12px; justify-content: space-between;
}
.devella-sub-list .devella-bb-font { font-size: 20px; }
.devella-sub-list .devella-bb[aria-selected='true'] { background: var(--dv-tint-soft); }
.devella-sub-list .devella-bb[aria-selected='true']::after {
  content: ''; width: 5px; height: 10px; margin-left: 12px; border-right: 1.8px solid var(--dv-tint);
  border-bottom: 1.8px solid var(--dv-tint); transform: translateY(-1px) rotate(45deg);
}
.devella-bar-sep { flex: none; width: 0.5px; height: 18px; margin: 0 3px; background: var(--dv-sep); }
.devella-bb {
  position: relative; flex: none; height: 30px; min-width: 30px; padding: 0 6px; margin: 0;
  box-sizing: border-box; border: 0; border-radius: 8px; background: transparent; color: inherit;
  display: inline-flex; align-items: center; justify-content: center; gap: 4px; font: inherit;
  cursor: default; -webkit-tap-highlight-color: transparent;
}
.devella-bb:hover, .devella-bb[aria-expanded='true'] { background: var(--dv-fill); }
.devella-bb[aria-pressed='true'], .devella-bb[data-on] {
  background: var(--dv-raised); box-shadow: var(--dv-shadow-raised);
}
.devella-bb:focus-visible { outline: 2px solid var(--dv-sel); outline-offset: 1px; }
.devella-bb svg {
  width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.6;
  stroke-linecap: round; stroke-linejoin: round; pointer-events: none;
}
.devella-bb-chip { padding: 0 5px 0 6px; }
.devella-bb-caret {
  width: 5px; height: 5px; border-right: 1.4px solid var(--dv-label-2);
  border-bottom: 1.4px solid var(--dv-label-2); transform: translateY(-2px) rotate(45deg);
}
.devella-bb-font { font-size: 17px; font-weight: 400; }
.devella-bb-danger { color: var(--dv-danger); }
.devella-bb-danger:hover { background: var(--dv-danger-soft); }
.devella-bb:disabled, .devella-bb[aria-disabled='true'] { opacity: 0.35; }
.devella-bb:disabled:hover, .devella-bb[aria-disabled='true']:hover { background: transparent; }
.devella-bb-swatch { min-width: 28px; padding: 0; }
.devella-bb-swatch[aria-pressed='true'] { background: transparent; box-shadow: none; }
.devella-bb-color { padding: 0; min-width: 30px; }
.devella-dot {
  display: block; width: 17px; height: 17px; border-radius: 50%; box-sizing: border-box;
  box-shadow: inset 0 0 0 0.5px var(--dv-dot-ring);
}
.devella-bb-chip .devella-dot { width: 17px; height: 17px; }
.devella-bb[aria-pressed='true'] .devella-dot {
  box-shadow: inset 0 0 0 0.5px var(--dv-dot-ring), 0 0 0 2px var(--dv-surface-solid),
    0 0 0 3.5px var(--dv-sel);
}
.devella-dot-auto { background: linear-gradient(135deg, #f7f7fa 50%, #2b2840 50%); }
.devella-dot-none {
  background: var(--dv-surface-solid)
    linear-gradient(135deg, transparent 44%, #ff3b30 44%, #ff3b30 56%, transparent 56%);
}
.devella-dot-pick {
  background: conic-gradient(#ff5f6d, #ffc371, #f9f871, #5de0a5, #4fa3ff, #b57bff, #ff5f6d);
}
.devella-bb-picker[data-picked] .devella-dot {
  box-shadow: inset 0 0 0 0.5px var(--dv-dot-ring), 0 0 0 2px var(--dv-surface-solid),
    0 0 0 3.5px var(--dv-sel);
}
.devella-bb-icontext { display: inline-flex; align-items: center; gap: 4px; }
.devella-bb-picker input {
  position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0; border: 0;
  opacity: 0; cursor: default;
}
.devella-th { display: block; width: 16px; border-radius: 9px; background: currentColor; }
.devella-bar-field {
  width: 220px; height: 28px; box-sizing: border-box; padding: 0 8px; border-radius: 7px;
  border: 0.5px solid var(--dv-field-line); background: var(--dv-field); color: inherit;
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
.devella-bar-option:hover, .devella-bar-option[aria-selected='true'] { background: var(--dv-fill); }
@keyframes devella-bar-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .devella-bar, .devella-bar-sub, .devella-fav[data-flash] .devella-dot { animation: none; }
}
@media (forced-colors: active) {
  .devella-bb[aria-pressed='true'], .devella-bb[aria-selected='true'] {
    outline: 2px solid Highlight; outline-offset: -2px;
  }
  .devella-bar-sub::before { border-color: CanvasText; }
}
`;
