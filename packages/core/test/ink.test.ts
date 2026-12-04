// The ink module without a DOM: pen strokes that taper, wound one way, seeded; box sides that run
// past their corners; the second pass; and the curve sampling they are laid along.

import { describe, expect, test } from 'vitest';
import {
  catmullPoints,
  INK_SHAPES,
  INK_STEP,
  inkRetrace,
  inkSides,
  inkStroke,
  loopInk,
  overshoot,
  type P,
  polygonInk,
  polyLength,
  quadPoints,
  resample,
  retraceSpan,
  seededRandom,
  slicePoly,
} from '../src/sketch';
import { area, polygons } from './ink-paths';

const perimeter = (poly: readonly P[]) => polyLength([...poly, poly[0] as P]);

describe('inkStroke', () => {
  const straight: P[] = [
    [0, 0],
    [200, 0],
  ];

  test('tapers: thin where the pen lands and lifts, fuller in the middle', () => {
    const [poly] = polygons(inkStroke(straight, 10, seededRandom(5)));
    const halfAt = (x0: number, x1: number) =>
      (poly as P[]).filter(([x]) => x >= x0 && x <= x1).map(([, y]) => Math.abs(y));
    // Ends: 30% of the width at most, ± 14% breathing.
    for (const end of [...halfAt(-1, 1), ...halfAt(199, 201)]) {
      expect(end).toBeLessThanOrEqual(5 * 0.3 * 1.14 + 0.01);
    }
    // Middle: the full width, ± 14%.
    for (const mid of halfAt(90, 110)) {
      expect(mid).toBeGreaterThanOrEqual(5 * 0.86 - 0.01);
      expect(mid).toBeLessThanOrEqual(5 * 1.14 + 0.01);
    }
  });

  test('the width breathes along the stroke', () => {
    const [poly] = polygons(inkStroke(straight, 10, seededRandom(5)));
    const middle = (poly as P[]).filter(([x, y]) => x > 50 && x < 150 && y > 0).map(([, y]) => y);
    expect(Math.max(...middle) - Math.min(...middle)).toBeGreaterThan(0.5);
  });

  test('is wound clockwise on screen whichever way the line runs', () => {
    const runs: P[][] = [
      straight,
      [
        [200, 0],
        [0, 0],
      ],
      [
        [0, 0],
        [0, 150],
      ],
      [
        [0, 150],
        [0, 0],
      ],
      quadPoints([0, 0], [100, 120], [200, 0], 20),
      quadPoints([200, 0], [100, -120], [0, 0], 20),
    ];
    for (const run of runs) {
      const [poly] = polygons(inkStroke(run, 3, seededRandom(9)));
      expect(area(poly as P[])).toBeGreaterThan(0);
    }
  });

  test('the same seed draws the same stroke, another seed another', () => {
    const curve = quadPoints([0, 0], [80, 40], [160, 0], 16);
    const a = inkStroke(curve, 2.6, seededRandom(11));
    expect(inkStroke(curve, 2.6, seededRandom(11))).toBe(a);
    expect(inkStroke(curve, 2.6, seededRandom(12))).not.toBe(a);
  });

  test('a stroke shorter than a point draws nothing', () => {
    expect(
      inkStroke(
        [
          [0, 0],
          [0.5, 0],
        ],
        3,
        seededRandom(1),
      ),
    ).toBe('');
  });

  test('a line keeps more width at its ends than the second pass', () => {
    const endHalf = (d: string) => Math.abs((polygons(d)[0] as P[])[0]?.[1] ?? 0);
    const line = endHalf(inkStroke(straight, 10, seededRandom(3), INK_SHAPES.line));
    const retrace = endHalf(inkStroke(straight, 10, seededRandom(3), INK_SHAPES.retrace));
    expect(line).toBeGreaterThan(retrace);
  });
});

describe('box sides and the second pass', () => {
  const box: P[] = [
    [0, 0],
    [200, 0],
    [200, 100],
    [0, 100],
  ];

  test('a side runs 1–5 px past its start and 1.5–6.5 px past its end, at most 6% of it', () => {
    const rand = seededRandom(17);
    for (const length of [10, 30, 100, 400]) {
      for (let i = 0; i < 200; i++) {
        const [o1, o2] = overshoot(length, rand);
        expect(o1).toBeGreaterThanOrEqual(Math.min(length * 0.06, 1));
        expect(o1).toBeLessThanOrEqual(Math.min(length * 0.06, 5));
        expect(o2).toBeGreaterThanOrEqual(Math.min(length * 0.06, 1.5));
        expect(o2).toBeLessThanOrEqual(Math.min(length * 0.06, 6.5));
      }
    }
  });

  test('each side of a box is its own stroke, running past its corners', () => {
    const width = 2.64;
    const sides = polygons(inkSides(box, seededRandom(4), 0, width));
    expect(sides).toHaveLength(4);
    const top = sides[0] as P[];
    const xs = top.map(([x]) => x);
    // Past both corners, by no more than the overshoot and the pen's width.
    expect(Math.min(...xs)).toBeLessThan(0);
    expect(Math.min(...xs)).toBeGreaterThan(-5 - width);
    expect(Math.max(...xs)).toBeGreaterThan(200);
    expect(Math.max(...xs)).toBeLessThan(200 + 6.5 + width);
    for (const side of sides) expect(area(side)).toBeGreaterThan(0);
  });

  test('the second pass starts anywhere and covers its span of the outline', () => {
    const rand = seededRandom(23);
    for (let i = 0; i < 500; i++) {
      const [start, length] = retraceSpan(rand, [0.25, 0.45]);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(start).toBeLessThan(1);
      expect(length).toBeGreaterThanOrEqual(0.25);
      expect(length).toBeLessThan(0.45);
    }
    // Drawn, it covers 25–45% of the 600 px box, wrapping past the start when it must.
    const loop = [...box, box[0] as P];
    for (let seed = 1; seed <= 40; seed++) {
      const polys = polygons(inkRetrace(loop, seededRandom(seed), 1, 1.5, [0.25, 0.45]));
      expect(polys).toHaveLength(1);
      // A thin stroke's outline is about twice its length.
      const covered = perimeter(polys[0] as P[]) / 2;
      expect(covered).toBeGreaterThan(600 * 0.25 - 6);
      expect(covered).toBeLessThan(600 * 0.45 + 6);
    }
  });

  test('a box is four sides and a second pass; a round outline one stroke and a second pass', () => {
    expect(polygons(polygonInk(box, seededRandom(2), 1.8, 2.64))).toHaveLength(5);
    const ring: P[] = [];
    for (let k = 0; k <= 22; k++) {
      const t = (k / 22) * (Math.PI * 2 + 0.32);
      ring.push([60 + 50 * Math.cos(t), 40 + 30 * Math.sin(t)]);
    }
    const drawn = polygons(loopInk(ring, seededRandom(2), 1.5, 2.64));
    expect(drawn).toHaveLength(2);
    for (const poly of drawn) expect(area(poly)).toBeGreaterThan(0);
  });

  test('the same seed draws the same box', () => {
    const a = polygonInk(box, seededRandom(31), 2, 2.64);
    expect(polygonInk(box, seededRandom(31), 2, 2.64)).toBe(a);
    expect(polygonInk(box, seededRandom(32), 2, 2.64)).not.toBe(a);
  });
});

describe('sampling', () => {
  test('resample lays points every step along a polyline, ends kept', () => {
    const path: P[] = [
      [0, 0],
      [10, 0],
      [10, 10],
    ];
    const out = resample(path, INK_STEP);
    expect(out[0]).toEqual([0, 0]);
    expect(out[out.length - 1]).toEqual([10, 10]);
    for (let i = 1; i < out.length - 1; i++) {
      const a = out[i - 1] as P;
      const b = out[i] as P;
      // Along the path: 4 px, or a little less across the corner.
      expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeLessThanOrEqual(INK_STEP + 1e-9);
      expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeGreaterThan(INK_STEP * 0.7);
    }
  });

  test('slicePoly cuts out a share of a polyline by length', () => {
    const path: P[] = [
      [0, 0],
      [50, 0],
      [100, 0],
    ];
    const part = slicePoly(path, 0.25, 0.75);
    expect(part[0]).toEqual([25, 0]);
    expect(part[part.length - 1]).toEqual([75, 0]);
    expect(polyLength(part)).toBeCloseTo(50);
  });

  test('curves as points: quadratic and Catmull-Rom through their ends', () => {
    const q = quadPoints([0, 0], [50, 50], [100, 0], 10);
    expect(q).toHaveLength(11);
    expect(q[5]).toEqual([50, 25]);
    const c = catmullPoints(
      [
        [0, 0],
        [50, 20],
        [100, 0],
      ],
      6,
    );
    expect(c).toHaveLength(13);
    expect(c[6]).toEqual([50, 20]);
    expect(c[12]).toEqual([100, 0]);
  });
});
