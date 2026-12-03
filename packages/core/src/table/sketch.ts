// Seeded, slightly hand-drawn lines for a table's grid, as the prototype draws them: the same
// seed always gives the same wobble, so a table looks the same after a reload or an export.

import { num } from '../render/svg';

/** A seeded random number generator (mulberry32): numbers in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Random = () => number;
type Pt = readonly [number, number];

/** A random offset in −`amount`..`amount`. */
const jitter = (random: Random, amount: number) => (random() * 2 - 1) * amount;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const pt = (x: number, y: number) => `${num(x)} ${num(y)}`;

/** A straight line, or with `hand` a slightly bowed one with loose ends. */
export function sketchLine(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  random: Random,
  hand: boolean,
): string {
  if (!hand) return `M${pt(x1, y1)}L${pt(x2, y2)}`;
  const length = Math.hypot(x2 - x1, y2 - y1) || 1;
  const amount = clamp(length * 0.012, 0.6, 2.4);
  const nx = -(y2 - y1) / length;
  const ny = (x2 - x1) / length;
  const bow = jitter(random, amount);
  return (
    `M${pt(x1 + jitter(random, 0.8), y1 + jitter(random, 0.8))}` +
    `Q${pt((x1 + x2) / 2 + nx * bow, (y1 + y2) / 2 + ny * bow)} ` +
    pt(x2 + jitter(random, 0.8), y2 + jitter(random, 0.8))
  );
}

/** A closed outline through `points`, each side a little bowed, overshooting where it closes. */
export function sketchPolygon(points: readonly Pt[], random: Random, amount: number): string {
  const [first, second] = points as [Pt, Pt];
  let d = `M${pt(first[0] + jitter(random, amount), first[1] + jitter(random, amount))}`;
  for (let i = 0; i < points.length; i++) {
    const p = points[i] as Pt;
    const q = points[(i + 1) % points.length] as Pt;
    const mx = (p[0] + q[0]) / 2 + jitter(random, amount * 1.3);
    const my = (p[1] + q[1]) / 2 + jitter(random, amount * 1.3);
    d += `Q${pt(mx, my)} ${pt(q[0], q[1])}`;
  }
  const length = Math.hypot(second[0] - first[0], second[1] - first[1]) || 1;
  const over = Math.min(9, length * 0.08);
  return `${d}L${pt(
    first[0] + ((second[0] - first[0]) / length) * over + jitter(random, amount * 0.5),
    first[1] + ((second[1] - first[1]) / length) * over + jitter(random, amount * 0.5),
  )}`;
}

/** The corners of a box, each moved up to `amount` px at random. */
export function jitteredCorners(
  x: number,
  y: number,
  width: number,
  height: number,
  random: Random,
  amount: number,
): Pt[] {
  return [
    [x, y],
    [x + width, y],
    [x + width, y + height],
    [x, y + height],
  ].map(([px, py]) => [
    (px as number) + jitter(random, amount),
    (py as number) + jitter(random, amount),
  ]);
}
