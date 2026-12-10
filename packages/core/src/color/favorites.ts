// Favourite colours: the colours a user saved from a colour picker, one list shared by every
// palette and kept in the document (`favColors`), so they travel with the file. Recent colours
// are not here: they stay on the device. Pure functions over the list.

/** At most this many favourites; saving one more drops the oldest. */
export const FAVORITES_MAX = 24;

const HEX6 = /^#[0-9a-f]{6}$/;

/** `color` as a favourite (`#rrggbb`, lower case), or null when it is not a six-digit hex. */
export function favoriteColor(color: string): string | null {
  const value = color.trim().toLowerCase();
  return HEX6.test(value) ? value : null;
}

/** The list as saved: six-digit hex in lower case, each once, the newest last, at most 24. */
export function normalizeFavorites(list: readonly unknown[] | undefined): string[] {
  const out: string[] = [];
  for (const item of list ?? []) {
    const color = typeof item === 'string' ? favoriteColor(item) : null;
    if (!color) continue;
    const at = out.indexOf(color);
    if (at >= 0) out.splice(at, 1);
    out.push(color);
  }
  return out.slice(-FAVORITES_MAX);
}

/** The list with `color` saved last (moved there if it was in it already). */
export function withFavorite(list: readonly string[], color: string): string[] {
  const value = favoriteColor(color);
  return value ? normalizeFavorites([...list, value]) : [...list];
}

/** The list without `color`. */
export function withoutFavorite(list: readonly string[], color: string): string[] {
  const value = favoriteColor(color);
  return list.filter((c) => c !== value);
}
