// The find bar's look, from the prototype: centred just under the toolbar, a magnifier, a 220 px
// field, the count, and Previous, Next and Close buttons. No backdrop blur (spec, Performa).

export const FIND_STYLE = `
.devella-find {
  --dv-fill: rgba(118, 118, 128, 0.12); --dv-label-2: rgba(60, 60, 67, 0.66);
  position: absolute; top: 70px; left: 50%; transform: translateX(-50%); z-index: 1;
  display: flex; align-items: center; gap: 4px; padding: 4px 6px 4px 12px; box-sizing: border-box;
  border-radius: 14px; background: rgba(255, 255, 255, 0.94); color: rgba(0, 0, 0, 0.86);
  border: 0.5px solid rgba(0, 0, 0, 0.08); max-width: calc(100% - 16px);
  box-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.05), 0 12px 32px rgba(28, 25, 48, 0.12),
    0 2px 6px rgba(28, 25, 48, 0.06);
  font: 14px/1.2 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}
.devella-find[hidden] { display: none; }
.devella-find svg {
  fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round;
  stroke-linejoin: round; pointer-events: none;
}
.devella-find > svg { width: 16px; height: 16px; color: var(--dv-label-2); flex: none; }
.devella-find input {
  width: 220px; min-width: 0; font: inherit; color: inherit; padding: 8px 4px; border: 0;
  background: transparent; outline: none;
}
.devella-find-count {
  min-width: 64px; font-size: 12px; color: var(--dv-label-2); text-align: right;
  font-variant-numeric: tabular-nums; white-space: nowrap;
}
.devella-find button {
  -webkit-tap-highlight-color: transparent; font: inherit; color: inherit; margin: 0; border: 0;
  padding: 0; width: 30px; height: 30px; border-radius: 8px; display: grid; place-items: center;
  background: transparent; cursor: default; flex: none;
}
.devella-find button:hover { background: var(--dv-fill); }
.devella-find button svg { width: 18px; height: 18px; }
.devella-find button:focus-visible { outline: 2px solid #007aff; outline-offset: -2px; }
.devella-find:focus-within { box-shadow: 0 0 0 2px rgba(0, 122, 255, 0.35), 0 12px 32px rgba(28, 25, 48, 0.12); }
@media (max-width: 560px) {
  .devella-find { left: 8px; right: 8px; transform: none; }
  .devella-find input { flex: 1; width: auto; }
}
`;
