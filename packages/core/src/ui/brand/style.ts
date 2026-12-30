// The brand bar's look, from the prototype: a 46 px floating bar at the top-left with the Pages
// button 4 px from its edge, the wordmark in Caveat (a bundled font) in the tint colour, and the
// title in the UI font, cut with an ellipsis. Sizes: full; `mark` (no title); `mini` (the Pages
// button only). The field that renames the title is the one part that can be squeezed,
// and keeps the title out of the bar while it is open, whatever the title changes to.

export const BRAND_STYLE = `
.devella-brand {
  position: absolute; top: calc(12px + var(--dv-inset-top, 0px)); left: calc(12px + var(--dv-inset-left, 0px)); height: 46px; box-sizing: border-box;
  display: flex; align-items: center; gap: 12px; padding: 0 13px 0 13px;
  border-radius: 14px; background: var(--dv-surface); color: var(--dv-label);
  border: 0.5px solid var(--dv-line); box-shadow: var(--dv-shadow);
  font: 13px/1.3 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  user-select: none; -webkit-user-select: none;
}
.devella-brand[hidden] { display: none; }
.devella-brand:has(> .devella-pages-toggle) { padding-left: 4px; }
.devella-brand > .devella-pages-toggle { margin-right: -7.5px; }
.devella-brand-mark {
  font-family: 'Caveat', cursive; font-weight: 600; font-size: 29px; line-height: 1;
  color: var(--dv-tint); margin-top: -3px; white-space: nowrap;
}
.devella-brand-title {
  appearance: none; box-sizing: content-box; border: 0; background: none; color: inherit;
  font: inherit; font-weight: 600; text-align: left; max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.devella-brand-title {
  padding: 3px 6px; margin: 0 -6px; border-radius: 6px; cursor: default;
}
.devella-brand-title:hover { background: var(--dv-fill); }
.devella-brand-title:focus-visible { outline: 2px solid var(--dv-sel); outline-offset: 1px; }
.devella-brand-title[hidden], .devella-brand-field + .devella-brand-title { display: none; }
.devella-brand-field {
  font: inherit; font-weight: 600; color: inherit; box-sizing: border-box;
  width: calc(180px - var(--devella-brand-squeeze, 0px));
  margin: 0 -6px; padding: 3px 6px; border-radius: 6px; border: 0;
  background: var(--dv-surface-solid); outline: 2px solid var(--dv-sel);
}
.devella-brand:not([data-size='full']) .devella-brand-field,
.devella-brand:not([data-size='full']) .devella-brand-title { display: none; }
.devella-brand[data-size='mini'] { padding: 0 4px; }
.devella-brand[data-size='mini'] > .devella-pages-toggle { margin-right: 0; }
.devella-brand[data-size='mini'] .devella-brand-mark { display: none; }
@media (pointer: coarse) {
  .devella-brand { height: 54px; }
  .devella-brand > .devella-pages-toggle { width: 44px; height: 44px; }
}
`;
