// Curves as points, and polylines measured, evened out and cut: what an ink stroke is laid along.
// Pure maths on [x, y] pairs, without a DOM (the prototype's `qPts`, `cPts`, `catmullPts`,
// `resample`, `polyLength` and `slicePoly`).

import { num } from '../render/svg';

/** A point, [x, y]. */
export type P = [number, number];

/** A point as SVG path data. */
export const pt = (p: readonly number[]): string => `${num(p[0] as number)} ${num(p[1] as number)}`;

/** `n` + 1 points along the quadratic Bézier from `a` through `c` to `b`, both ends included. */
export function quadPoints(a: P, c: P, b: P, n: number): P[] {
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * a[0] + 2 * u * t * c[0] + t * t * b[0],
      u * u * a[1] + 2 * u * t * c[1] + t * t * b[1],
    ]);
  }
  return out;
}

/** `n` + 1 points along the cubic Bézier from `a` to `b` with controls `c1`, `c2`. */
export function cubicPoints(a: P, c1: P, c2: P, b: P, n: number): P[] {
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    const k0 = u * u * u;
    const k1 = 3 * u * u * t;
    const k2 = 3 * u * t * t;
    const k3 = t * t * t;
    out.push([
      k0 * a[0] + k1 * c1[0] + k2 * c2[0] + k3 * b[0],
      k0 * a[1] + k1 * c1[1] + k2 * c2[1] + k3 * b[1],
    ]);
  }
  return out;
}

/**
 * The smooth curve through `points` (Catmull-Rom as cubic Béziers, the curve `catmull` draws) as
 * points, `steps` per span.
 */
export function catmullPoints(points: readonly P[], steps: number): P[] {
  const out: P[] = [points[0] as P];
  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i] as P;
    const p0 = points[i - 1] ?? p1;
    const p2 = points[i + 1] as P;
    const p3 = points[i + 2] ?? p2;
    const c1: P = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: P = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    const span = cubicPoints(p1, c1, c2, p2, steps);
    for (let k = 1; k < span.length; k++) out.push(span[k] as P);
  }
  return out;
}

/**
 * Points every `step` px along a polyline, from its first point; its last point too, unless the
 * last even step lands within 0.3 steps of it.
 */
export function resample(points: readonly P[], step: number): P[] {
  const first = points[0] as P;
  const out: P[] = [[first[0], first[1]]];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as P;
    const b = points[i] as P;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = step - carry;
    while (t <= length) {
      out.push([a[0] + ((b[0] - a[0]) * t) / length, a[1] + ((b[1] - a[1]) * t) / length]);
      t += step;
    }
    carry = length - (t - step);
  }
  const last = points[points.length - 1] as P;
  const q = out[out.length - 1] as P;
  if (Math.hypot(last[0] - q[0], last[1] - q[1]) > step * 0.3) out.push([last[0], last[1]]);
  return out;
}

/** The length of a polyline. */
export function polyLength(points: readonly P[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as P;
    const b = points[i] as P;
    sum += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return sum;
}

/** The part of a polyline between two fractions of its length, 0 ≤ `t0` ≤ `t1` ≤ 1. */
export function slicePoly(points: readonly P[], t0: number, t1: number): P[] {
  const total = polyLength(points);
  const from = total * t0;
  const to = total * t1;
  const out: P[] = [];
  let s = 0;
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1] as P;
    const q = points[i] as P;
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const at = (d: number): P => [
      p[0] + ((q[0] - p[0]) * (d - s)) / (length || 1),
      p[1] + ((q[1] - p[1]) * (d - s)) / (length || 1),
    ];
    if (!out.length && s + length >= from) out.push(at(from));
    if (out.length && s + length >= to) {
      out.push(at(to));
      break;
    }
    if (out.length) out.push([q[0], q[1]]);
    s += length;
  }
  return out;
}
