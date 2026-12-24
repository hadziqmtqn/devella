/** Two numbers closer than this (a millionth of a pixel) differ by rounding only. */
const ROUNDING = 1e-6;

/**
 * Whether two JSON values hold the same data. Numbers may be a rounding error apart, which is what
 * a block resized and back can be left with. The order of properties does not matter, and an
 * undefined property counts as a missing one. Versions of a document share what did not change
 * between them, so comparing two of them only looks into what did.
 */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < ROUNDING;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, i) => same(item, b[i]));
  }
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  return (
    Object.keys(x).every((key) => same(x[key], y[key])) &&
    Object.keys(y).every((key) => Object.hasOwn(x, key) || y[key] === undefined)
  );
}
