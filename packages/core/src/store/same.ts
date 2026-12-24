/**
 * Whether two JSON values hold the same data. The order of properties does not matter, and an
 * undefined property counts as a missing one. Versions of a document share what did not change
 * between them, so comparing two of them only looks into what did. Numbers may be `tolerance`
 * apart; by default they have to be equal.
 */
export function same(a: unknown, b: unknown, tolerance = 0): boolean {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= tolerance;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, i) => same(item, b[i], tolerance));
  }
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  return (
    Object.keys(x).every((key) => same(x[key], y[key], tolerance)) &&
    Object.keys(y).every((key) => Object.hasOwn(x, key) || y[key] === undefined)
  );
}
