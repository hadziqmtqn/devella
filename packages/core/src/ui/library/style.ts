// The Library panel's look: docked top-left like the Pages panel (which it takes the place of),
// tabs, a search field, a six-column grid of icon tiles and a line about the icon under the
// pointer. No backdrop blur: the canvas pans under the panel (spec, Performa).
// A tile's picture is 27px, or what a narrow panel leaves of the tile (six columns, their gaps and
// padding). It has no size in percent: Chromium would lay out the whole panel again for every
// picture that comes in (#312).

export const LIBRARY_STYLE = `
.devella-library {
  position: absolute; left: calc(12px + var(--dv-inset-left, 0px)); top: calc(70px + var(--dv-inset-top, 0px)); width: 300px; max-width: calc(100% - 24px - var(--dv-inset-x, 0px));
  max-height: min(560px, calc(100% - 152px - var(--dv-inset-y, 0px))); box-sizing: border-box; display: flex;
  flex-direction: column; gap: 8px; padding: 10px 8px 8px; border-radius: 16px;
  background: var(--dv-surface); color: var(--dv-label); border: 0.5px solid var(--dv-line);
  box-shadow: var(--dv-shadow); user-select: none; -webkit-user-select: none;
  font: 13px/1.3 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
}
.devella-library[hidden], .devella-library [hidden] { display: none; }
.devella-library button {
  -webkit-tap-highlight-color: transparent; font: inherit; color: inherit; margin: 0; border: 0;
  padding: 0; background: transparent; cursor: default;
}
.devella-library button:focus-visible, .devella-library input:focus-visible {
  outline: 2px solid var(--dv-sel); outline-offset: 1px;
}
.devella-library-head { display: flex; align-items: center; gap: 6px; padding: 0 2px 0 4px; }
.devella-library-tabs {
  display: flex; padding: 2px; border-radius: 9px; background: var(--dv-fill); margin-right: auto;
}
.devella-library-tabs [role='tab'] {
  font-size: 12px; font-weight: 600; line-height: 1; padding: 6px 9px; border-radius: 7px;
}
.devella-library-tabs [role='tab'][aria-selected='true'] {
  background: var(--dv-raised); box-shadow: var(--dv-shadow-raised);
}
.devella-library-close { width: 28px; height: 28px; border-radius: 7px; display: grid; place-items: center; }
.devella-library-close:hover { background: var(--dv-fill); }
.devella-library-close svg {
  width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.6;
  stroke-linecap: round; pointer-events: none;
}
.devella-library-search {
  box-sizing: border-box; width: 100%; height: 32px; padding: 0 10px; border-radius: 9px;
  border: 0.5px solid var(--dv-line); background: var(--dv-fill); color: var(--dv-label);
  font: inherit; user-select: text; -webkit-user-select: text;
}
.devella-library-search::placeholder { color: var(--dv-label-2); }
.devella-library-body {
  overflow-y: auto; min-height: 0; flex: 1; padding: 2px; container-type: inline-size; scrollbar-width: thin;
  scrollbar-color: rgba(128, 128, 128, 0.45) transparent;
}
.devella-library-body::-webkit-scrollbar { width: 8px; }
.devella-library-body::-webkit-scrollbar-thumb { background: rgba(128, 128, 128, 0.45); border-radius: 4px; }
.devella-library-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 4px; }
.devella-library-item {
  width: 100%; aspect-ratio: 1; border-radius: 9px; padding: 7px !important; box-sizing: border-box;
  display: grid; place-items: center; touch-action: none;
}
.devella-library-item:hover { background: var(--dv-fill); }
.devella-library-item[aria-disabled='true'] { opacity: 0.45; }
.devella-library-item img {
  width: min(27px, calc((100cqi - 20px) / 6 - 14px)); height: min(27px, calc((100cqi - 20px) / 6 - 14px));
  object-fit: contain; display: block; pointer-events: none;
}
.devella-library-section {
  font-size: 11px; font-weight: 600; color: var(--dv-label-2); margin: 10px 2px 6px;
  display: flex; align-items: center; gap: 6px;
}
.devella-library-more, .devella-library-source {
  display: block; margin: 8px auto 2px; padding: 5px 12px !important; border-radius: 8px;
  background: var(--dv-fill) !important; font-size: 12px !important; font-weight: 600;
}
.devella-library-off {
  margin-left: auto; padding: 2px 8px !important; border-radius: 6px; font-size: 11px !important;
  font-weight: 500; color: var(--dv-label-2);
}
.devella-library-off:hover { background: var(--dv-fill) !important; }
.devella-library-dropping { outline: 2px dashed var(--dv-accent, #5856d6); outline-offset: -6px; }
.devella-library-made, .devella-library-add {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 6px 2px 8px;
}
.devella-library-made .devella-library-note { flex-basis: 100%; margin: 2px; }
.devella-library-add .devella-library-source { margin: 0 !important; }
.devella-library-made .devella-library-source { margin: 0 !important; }
.devella-library-name {
  flex: 1 1 140px; min-width: 0; font: inherit; font-size: 12px; padding: 5px 8px; border-radius: 8px;
  border: 0.5px solid var(--dv-line); background: var(--dv-fill); color: inherit;
}
.devella-library-pack {
  display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 4px 2px; font-size: 12px;
}
.devella-library-pack form { display: flex; flex: 1; gap: 4px; }
.devella-library-pack .devella-library-note { flex-basis: 100%; margin: 2px; }
.devella-library-pack-name {
  flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.devella-library-pack .devella-library-off { margin-left: 0; }
.devella-library-danger {
  padding: 2px 8px !important; border-radius: 6px; font-size: 11px !important; font-weight: 600;
  color: #fff !important; background: #ff3b30 !important;
}
.devella-library-note { font-size: 12px; color: var(--dv-label-2); line-height: 1.45; margin: 6px 4px; }
.devella-library-info {
  font-size: 11px; color: var(--dv-label-2); padding: 6px 4px 0; border-top: 0.5px solid var(--dv-line);
  min-height: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.devella-library-ghost {
  position: fixed; z-index: 20; width: 48px; height: 48px; pointer-events: none; opacity: 0.85;
  transform: translate(-50%, -50%);
}
`;
