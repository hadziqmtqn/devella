// Outlines and fill patterns of rectangles, ellipses and diamonds as SVG path data, without a DOM.
// Neat shapes are exact; hand-drawn ones get a small wobble from a generator seeded with the
// shape's `seed`, scaled by its `wobble`, so a shape looks the same every time it is drawn and in
// every export. Our own paths, not rough.js, so they don't look scribbled (spec, "Rendering").
//
// Paths are in the shape's own frame, from (0, 0) to (width, height): moving a shape doesn't
// change them. They are cached by everything they depend on (spec, "Performa": cache path).

import type { ShapeElement } from '../model';
import { num } from '../render/svg';
import type { Frozen } from '../store';

/** Rectangle, ellipse and diamond: the shapes that enclose an area and can hold a label. */
export type BoxShapeKind = 'rect' | 'ellipse' | 'diamond';
export type FillStyle = NonNullable<ShapeElement['fillStyle']>;

/** Stroke width of shapes, px (the prototype's). */
export const SHAPE_STROKE = 2.2;
/** Space between pattern lines, px (spec: "jarak garis sekitar 7 px"). */
export const HATCH_GAP = 7;

/** What a shape's paths depend on. */
export interface ShapeGeometry {
  shape: BoxShapeKind;
  width: number;
  height: number;
  edges?: 'sharp' | 'round';
  strokeStyle: 'neat' | 'hand';
  wobble: number;
  seed: number;
}

export interface ShapePaths {
  /** The area inside the outline. */
  fill: string;
  /** The outline. Hand-drawn, it overlaps itself a little where it closes. */
  stroke: string;
}

export interface HatchPaths {
  /** Pattern lines (to stroke) or dots (to fill). Empty when the shape is too small for any. */
  d: string;
  dots: boolean;
  /** Stroke width of the lines. */
  width: number;
}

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

type Rand = () => number;
type P = [number, number];

const jit = (rand: Rand, amount: number) => (rand() * 2 - 1) * amount;
const pt = (p: P) => `${num(p[0])} ${num(p[1])}`;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The wobble factor a shape is drawn with: its `wobble`, 1 when unset, at most 3. */
export function wobbleOf(wobble: number | undefined): number {
  return typeof wobble === 'number' && Number.isFinite(wobble) ? clamp(wobble, 0, 3) : 1;
}

/**
 * Corner radius of a rectangle: round edges use 16% of the shorter side (8–48 px), also when
 * hand-drawn; sharp edges none. Without `edges`, a neat rectangle is slightly rounded and a
 * hand-drawn one sharp (the prototype's default).
 */
export function rectRadius(
  edges: ShapeGeometry['edges'],
  strokeStyle: ShapeGeometry['strokeStyle'],
  w: number,
  h: number,
): number {
  if (edges === 'round') return Math.min(clamp(Math.min(w, h) * 0.16, 8, 48), w / 2, h / 2);
  if (edges === 'sharp' || strokeStyle === 'hand') return 0;
  return Math.min(10, w / 4, h / 4);
}

// A smooth curve through the points (Catmull-Rom as cubic Béziers).
function catmull(points: P[]): string {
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

// A closed polygon drawn by hand: each side bows a little, and the pen runs on past the start.
function handPolygon(points: P[], rand: Rand, a: number): string {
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

// Points around a rounded rectangle, clockwise from the top-right corner. With `sides`, three
// points along each straight side too; with `rand`, each point wobbles: barely on the arcs, a
// little more on the sides.
function roundRectPoints(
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

const polygonPath = (points: P[]) => `M${points.map(pt).join('L')}Z`;

/** The corners of a diamond or (sharp) rectangle, clockwise from the top. */
function corners(shape: BoxShapeKind, w: number, h: number): P[] {
  return shape === 'diamond'
    ? [
        [w / 2, 0],
        [w, h / 2],
        [w / 2, h],
        [0, h / 2],
      ]
    : [
        [0, 0],
        [w, 0],
        [w, h],
        [0, h],
      ];
}

function computePaths(g: ShapeGeometry): ShapePaths {
  const w = Math.max(1, Math.abs(g.width));
  const h = Math.max(1, Math.abs(g.height));
  const hand = g.strokeStyle === 'hand';
  const rand = seededRandom(g.seed || 1);
  const wobble = wobbleOf(g.wobble);

  if (g.shape === 'ellipse') {
    const rx = w / 2;
    const ry = h / 2;
    const neat = `M0 ${num(ry)}A${num(rx)} ${num(ry)} 0 1 0 ${num(w)} ${num(ry)}A${num(rx)} ${num(ry)} 0 1 0 0 ${num(ry)}Z`;
    if (!hand) return { fill: neat, stroke: neat };
    // Around once and a little more, the radius breathing slowly with a touch of jitter.
    const a = clamp(Math.min(rx, ry) * 0.05, 0.8, 3.2) * wobble;
    const start = rand() * Math.PI * 2;
    const phase = rand() * Math.PI * 2;
    const sweep = Math.PI * 2 + 0.32;
    const n = 22;
    const points: P[] = [];
    for (let k = 0; k <= n; k++) {
      const t = start + (sweep * k) / n;
      const o = a * Math.sin(2 * t + phase) + jit(rand, a * 0.3);
      points.push([rx + (rx + o) * Math.cos(t), ry + (ry + o) * Math.sin(t)]);
    }
    return { fill: neat, stroke: catmull(points) };
  }

  const r = g.shape === 'rect' ? rectRadius(g.edges, g.strokeStyle, w, h) : 0;
  if (!hand) {
    if (!r) {
      const d = polygonPath(corners(g.shape, w, h));
      return { fill: d, stroke: d };
    }
    const d =
      `M${num(r)} 0H${num(w - r)}Q${num(w)} 0 ${num(w)} ${num(r)}V${num(h - r)}` +
      `Q${num(w)} ${num(h)} ${num(w - r)} ${num(h)}H${num(r)}Q0 ${num(h)} 0 ${num(h - r)}` +
      `V${num(r)}Q0 0 ${num(r)} 0Z`;
    return { fill: d, stroke: d };
  }
  const a = clamp(Math.min(w, h) * 0.03, 0.8, 3) * wobble;
  if (r) {
    // A smooth line through points along the rounded rectangle, overlapping where it closes.
    const points = roundRectPoints(w, h, r, true, rand, a);
    const closing = points.slice(0, 3);
    return { fill: polygonPath(points), stroke: catmull([...points, ...closing]) };
  }
  const points = corners(g.shape, w, h).map((p): P => [p[0] + jit(rand, a), p[1] + jit(rand, a)]);
  return { fill: polygonPath(points), stroke: handPolygon(points, rand, a) };
}

/** The convex outline `inset` px inside the shape's box, for patterns and hit tests. */
export function outlinePolygon(g: ShapeGeometry, inset = 0): P[] {
  const w = Math.max(1, Math.abs(g.width));
  const h = Math.max(1, Math.abs(g.height));
  const cx = w / 2;
  const cy = h / 2;
  const ax = Math.max(0.5, w / 2 - inset);
  const ay = Math.max(0.5, h / 2 - inset);
  if (g.shape === 'ellipse') {
    const out: P[] = [];
    for (let k = 0; k < 36; k++) {
      const t = (k / 36) * Math.PI * 2;
      out.push([cx + ax * Math.cos(t), cy + ay * Math.sin(t)]);
    }
    return out;
  }
  if (g.shape === 'diamond') {
    return [
      [cx, cy - ay],
      [cx + ax, cy],
      [cx, cy + ay],
      [cx - ax, cy],
    ];
  }
  const r = Math.max(0, rectRadius(g.edges, g.strokeStyle, w, h) - inset * 0.3);
  const box: P[] = [
    [cx - ax, cy - ay],
    [cx + ax, cy - ay],
    [cx + ax, cy + ay],
    [cx - ax, cy + ay],
  ];
  if (!r) return box;
  return roundRectPoints(2 * ax, 2 * ay, Math.min(r, ax, ay), false, null, 0).map(
    (p): P => [p[0] + cx - ax, p[1] + cy - ay],
  );
}

// Where the line p + t·d enters and leaves a convex polygon, or null when it misses (or only
// grazes it).
function chord(poly: P[], px: number, py: number, dx: number, dy: number): [number, number] | null {
  let t0 = Infinity;
  let t1 = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i] as P;
    const b = poly[(i + 1) % poly.length] as P;
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-9) continue;
    const qx = a[0] - px;
    const qy = a[1] - py;
    const t = (qx * ey - qy * ex) / den;
    const u = (qx * dy - qy * dx) / den;
    if (u < -1e-9 || u > 1 + 1e-9) continue;
    t0 = Math.min(t0, t);
    t1 = Math.max(t1, t);
  }
  return t1 - t0 > 1 ? [t0, t1] : null;
}

/** Whether (x, y) is inside the convex polygon `poly` (or on its edge). */
export function insidePolygon(poly: readonly (readonly number[])[], x: number, y: number): boolean {
  let pos = false;
  let neg = false;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i] as readonly number[];
    const b = poly[(i + 1) % poly.length] as readonly number[];
    const c =
      ((b[0] as number) - (a[0] as number)) * (y - (a[1] as number)) -
      ((b[1] as number) - (a[1] as number)) * (x - (a[0] as number));
    if (c > 0) pos = true;
    else if (c < 0) neg = true;
    if (pos && neg) return false;
  }
  return true;
}

const circlePath = (cx: number, cy: number, r: number) =>
  `M${num(cx - r)} ${num(cy)}a${num(r)} ${num(r)} 0 1 0 ${num(2 * r)} 0a${num(r)} ${num(r)} 0 1 0 ${num(-2 * r)} 0Z`;

function computeHatch(g: ShapeGeometry, style: Exclude<FillStyle, 'solid'>): HatchPaths {
  const rand = seededRandom((g.seed || 1) + 101);
  const hand = g.strokeStyle === 'hand';
  const poly = outlinePolygon(g, hand ? 4 : 3);
  const gap = hand ? HATCH_GAP + 0.5 : HATCH_GAP;
  const width = hand ? 1.8 : 1.4;
  let xs = Infinity;
  let ys = Infinity;
  let xe = -Infinity;
  let ye = -Infinity;
  for (const [x, y] of poly) {
    xs = Math.min(xs, x);
    ys = Math.min(ys, y);
    xe = Math.max(xe, x);
    ye = Math.max(ye, y);
  }
  let d = '';
  if (style === 'dots') {
    const step = HATCH_GAP * 1.25;
    for (let y = ys + step / 2, row = 0; y < ye; y += step, row++) {
      for (let x = xs + step / 4 + (row % 2 ? step / 2 : 0); x < xe; x += step) {
        const px = x + (hand ? jit(rand, 0.8) : 0);
        const py = y + (hand ? jit(rand, 0.8) : 0);
        if (insidePolygon(poly, px, py)) d += circlePath(px, py, 1.5);
      }
    }
    return { d, dots: true, width };
  }
  const cx = (xs + xe) / 2;
  const cy = (ys + ye) / 2;
  const half = Math.hypot(xe - xs, ye - ys) / 2;
  for (const deg of style === 'cross' ? [-41, 49] : [-41]) {
    const angle = (deg * Math.PI) / 180;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const nx = -dy;
    const ny = dx;
    for (let k = -half + gap / 2; k <= half; k += gap) {
      const px = cx + nx * k;
      const py = cy + ny * k;
      const c = chord(poly, px, py, dx, dy);
      if (!c) continue;
      const x1 = px + dx * c[0];
      const y1 = py + dy * c[0];
      const x2 = px + dx * c[1];
      const y2 = py + dy * c[1];
      if (!hand) {
        d += `M${num(x1)} ${num(y1)}L${num(x2)} ${num(y2)}`;
        continue;
      }
      // Each line drawn twice, each time with its own wobble, as rough.js does.
      for (let pass = 0; pass < 2; pass++) {
        const o = pass ? 1.6 : 1;
        const ax = x1 + jit(rand, o);
        const ay = y1 + jit(rand, o);
        const bx = x2 + jit(rand, o);
        const by = y2 + jit(rand, o);
        const bow = jit(rand, 1.6);
        d += `M${num(ax)} ${num(ay)}Q${num((ax + bx) / 2 + nx * bow)} ${num((ay + by) / 2 + ny * bow)} ${num(bx)} ${num(by)}`;
      }
    }
  }
  return { d, dots: false, width };
}

/** Paths kept; the oldest go first. 2,000 shapes and their edits fit. */
const LIMIT = 5000;
const pathCache = new Map<string, ShapePaths>();
const hatchCache = new Map<string, HatchPaths>();

function remember<T>(cache: Map<string, T>, key: string, make: () => T): T {
  const found = cache.get(key);
  if (found) return found;
  const value = make();
  if (cache.size >= LIMIT) cache.delete(cache.keys().next().value as string);
  cache.set(key, value);
  return value;
}

function keyOf(g: ShapeGeometry): string {
  const hand = g.strokeStyle === 'hand';
  // Only what the paths depend on: a neat ellipse ignores the seed, only rectangles have edges.
  return [
    g.shape,
    num(Math.abs(g.width)),
    num(Math.abs(g.height)),
    g.shape === 'rect' ? (g.edges ?? '') : '',
    g.strokeStyle,
    hand ? wobbleOf(g.wobble) : '',
    hand ? g.seed : '',
  ].join('|');
}

/** The geometry of a box shape that its paths depend on. */
export function geometryOf(el: Frozen<ShapeElement> & { shape: BoxShapeKind }): ShapeGeometry {
  return {
    shape: el.shape,
    width: el.width,
    height: el.height,
    edges: el.edges,
    strokeStyle: el.strokeStyle,
    wobble: el.wobble,
    seed: el.seed,
  };
}

/** The fill area and outline of a rectangle, ellipse or diamond, in its own frame. Cached. */
export function shapePaths(g: ShapeGeometry): ShapePaths {
  return remember(pathCache, keyOf(g), () => computePaths(g));
}

/** The lines or dots of a pattern fill, in the shape's own frame. Cached. */
export function hatchPaths(g: ShapeGeometry, style: Exclude<FillStyle, 'solid'>): HatchPaths {
  const key = `${keyOf(g)}|${style}`;
  return remember(hatchCache, key, () => computeHatch(g, style));
}

/** Dash pattern of a stroke style: dashes 3.6 × the stroke, gaps 2.6 ×; dots are zero-length. */
export function dashArray(dash: ShapeElement['strokeDash']): string | undefined {
  if (dash === 'dashed') return `${num(SHAPE_STROKE * 3.6)} ${num(SHAPE_STROKE * 2.6)}`;
  if (dash === 'dotted') return `0.01 ${num(SHAPE_STROKE * 2.4)}`;
  return undefined;
}

/** Drops every cached path (tests). */
export function clearShapeCache(): void {
  pathCache.clear();
  hatchCache.clear();
}

/** Number of cached outlines (tests). */
export function shapeCacheSize(): number {
  return pathCache.size;
}
