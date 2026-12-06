// The Pages panel's look, from the prototype: a sidebar button top-left, and under it a 236 px
// panel with Pages and Outline tabs, page rows with a 46 × 58 thumbnail, and an outline indented
// by heading level. No backdrop blur: the canvas pans under the panel (spec, Performa).

export const PAGES_STYLE = `
.devella-pages-toggle, .devella-pages-head button {
  -webkit-tap-highlight-color: transparent; font: inherit; color: inherit; margin: 0; border: 0;
  padding: 0; display: grid; place-items: center; background: transparent; cursor: default;
}
.devella-pages-toggle {
  position: absolute; top: 12px; left: 12px; width: 46px; height: 46px; box-sizing: border-box;
  border-radius: 14px; background: var(--dv-surface); color: var(--dv-label);
  border: 0.5px solid var(--dv-line); box-shadow: var(--dv-shadow);
}
.devella-pages-toggle:hover { background: var(--dv-surface-hover); }
.devella-pages-toggle[aria-pressed='true'] {
  color: var(--dv-tint); background: var(--dv-surface-solid);
  background-image: linear-gradient(var(--dv-tint-soft), var(--dv-tint-soft));
}
.devella-pages-toggle svg, .devella-pages-head svg {
  fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round;
  stroke-linejoin: round; pointer-events: none;
}
.devella-pages-toggle svg { width: 22px; height: 22px; }
.devella-pages {
  position: absolute; left: 12px; top: 70px; width: 236px; max-height: calc(100% - 152px);
  box-sizing: border-box; display: flex; flex-direction: column; padding: 10px 8px 8px;
  border-radius: 16px; background: var(--dv-surface); color: var(--dv-label);
  border: 0.5px solid var(--dv-line); box-shadow: var(--dv-shadow);
  font: 13px/1.3 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  user-select: none; -webkit-user-select: none;
}
.devella-pages[hidden] { display: none; }
.devella-pages-head { display: flex; align-items: center; gap: 6px; padding: 0 2px 8px 4px; }
.devella-pages-tabs {
  display: flex; padding: 2px; border-radius: 9px; background: var(--dv-fill); margin-right: auto;
}
.devella-pages-tabs [role='tab'] {
  font-size: 12px; font-weight: 600; line-height: 1; padding: 6px 10px; border-radius: 7px;
}
.devella-pages-tabs [role='tab'][aria-selected='true'] {
  background: var(--dv-raised); box-shadow: var(--dv-shadow-raised);
}
.devella-pages-count {
  font-size: 11px; padding: 1px 7px; border-radius: 6px; background: var(--dv-fill);
  color: var(--dv-label-2); font-variant-numeric: tabular-nums;
}
.devella-pages-head .devella-pages-action { width: 28px; height: 28px; border-radius: 7px; }
.devella-pages-head .devella-pages-action:hover { background: var(--dv-fill); }
.devella-pages-head .devella-pages-action svg { width: 18px; height: 18px; }
.devella-pages-head [hidden] { display: none; }
.devella-pages-body { overflow-y: auto; min-height: 0; flex: 1; }
.devella-pages-body[hidden] { display: none; }
.devella-pages-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.devella-page {
  display: flex; align-items: center; gap: 10px; padding: 6px; border-radius: 10px;
  touch-action: none;
}
.devella-page:hover { background: var(--dv-fill); }
.devella-page[aria-selected='true'] { background: var(--dv-tint-soft); }
.devella-page:focus-visible, .devella-pages button:focus-visible,
.devella-pages-toggle:focus-visible {
  outline: 2px solid var(--dv-sel); outline-offset: -2px;
}
.devella-page[data-dragging] { opacity: 0.45; }
.devella-page[data-drop='before'] { box-shadow: inset 0 2px 0 var(--dv-sel); }
.devella-page[data-drop='after'] { box-shadow: inset 0 -2px 0 var(--dv-sel); }
.devella-page-thumb {
  flex: none; width: 46px; height: 58px; border-radius: 4px; overflow: hidden;
  background: var(--dv-fill); display: grid; place-items: center;
}
.devella-page-thumb svg { width: 100%; height: 100%; display: block; }
.devella-page-meta { min-width: 0; display: grid; gap: 2px; }
.devella-page-name {
  font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.devella-page-size { font-size: 11.5px; color: var(--dv-label-2); }
.devella-page-rename {
  font: inherit; font-weight: 500; width: 100%; box-sizing: border-box; padding: 2px 4px;
  border: 1px solid var(--dv-sel); border-radius: 5px; outline: none; user-select: text;
  background: var(--dv-field); color: var(--dv-label);
}
.devella-outline { display: grid; padding: 0 2px 6px; }
.devella-outline button {
  font: inherit; color: inherit; margin: 0; border: 0; background: transparent; cursor: default;
  text-align: left; border-radius: 7px; overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap;
}
.devella-outline button:hover { background: var(--dv-fill); }
.devella-outline .devella-outline-page {
  font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em;
  color: var(--dv-label-2); padding: 10px 8px 4px;
}
.devella-outline-heading { padding: 5px 8px; }
.devella-outline-heading[data-level='1'] { font-weight: 650; }
.devella-outline-heading[data-level='2'] { padding-left: 18px; }
.devella-outline-heading[data-level='3'] { padding-left: 28px; }
.devella-outline-heading[data-level='4'] { padding-left: 38px; color: var(--dv-label-2); }
.devella-outline-empty { margin: 8px; color: var(--dv-label-2); font-size: 12.5px; }
@media (forced-colors: active) {
  .devella-page[aria-selected='true'] { outline: 2px solid Highlight; outline-offset: -2px; }
}
`;
