// Touch targets (the prototype's "Target sentuh", 10 Dec): on a touch screen (`pointer: coarse`)
// the controls a finger presses grow to 44 px, the bars holding them to 54, and what sits under
// or above those bars moves to keep its gap. Comes after every other UI style so it wins. The
// watermark is not restyled; it moves only with the layout.

export const TOUCH_STYLE = `
@media (pointer: coarse) {
  .devella-toolbar { height: 54px; }
  .devella-tool { width: 44px; height: 44px; }
  .devella-export-button { height: 54px; padding-left: 14px; }
  .devella-export-button[data-size='icon'] { width: 54px; padding: 0; }
  .devella-pages, .devella-find, .devella-settings { top: calc(78px + var(--dv-inset-top, 0px)); }
  .devella-zoom { height: 46px; }
  .devella-zoom button, .devella-read-open { width: 40px; height: 40px; }
  .devella-zoom-label { height: 40px; min-width: 54px; }
}
`;
