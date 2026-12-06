// The editor's theme setting and how it resolves to light or dark. Pure: the controller
// (controller.ts) watches the system and applies the result.

import type { Tone } from '../color';

/** `system` follows the system's light or dark mode, live; `light` and `dark` force one. */
export type ThemeSetting = 'system' | 'light' | 'dark';

export const THEME_SETTINGS: readonly ThemeSetting[] = ['system', 'light', 'dark'];

/**
 * A setting from an option, an attribute or storage, or null when `value` is none. `auto` (the
 * spec's name for it) is read as `system`.
 */
export function parseTheme(value: unknown): ThemeSetting | null {
  if (value === 'auto') return 'system';
  return THEME_SETTINGS.includes(value as ThemeSetting) ? (value as ThemeSetting) : null;
}

/** Like `parseTheme`, but a value that is not a theme throws. */
export function checkTheme(value: unknown): ThemeSetting {
  const theme = parseTheme(value);
  if (theme === null) throw new Error(`Unknown theme: ${String(value)}`);
  return theme;
}

/** Light or dark for `setting`, given whether the system is in dark mode. */
export function resolveTheme(setting: ThemeSetting, systemDark: boolean): Tone {
  if (setting === 'system') return systemDark ? 'dark' : 'light';
  return setting;
}
