// The navigation shortcuts from the spec (Navigasi): Ctrl/Cmd + F opens the find bar. The built-in
// UI reads this table (ui/find-bar/); without the UI the browser's own find stays on the key.

import type { KeyPress, Shortcut } from './editing';

export type NavAction = 'find';

export const NAV_SHORTCUTS: Readonly<Record<NavAction, Shortcut>> = Object.freeze({
  find: { key: 'F', mod: true },
});

/** The navigation shortcut `event` is, or undefined. Modifiers must match exactly. */
export function navAction(event: KeyPress): NavAction | undefined {
  const mod = event.ctrlKey || event.metaKey;
  for (const action of Object.keys(NAV_SHORTCUTS) as NavAction[]) {
    const s = NAV_SHORTCUTS[action];
    if (!!s.mod !== mod || !!s.shift !== event.shiftKey || !!s.alt !== event.altKey) continue;
    if (event.key.toUpperCase() === s.key) return action;
  }
  return undefined;
}
