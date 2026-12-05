// The text format shortcuts from the spec's list, for typing in a text box or sticky note:
// Ctrl/Cmd + B bold, Ctrl/Cmd + U underline, Ctrl/Cmd + K the link box, Ctrl/Cmd + Shift + 7 a
// numbered list and Ctrl/Cmd + Shift + 8 a bulleted one. One table for the rich text surface
// (richtext/surface.ts) and the format bubble that shows them (ui/format-bubble).

import type { KeyPress, Shortcut } from './editing';

export type TextAction = 'bold' | 'underline' | 'link' | 'numbered' | 'bulleted';

export const TEXT_SHORTCUTS: Readonly<Record<TextAction, Shortcut>> = Object.freeze({
  bold: { key: 'B', mod: true },
  underline: { key: 'U', mod: true },
  link: { key: 'K', mod: true },
  numbered: { key: '7', mod: true, shift: true },
  bulleted: { key: '8', mod: true, shift: true },
});

const ACTIONS = Object.keys(TEXT_SHORTCUTS) as TextAction[];

/**
 * The text format shortcut `event` is, or undefined. Modifiers must match exactly. Digits are
 * read from `code` too: with Shift the key types a sign (`&`, `*`) that differs per layout.
 */
export function textAction(event: KeyPress): TextAction | undefined {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return undefined;
  for (const action of ACTIONS) {
    const s = TEXT_SHORTCUTS[action];
    if (!!s.shift !== event.shiftKey) continue;
    const key = s.key;
    const hit = /^\d$/.test(key)
      ? event.code === `Digit${key}` || event.key === key
      : event.key.toUpperCase() === key;
    if (hit) return action;
  }
  return undefined;
}
