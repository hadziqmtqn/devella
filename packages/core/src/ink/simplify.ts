// Fewer points for a finished stroke (spec, "Performa": "Simplifikasi titik"): Ramer-Douglas-Peucker
// with a small tolerance keeps the shape and drops points on nearly straight runs. Whole tuples are
// kept, so a pen point keeps its pressure. Pure.

import { distanceToSegment } from '../model/geometry';

type Tuple = readonly number[];

const at = (p: Tuple) => ({ x: p[0] ?? 0, y: p[1] ?? 0 });

/** `points` without those within `tolerance` of the line their kept neighbours make. */
export function simplify<T extends Tuple>(points: readonly T[], tolerance: number): T[] {
  const n = points.length;
  if (n <= 2) return points.slice();
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const runs: [number, number][] = [[0, n - 1]];
  while (runs.length > 0) {
    const [first, last] = runs.pop() as [number, number];
    const a = at(points[first] as T);
    const b = at(points[last] as T);
    let far = -1;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = distanceToSegment(at(points[i] as T), a, b);
      if (d > far) {
        far = d;
        index = i;
      }
    }
    if (far > tolerance) {
      keep[index] = 1;
      runs.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep[i] === 1);
}
