// Zoom keys (the prototype's zoom bar tooltips): Ctrl/Cmd + − zooms out, Ctrl/Cmd + + (or =, the
// same key without Shift) zooms in, Ctrl/Cmd + 0 goes to 100%. The keys are read from `code` too,
// so they work on any layout and on the number pad.

import type { KeyPress, Shortcut } from './editing';

export type ViewAction = 'zoomIn' | 'zoomOut' | 'zoomReset';

/** As the shortcut list and tooltips show them. */
export const VIEW_SHORTCUTS: Readonly<Record<ViewAction, Shortcut>> = Object.freeze({
  zoomIn: { key: '+', mod: true },
  zoomOut: { key: '−', mod: true },
  zoomReset: { key: '0', mod: true },
});

const KEYS: Readonly<Record<string, ViewAction>> = {
  '+': 'zoomIn',
  '=': 'zoomIn',
  '-': 'zoomOut',
  _: 'zoomOut',
  '0': 'zoomReset',
};
const CODES: Readonly<Record<string, ViewAction>> = {
  Equal: 'zoomIn',
  NumpadAdd: 'zoomIn',
  Minus: 'zoomOut',
  NumpadSubtract: 'zoomOut',
  Digit0: 'zoomReset',
  Numpad0: 'zoomReset',
};

/** The zoom key `event` is, or undefined: Ctrl/Cmd, no Alt; Shift is allowed (+ needs it). */
export function viewAction(event: KeyPress): ViewAction | undefined {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return undefined;
  return (event.code && CODES[event.code]) || KEYS[event.key];
}
