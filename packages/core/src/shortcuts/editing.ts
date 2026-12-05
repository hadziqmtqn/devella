// The editing shortcuts from the spec's list: Ctrl/Cmd + X, C and V cut, copy and paste, Ctrl/Cmd
// + D duplicates, Ctrl/Cmd + G groups and Ctrl/Cmd + Shift + G ungroups, Ctrl/Cmd + Alt + C and V
// copy and paste style, Ctrl/Cmd + Z undoes and Ctrl/Cmd + Shift + Z redoes; Enter edits and
// Delete deletes. One table for the key handler (selection/keys.ts) and the menus that show them
// (ui/context-menu/shortcuts.ts). Single-key tool shortcuts are in tools.ts: they never take
// Ctrl/Cmd, so C and G (to-do list, table) never clash with copy and group.

/** A keyboard shortcut: `mod` is Cmd on a Mac and Ctrl elsewhere. */
export interface Shortcut {
  /** A letter, or `Delete` or `Enter`. */
  key: string;
  mod?: boolean;
  shift?: boolean;
  alt?: boolean;
}

export type EditAction =
  | 'edit'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'duplicate'
  | 'copyStyle'
  | 'pasteStyle'
  | 'group'
  | 'ungroup'
  | 'undo'
  | 'redo'
  | 'delete';

export const EDIT_SHORTCUTS: Readonly<Record<EditAction, Shortcut>> = Object.freeze({
  edit: { key: 'Enter' },
  cut: { key: 'X', mod: true },
  copy: { key: 'C', mod: true },
  paste: { key: 'V', mod: true },
  duplicate: { key: 'D', mod: true },
  copyStyle: { key: 'C', mod: true, alt: true },
  pasteStyle: { key: 'V', mod: true, alt: true },
  group: { key: 'G', mod: true },
  ungroup: { key: 'G', mod: true, shift: true },
  undo: { key: 'Z', mod: true },
  redo: { key: 'Z', mod: true, shift: true },
  delete: { key: 'Delete' },
});

/** The keys of a keydown that `editAction` reads. */
export interface KeyPress {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

// The Ctrl/Cmd shortcuts, checked against a key press.
const MOD_ACTIONS = (Object.keys(EDIT_SHORTCUTS) as EditAction[]).filter(
  (action) => EDIT_SHORTCUTS[action].mod,
);

/**
 * The Ctrl/Cmd shortcut `event` is, or undefined. Modifiers must match exactly. With Alt the
 * letter is read from `code`: on a Mac, Option changes the letter a key types.
 */
export function editAction(event: KeyPress): EditAction | undefined {
  if (!(event.ctrlKey || event.metaKey)) return undefined;
  for (const action of MOD_ACTIONS) {
    const s = EDIT_SHORTCUTS[action];
    if (!!s.shift !== event.shiftKey || !!s.alt !== event.altKey) continue;
    const letter = s.alt ? event.code === `Key${s.key}` : event.key.toUpperCase() === s.key;
    if (letter) return action;
  }
  return undefined;
}
