// The page names' look, from the prototype: 12.5 px semibold above each page's top-left corner,
// the same size at any zoom, grey, and the editor's selection blue (with a 1.5 px outline 3 px
// around the paper) for the page the settings panel shows.

export const PAGE_LABEL_STYLE = `
.devella-page-labels-clip { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.devella-page-labels { position: absolute; left: 0; top: 0; width: 0; height: 0; pointer-events: none; }
.devella-page-label {
  position: absolute; left: 0; top: 0; max-width: 60vw; box-sizing: border-box;
  margin: 0; border: 0; background: transparent; padding: 4px 4px 5px; border-radius: 6px;
  color: var(--dv-label-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  font: 600 12.5px/1.05 -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', 'Segoe UI', Roboto, system-ui, sans-serif;
  letter-spacing: -0.006em; user-select: none; -webkit-user-select: none; touch-action: none;
  pointer-events: none; cursor: grab; -webkit-tap-highlight-color: transparent;
}
.devella-page-labels[data-active] .devella-page-label { pointer-events: auto; }
.devella-page-label[data-dragging] { cursor: grabbing; }
.devella-page-label[aria-pressed='true'] { color: var(--dv-sel); }
.devella-page-label:focus-visible { outline: 2px solid var(--dv-sel); outline-offset: 1px; }
.devella-page-label[hidden], .devella-page-outline[hidden] { display: none; }
.devella-page-label-field {
  position: absolute; left: 0; top: 0; width: 200px; box-sizing: border-box; height: 24px;
  padding: 0 6px; border-radius: 6px; border: 0; outline: 2px solid var(--dv-sel);
  background: var(--dv-surface-solid); color: var(--dv-label); pointer-events: auto;
  font: 600 12.5px/1 -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', 'Segoe UI', Roboto, system-ui, sans-serif;
}
.devella-page-outline {
  position: absolute; left: 0; top: 0; box-sizing: border-box; border: 1.5px solid var(--dv-sel);
  pointer-events: none;
}
@media (pointer: coarse) {
  .devella-page-label { padding: 12px 8px 6px; }
}
`;
