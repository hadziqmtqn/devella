// Hand-drawn strokes for shapes, without a DOM: a generator seeded with the shape's `seed`, so a
// shape wobbles the same way every time it is drawn and in every export, and the curves and
// polygons its outline is drawn with.

import { num } from '../render/svg';

/**
 * A pseudo-random generator (mulberry32) seeded with `seed`: the same seed gives the same
 * numbers, in every engine.
 */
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

export type Rand = () => number;
/** A point, [x, y]. */
export type P = [number, number];

/** A random offset in −`amount`..`amount`. */
export const jit = (rand: Rand, amount: number): number => (rand() * 2 - 1) * amount;
/** A point as SVG path data. */
export const pt = (p: P): string => `${num(p[0])} ${num(p[1])}`;
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** A smooth curve through the points (Catmull-Rom as cubic Béziers). */
export function catmull(points: P[]): string {
  let d = `M${pt(points[0] as P)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i] as P;
    const p0 = points[i - 1] ?? p1;
    const p2 = points[i + 1] as P;
    const p3 = points[i + 2] ?? p2;
    d += `C${pt([p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6])} ${pt([
      p2[0] - (p3[0] - p1[0]) / 6,
      p2[1] - (p3[1] - p1[1]) / 6,
    ])} ${pt(p2)}`;
  }
  return d;
}

/** A closed polygon drawn by hand: each side bows a little, and the pen runs on past the start. */
export function handPolygon(points: P[], rand: Rand, a: number): string {
  const first = points[0] as P;
  let d = `M${pt([first[0] + jit(rand, a), first[1] + jit(rand, a)])}`;
  for (let i = 0; i < points.length; i++) {
    const p = points[i] as P;
    const q = points[(i + 1) % points.length] as P;
    const mid: P = [(p[0] + q[0]) / 2 + jit(rand, a * 1.3), (p[1] + q[1]) / 2 + jit(rand, a * 1.3)];
    d += `Q${pt(mid)} ${pt(q)}`;
  }
  const next = points[1] as P;
  const len = Math.hypot(next[0] - first[0], next[1] - first[1]) || 1;
  const over = Math.min(9, len * 0.08);
  return `${d}L${pt([
    first[0] + ((next[0] - first[0]) / len) * over + jit(rand, a * 0.5),
    first[1] + ((next[1] - first[1]) / len) * over + jit(rand, a * 0.5),
  ])}`;
}

/**
 * Points around a rounded rectangle, clockwise from the top-right corner. With `sides`, three
 * points along each straight side too; with `rand`, each point wobbles: barely on the arcs, a
 * little more on the sides.
 */
export function roundRectPoints(
  w: number,
  h: number,
  r: number,
  sides: boolean,
  rand: Rand | null,
  a: number,
): P[] {
  const out: P[] = [];
  const corners: [number, number, number][] = [
    [w - r, r, -Math.PI / 2],
    [w - r, h - r, 0],
    [r, h - r, Math.PI / 2],
    [r, r, Math.PI],
  ];
  const wob = (k: number) => (rand ? jit(rand, a * k) : 0);
  corners.forEach(([ox, oy, a0], i) => {
    for (let k = 0; k <= 4; k++) {
      const t = a0 + (k / 4) * (Math.PI / 2);
      out.push([ox + r * Math.cos(t) + wob(0.15), oy + r * Math.sin(t) + wob(0.15)]);
    }
    if (!sides) return;
    const [nx, ny] = corners[(i + 1) % 4] as [number, number, number];
    const t1 = a0 + Math.PI / 2;
    const sx = ox + r * Math.cos(t1);
    const sy = oy + r * Math.sin(t1);
    const ex = nx + r * Math.cos(t1);
    const ey = ny + r * Math.sin(t1);
    for (const [u, k] of [
      [0.12, 0.25],
      [0.5, 0.6],
      [0.88, 0.25],
    ] as const) {
      out.push([sx + (ex - sx) * u + wob(k), sy + (ey - sy) * u + wob(k)]);
    }
  });
  return out;
}

/** A closed polygon through the points, straight sides. */
export const polygonPath = (points: P[]): string => `M${points.map(pt).join('L')}Z`;
