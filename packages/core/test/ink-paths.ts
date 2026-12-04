// Reading ink back: the closed polygons of an ink path, and which way each is wound.

import type { P } from '../src/sketch';

/** The closed polygons of an ink path. */
export function polygons(d: string): P[][] {
  return d
    .split('M')
    .filter(Boolean)
    .map((sub) =>
      sub
        .replace(/Z$/, '')
        .split('L')
        .map((pair) => pair.trim().split(' ').map(Number) as P),
    );
}

/** Signed area of a polygon: positive when wound clockwise on screen (y down). */
export function area(poly: readonly P[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i] as P;
    const q = poly[(i + 1) % poly.length] as P;
    sum += p[0] * q[1] - q[0] * p[1];
  }
  return sum / 2;
}
