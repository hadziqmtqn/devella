// The actions bar's look, from the prototype: a 46 px floating bar at the top-right with text
// buttons on a soft fill, Export in the tint colour, and the More button; the More menu drops
// under it. The Keyboard shortcuts dialog is a modal card in two columns where there is room.

export const ACTIONS_STYLE = `
.devella-actions {
  position: absolute; top: 12px; right: 12px; height: 46px; box-sizing: border-box;
  display: flex; align-items: center; gap: 4px; padding: 4px 6px 4px 4px;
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
.devella-actions svg, .devella-keys-close svg {
  width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.6;
  stroke-linecap: round; stroke-linejoin: round; pointer-events: none; flex: none;
}
.devella-action, .devella-actions .devella-export-button {
  height: 32px; border-radius: 9px; padding: 0 12px 0 9px; display: inline-flex;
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
.devella-actions[data-size='tight'] [data-action='page'] { display: none; }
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
}
.devella-more button:hover, .devella-more button:focus { background: var(--dv-sel); color: #ffffff; outline: none; }
.devella-keys-backdrop {
  position: absolute; inset: 0; z-index: 10; display: grid; place-items: center;
  padding: 16px; box-sizing: border-box; background: var(--dv-backdrop);
}
.devella-keys {
  width: min(860px, 100%); max-height: 100%; overflow: auto; box-sizing: border-box;
  padding: 16px 22px 18px; border-radius: 18px; background: var(--dv-surface-solid);
  color: var(--dv-label); box-shadow: var(--dv-shadow-dialog);
  font: 13px/1.35 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}
.devella-keys-head { display: flex; align-items: center; margin-bottom: 14px; }
.devella-keys-head h2 { flex: 1; margin: 0; font-size: 17px; font-weight: 600; }
.devella-keys-close {
  width: 30px; height: 30px; padding: 0; border: 0; border-radius: 8px; display: grid;
  place-items: center; background: transparent; color: var(--dv-label-2); font: inherit;
}
.devella-keys-close:hover { background: var(--dv-fill); }
.devella-keys-groups { columns: 2 300px; column-gap: 32px; }
.devella-keys-group { break-inside: avoid; margin: 0 0 18px; }
.devella-keys-group h3 {
  margin: 0 0 8px; font-size: 12px; font-weight: 600; color: var(--dv-label-2);
  text-transform: uppercase; letter-spacing: 0.05em;
}
.devella-keys-group dl {
  display: grid; grid-template-columns: max-content 1fr; gap: 6px 12px; margin: 0; align-items: center;
}
.devella-keys-group dt, .devella-keys-group dd { margin: 0; }
.devella-keys-group kbd {
  font: 500 12px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  padding: 5px 8px; background: var(--dv-fill); border-radius: 6px; white-space: nowrap;
}
@media (pointer: coarse) {
  .devella-actions { height: 54px; }
  .devella-action, .devella-actions .devella-export-button { height: 44px; }
  .devella-actions:not([data-size='label']) .devella-action,
  .devella-actions:not([data-size='label']) .devella-export-button { width: 44px; }
  .devella-action-more { width: 44px; height: 44px; }
  .devella-more { top: 58px; }
  .devella-more button { padding: 11px 12px; }
}
`;
