// The seeded randomness everything drawn by hand takes its wobble from: shapes, lines, tables and
// to-do checkboxes. The same seed gives the same numbers in every engine, so a hand-drawn element
// looks the same every time it is drawn and in every export.

export type Rand = () => number;

/**
 * A pseudo-random generator (mulberry32) seeded with `seed`: numbers in [0, 1), the same seed
 * giving the same numbers, in every engine.
 */
export function seededRandom(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random offset in −`amount`..`amount`. */
export const jit = (rand: Rand, amount: number): number => (rand() * 2 - 1) * amount;
