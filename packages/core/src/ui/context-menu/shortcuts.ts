// Shortcuts next to menu items, from the spec's list, written the platform's way: ⌘⇧D on a Mac,
// Ctrl+Shift+D elsewhere.

import type { Translate } from '../../i18n';
import { EDIT_SHORTCUTS } from '../../shortcuts/editing';
import type { Shortcut } from './model';

/** The spec's shortcuts the menu shows (from the one registry, shortcuts/editing.ts). */
export const SHORTCUTS: Readonly<
  Record<
    | 'edit'
    | 'cut'
    | 'copy'
    | 'paste'
    | 'duplicate'
    | 'copyStyle'
    | 'pasteStyle'
    | 'group'
    | 'ungroup'
    | 'delete',
    Shortcut
  >
> = EDIT_SHORTCUTS;

const MAC_KEYS: Record<string, string> = { Delete: '⌫', Enter: '↩' };

/** Whether `platform` (`navigator.platform`, or the user agent) is a Mac, iPhone or iPad. */
export function isApple(platform: string | undefined): boolean {
  return /mac|iphone|ipad|ipod/i.test(platform ?? '');
}

/** How `shortcut` is written on this platform. */
export function formatShortcut(shortcut: Shortcut, mac: boolean, t: Translate): string {
  if (mac) {
    const key = MAC_KEYS[shortcut.key] ?? shortcut.key.toUpperCase();
    return `${shortcut.alt ? '⌥' : ''}${shortcut.shift ? '⇧' : ''}${shortcut.mod ? '⌘' : ''}${key}`;
  }
  const parts: string[] = [];
  if (shortcut.mod) parts.push(t('key.ctrl'));
  if (shortcut.alt) parts.push(t('key.alt'));
  if (shortcut.shift) parts.push(t('key.shift'));
  if (shortcut.key === 'Delete') parts.push(t('key.delete'));
  else if (shortcut.key === 'Enter') parts.push(t('key.enter'));
  else parts.push(shortcut.key.toUpperCase());
  return parts.join('+');
}

/** `shortcut` for `aria-keyshortcuts`, for example `Meta+D` or `Control+D`. */
export function ariaShortcut(shortcut: Shortcut, mac: boolean): string {
  const parts: string[] = [];
  if (shortcut.mod) parts.push(mac ? 'Meta' : 'Control');
  if (shortcut.alt) parts.push('Alt');
  if (shortcut.shift) parts.push('Shift');
  parts.push(shortcut.key.length === 1 ? shortcut.key.toUpperCase() : shortcut.key);
  return parts.join('+');
}
