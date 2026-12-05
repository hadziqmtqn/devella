// The navigation shortcuts from the spec (Navigasi, Antarmuka editor): Ctrl/Cmd + F opens the find
// bar and Ctrl/Cmd + \ opens or closes the settings panel. The built-in UI reads this table
// (ui/find-bar/, ui/settings-panel/); without the UI the browser keeps the keys.

import type { KeyPress, Shortcut } from './editing';

export type NavAction = 'find' | 'settings';

export const NAV_SHORTCUTS: Readonly<Record<NavAction, Shortcut>> = Object.freeze({
  find: { key: 'F', mod: true },
  settings: { key: '\\', mod: true },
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
