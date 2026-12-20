// Recent custom colours of the tool strip: colours picked with the colour picker, newest first,
// at most three per list (pen, highlighter, tape, …), never one of the list's own swatches. Kept
// in the UI's preference storage (the `preferences` option, else localStorage, the prototype's
// key) when there is one; in memory otherwise.

/** The storage key, shared by every editor on the page. */
export const RECENT_KEY = 'devella-recent-colors';
/** How many recent colours a list keeps. */
export const MAX_RECENT = 3;

/** The part of `Storage` the recent colours use. */
export interface ColorStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const norm = (color: string) => color.trim().toLowerCase();

/** `list` with `color` added first: once, without the swatches in `presets`, at most three. */
export function withRecent(
  list: readonly string[],
  color: string,
  presets: readonly (string | null)[] = [],
): string[] {
  const skip = new Set(presets.filter((p): p is string => typeof p === 'string').map(norm));
  const out: string[] = [];
  for (const c of [norm(color), ...list.map(norm)]) {
    if (c === '' || skip.has(c) || out.includes(c)) continue;
    out.push(c);
    if (out.length === MAX_RECENT) break;
  }
  return out;
}

export class RecentColors {
  readonly #storage: ColorStorage | null;
  #lists: Record<string, string[]> | null = null;

  constructor(storage: ColorStorage | null) {
    this.#storage = storage;
  }

  /** The recent colours of `list`, newest first, without the swatches in `presets`. */
  get(list: string, presets: readonly (string | null)[] = []): string[] {
    const saved = this.#load()[list] ?? [];
    return saved.length === 0 ? [] : withRecent(saved.slice(1), saved[0] as string, presets);
  }

  /** Adds `color` to `list` first and keeps it. Returns the list now. */
  add(list: string, color: string, presets: readonly (string | null)[] = []): string[] {
    const lists = this.#load();
    const next = withRecent(lists[list] ?? [], color, presets);
    lists[list] = next;
    try {
      this.#storage?.setItem(RECENT_KEY, JSON.stringify(lists));
    } catch {
      // Storage full or not allowed: the colours stay for this page.
    }
    return next;
  }

  #load(): Record<string, string[]> {
    if (this.#lists) return this.#lists;
    let lists: Record<string, string[]> = {};
    try {
      const parsed: unknown = JSON.parse(this.#storage?.getItem(RECENT_KEY) ?? '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [key, value] of Object.entries(parsed)) {
          if (Array.isArray(value)) {
            lists[key] = value.filter(
              (c): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c),
            );
          }
        }
      }
    } catch {
      lists = {};
    }
    this.#lists = lists;
    return lists;
  }
}
