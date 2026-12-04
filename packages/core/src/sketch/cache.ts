// Drawn paths kept by what they depend on (spec, "Performa": cache path). Ink outlines take a
// little work, so each drawing is worked out once and reused until its geometry changes.

/** Paths kept per cache; the oldest go first. 2,000 elements and their edits fit. */
export const PATH_CACHE_LIMIT = 5000;

/** A map from a geometry key to what was drawn from it, keeping at most `limit` entries. */
export class PathCache<T> {
  readonly #limit: number;
  readonly #entries = new Map<string, T>();

  constructor(limit: number = PATH_CACHE_LIMIT) {
    this.#limit = limit;
  }

  /** What `key` drew before, or what `make` draws now (then kept). */
  get(key: string, make: () => T): T {
    const found = this.#entries.get(key);
    if (found !== undefined) return found;
    const value = make();
    if (this.#entries.size >= this.#limit) {
      this.#entries.delete(this.#entries.keys().next().value as string);
    }
    this.#entries.set(key, value);
    return value;
  }

  get size(): number {
    return this.#entries.size;
  }

  clear(): void {
    this.#entries.clear();
  }
}
