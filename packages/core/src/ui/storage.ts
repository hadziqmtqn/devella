// Where the built-in UI keeps the preferences it remembers: the host's storage (the `preferences`
// editor option) or, without one, the page's localStorage. Null where there is neither, or the
// browser refuses localStorage (a sandboxed frame, a worker): then nothing is remembered.

/**
 * Where the built-in UI keeps what it remembers between visits, for the `preferences` editor
 * option. The UI reads and writes these keys, each a string:
 *
 * - `devella-stickers-v1`: the user's own stickers ("Save as sticker"), JSON
 * - `devella-recent-colors`: the colours used last in the tool strip and settings panel, JSON
 * - `devella-theme`: the theme picked in the UI (`system`, `light` or `dark`)
 * - `devella-panel-pinned`: whether the settings panel is pinned (`1` or `0`)
 * - `devella-colors-open`: which colour rows of the settings panel are unfolded, JSON
 *
 * `getItem` answers null for a key it does not have. Both are called synchronously and `setItem`
 * must not throw: a storage that saves elsewhere (a file, a server) keeps a copy in memory and
 * writes it out in the background. Editors given the same storage share these, saved stickers
 * included. `localStorage` fits as it is.
 */
export interface PreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The host's `preferences`, else the page's localStorage, else null. */
export function uiStorage(
  root: HTMLElement,
  preferences: PreferenceStorage | undefined,
): PreferenceStorage | null {
  return preferences ?? browserStorage(root);
}

export function browserStorage(root: HTMLElement): PreferenceStorage | null {
  try {
    return root.ownerDocument.defaultView?.localStorage ?? null;
  } catch {
    return null;
  }
}
