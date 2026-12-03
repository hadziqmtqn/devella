// Outlines and fill patterns of rectangles, ellipses and diamonds as SVG path data, without a DOM.
// Neat shapes are exact; hand-drawn ones get a small wobble from a generator seeded with the
// shape's `seed`, scaled by its `wobble`, so a shape looks the same every time it is drawn and in
// every export. Our own paths, not rough.js, so they don't look scribbled (spec, "Rendering").
//
// Paths are in the shape's own frame, from (0, 0) to (width, height): moving a shape doesn't
// change them. They are cached by everything they depend on (spec, "Performa": cache path).
//
// This file draws the outlines and keeps the cache. The patterns are drawn in hatch.ts, the
// hand-drawn strokes in sketch.ts, and the convex outline (for patterns and hit tests) in
// outline.ts.

import type { ShapeElement } from '../model';
import { num } from '../render/svg';
import type { Frozen } from '../store';
import { computeHatch } from './hatch';
import { rectRadius } from './outline';
import {
  catmull,
  clamp,
  handPolygon,
  jit,
  type P,
  polygonPath,
  roundRectPoints,
  seededRandom,
} from './sketch';

/** Rectangle, ellipse and diamond: the shapes that enclose an area and can hold a label. */
export type BoxShapeKind = 'rect' | 'ellipse' | 'diamond';
export type FillStyle = NonNullable<ShapeElement['fillStyle']>;

/** Stroke width of shapes, px (the prototype's). */
export const SHAPE_STROKE = 2.2;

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

/** The wobble factor a shape is drawn with: its `wobble`, 1 when unset, at most 3. */
export function wobbleOf(wobble: number | undefined): number {
  return typeof wobble === 'number' && Number.isFinite(wobble) ? clamp(wobble, 0, 3) : 1;
}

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
