// The actions bar's look, from the prototype: a 46 px floating bar at the top-right with text
// buttons on a soft fill, Export in the tint colour, and the More button; the More menu drops
// under it. Its inner padding and button height match the toolbar's (4 px, 38 px buttons; 44 px
// on touch screens), where the prototype has 32 px text buttons and 6 px on the right. The
// Keyboard shortcuts dialog is a modal card in two columns where there is room.

export const ACTIONS_STYLE = `
.devella-actions {
  position: absolute; top: calc(12px + var(--dv-inset-top, 0px)); right: calc(12px + var(--dv-inset-right, 0px)); height: 46px; box-sizing: border-box;
  display: flex; align-items: center; gap: 4px; padding: 4px;
  border-radius: 14px; background: var(--dv-surface); color: var(--dv-label);
  border: 0.5px solid var(--dv-line); box-shadow: var(--dv-shadow);
  font: 13px/1.3 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  user-select: none; -webkit-user-select: none;
}
.devella-actions:empty { display: none; }
.devella-actions button {
  -webkit-tap-highlight-color: transparent; font: inherit; color: inherit; margin: 0;
  border: 0; cursor: default;
}
.devella-actions svg, .devella-keys-close svg, .devella-keys-search svg {
  width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.6;
  stroke-linecap: round; stroke-linejoin: round; pointer-events: none; flex: none;
}
.devella-action, .devella-actions .devella-export-button {
  height: 38px; border-radius: 10px; padding: 0 12px 0 9px; display: inline-flex;
  align-items: center; gap: 6px; white-space: nowrap; font-weight: 500;
  background: var(--dv-fill); color: var(--dv-label);
}
.devella-action:hover { background: var(--dv-fill-2); }
.devella-actions .devella-export-button {
  position: static; box-shadow: none; background: var(--dv-tint-strong); color: var(--dv-on-tint);
}
.devella-actions .devella-export-button:hover { background: var(--dv-tint-strong-hover); }
.devella-actions:not([data-size='label']) .devella-action,
.devella-actions:not([data-size='label']) .devella-export-button {
  width: 38px; padding: 0; justify-content: center;
}
.devella-actions:not([data-size='label']) .devella-action-label,
.devella-actions:not([data-size='label']) .devella-export-button-label { display: none; }
.devella-actions[data-size='mobile'] { padding: 4px; }
.devella-actions[data-size='mobile'] .devella-export-button { display: none; }
.devella-action-more {
  width: 38px; height: 38px; border-radius: 10px; display: grid; place-items: center;
  background: transparent; padding: 0;
}
.devella-action-more:hover, .devella-action-more[aria-expanded='true'] { background: var(--dv-fill); }
.devella-actions button:focus-visible, .devella-more button:focus-visible,
.devella-keys-close:focus-visible { outline: 2px solid var(--dv-sel); outline-offset: 1px; }
.devella-more {
  position: absolute; top: 50px; right: 0; min-width: 232px; padding: 5px; box-sizing: border-box;
  display: flex; flex-direction: column; border-radius: 12px; z-index: 12;
  background: var(--dv-surface-solid); border: 0.5px solid var(--dv-line); box-shadow: var(--dv-shadow);
}
.devella-more[hidden] { display: none; }
.devella-more:focus { outline: none; }
.devella-more button {
  text-align: left; background: transparent; padding: 6px 10px; border-radius: 6px; font-size: 13px;
  display: flex; align-items: center; gap: 10px;
}
.devella-more svg { width: 18px; height: 18px; stroke-width: 1.7; }
.devella-more hr { border: 0; border-top: 0.5px solid var(--dv-line); margin: 4px 6px; }
.devella-more [hidden] { display: none; }
.devella-more button:hover, .devella-more button:focus { background: var(--dv-sel); color: #ffffff; outline: none; }
.devella-keys-backdrop {
  position: absolute; inset: 0; z-index: 20; display: grid; place-items: center;
  padding: calc(20px + var(--dv-inset-top, 0px)) calc(20px + var(--dv-inset-right, 0px)) calc(20px + var(--dv-inset-bottom, 0px)) calc(20px + var(--dv-inset-left, 0px));
  box-sizing: border-box; background: rgba(20, 18, 30, 0.32);
}
.devella-keys {
  position: relative; width: min(460px, 100%); max-height: calc(100% - 40px); box-sizing: border-box;
  display: flex; flex-direction: column; overflow: hidden; padding: 20px 22px 8px; border-radius: 18px;
  background: var(--dv-surface); border: 0.5px solid var(--dv-line); box-shadow: var(--dv-shadow);
  -webkit-backdrop-filter: saturate(180%) blur(22px); backdrop-filter: saturate(180%) blur(22px);
  color: var(--dv-label); letter-spacing: -0.006em;
  font: 13px/1.35 -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', 'Segoe UI', Roboto, system-ui, sans-serif;
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .devella-keys { background: var(--dv-surface-solid); }
}
.devella-keys h2 { margin: 0 40px 6px 0; font-size: 17px; font-weight: 600; }
.devella-keys-close {
  position: absolute; top: 10px; right: 10px; width: 38px; height: 38px; padding: 0; border: 0;
  border-radius: 10px; display: grid; place-items: center; background: transparent;
  color: var(--dv-label); font: inherit; transition: background-color 0.15s ease, transform 0.12s ease;
}
.devella-keys-close svg { width: 21px; height: 21px; }
.devella-keys-close:hover { background: var(--dv-fill); }
.devella-keys-close:active { transform: scale(0.92); }
.devella-keys-search { flex: none; position: relative; margin: 6px 0 12px; }
.devella-keys-search input {
  width: 100%; box-sizing: border-box; font: inherit; font-size: 14px; padding: 9px 12px 9px 34px;
  border: 0; border-radius: 10px; background: var(--dv-fill); color: var(--dv-label); outline: none;
}
.devella-keys-search input::placeholder { color: var(--dv-label-2); }
.devella-keys-search input:focus { box-shadow: 0 0 0 2px var(--dv-tint); }
.devella-keys-search svg {
  position: absolute; left: 11px; top: 50%; width: 16px; height: 16px; margin-top: -8px; fill: none;
  stroke: var(--dv-label-2); stroke-width: 2; stroke-linecap: round; pointer-events: none;
}
.devella-keys-groups {
  flex: 1; min-height: 0; overflow: auto; margin: 0 -22px; padding: 0 22px;
}
.devella-keys-group { margin: 0 0 18px; font-size: 13px; }
.devella-keys-group[hidden], .devella-keys-row[hidden], .devella-keys-none[hidden] { display: none; }
.devella-keys-group h3 {
  margin: 0 0 8px; font-size: 12px; font-weight: 600; color: var(--dv-label-2);
  text-transform: uppercase; letter-spacing: 0.05em;
}
.devella-keys-row {
  display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 7px 0;
  border-top: 0.5px solid var(--dv-sep);
}
.devella-keys-row[data-first] { border-top: 0; }
.devella-keys-row > span { flex: 1; min-width: 0; line-height: 1.35; }
.devella-keys-row > kbd {
  flex: none; max-width: 230px; text-align: right; white-space: normal; padding: 5px 8px;
  border-radius: 6px; background: var(--dv-fill); color: var(--dv-label);
  font: 500 12px/1.3 -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', 'Segoe UI', Roboto, system-ui, sans-serif;
}
.devella-keys-none { margin: 28px 0; text-align: center; color: var(--dv-label-2); }
@media (pointer: coarse) {
  .devella-actions { height: 54px; }
  .devella-action, .devella-actions .devella-export-button { height: 44px; }
  .devella-actions:not([data-size='label']) .devella-action,
  .devella-actions:not([data-size='label']) .devella-export-button { width: 44px; }
  .devella-action-more { width: 44px; height: 44px; }
  .devella-more { top: 58px; }
  .devella-more button { padding: 11px 12px; }
  .devella-keys-close { width: 44px; height: 44px; }
}
`;
