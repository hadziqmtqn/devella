// The hand-drawn style in ink (spec rev 157, "Bentuk dan warna"): shapes, lines, arrows and tables
// draw filled pen strokes; dashed and dotted outlines, neat elements, pattern fills and line labels
// stay as they were; solid fills of larger boxes get shading; everything is seeded and cached, and
// an export draws the same ink as the editor.

import { afterEach, describe, expect, test } from 'vitest';
import {
  AS_CHOSEN,
  createDocumentStore,
  DARK_CANVAS,
  type Document,
  type Element,
  renderScene,
  renderShape,
  type ShapeElement,
  type ShapeGeometry,
  shadePaths,
  shapePaths,
  type TableElement,
  toSvgString,
} from '../src';
import { clearLineCache, linePaths } from '../src/lines/paths';
import { renderLine } from '../src/lines/render';
import { clearShapeCache } from '../src/shapes/paths';
import type { P } from '../src/sketch';
import type { Frozen } from '../src/store';
import { tableLayout } from '../src/table/layout';
import { clearTableCache, tablePaths } from '../src/table/paths';
import { renderTable } from '../src/table/render';
import { example, line, style, table } from './fixtures';
import { area, polygons } from './ink-paths';

afterEach(() => {
  clearShapeCache();
  clearLineCache();
  clearTableCache();
});

const shape = (extra: Partial<ShapeElement> = {}): ShapeElement => ({
  id: 's',
  type: 'shape',
  shape: 'rect',
  parentId: null,
  x: 10,
  y: 20,
  rotation: 0,
  z: 0,
  locked: false,
  width: 100,
  height: 60,
  stroke: '#e5484d',
  fill: '#fde4ec',
  strokeStyle: 'hand',
  wobble: 1,
  seed: 42,
  ...extra,
});

const geometry = (extra: Partial<ShapeGeometry> = {}): ShapeGeometry => ({
  shape: 'rect',
  width: 100,
  height: 60,
  strokeStyle: 'hand',
  wobble: 1,
  seed: 42,
  ...extra,
});

const svgOf = (el: ShapeElement) => toSvgString(renderShape(el) ?? '');
// The `<path …/>` tags of a drawing carrying `attr`.
const tags = (svg: string, attr: string) =>
  [...svg.matchAll(/<path [^>]*\/>/g)].map(([tag]) => tag).filter((tag) => tag.includes(attr));
const dOf = (tag: string) => /\bd="([^"]*)"/.exec(tag)?.[1] ?? '';

describe('shapes in ink', () => {
  test.each(['rect', 'ellipse', 'diamond'] as const)(
    'a hand-drawn %s fills its ink in the stroke colour, with no stroke on the outline',
    (kind) => {
      const svg = svgOf(shape({ shape: kind }));
      const [outline] = tags(svg, 'data-outline');
      expect(outline).toContain('data-ink=""');
      expect(outline).toContain('fill="#e5484d"');
      expect(outline).not.toContain('stroke=');
      // Sides (or one stroke around) and a second pass, each wound the same way.
      const polys = polygons(dOf(outline as string));
      expect(polys.length).toBe(kind === 'ellipse' ? 2 : 5);
      for (const poly of polys) expect(area(poly)).toBeGreaterThan(0);
    },
  );

  test('a rounded hand-drawn rectangle is one stroke around and a second pass', () => {
    const paths = shapePaths(geometry({ edges: 'round' }));
    expect(polygons(paths.ink)).toHaveLength(2);
  });

  test.each(['dashed', 'dotted'] as const)(
    'a %s hand-drawn outline keeps the plain stroke',
    (dash) => {
      const [outline] = tags(svgOf(shape({ strokeDash: dash })), 'data-outline');
      expect(outline).not.toContain('data-ink');
      expect(outline).toContain('fill="none"');
      expect(outline).toContain('stroke="#e5484d"');
      expect(outline).toContain('stroke-dasharray=');
      expect(dOf(outline as string)).toBe(shapePaths(geometry()).stroke);
    },
  );

  test('automatic ink fills with the surface ink', () => {
    const [outline] = tags(svgOf(shape({ stroke: 'auto' })), 'data-outline');
    expect(outline).toContain('style="fill:var(--devella-ink');
    expect(outline).not.toContain('fill="');
  });

  test('neat shapes are unchanged: an even stroke, no ink, no shading', () => {
    for (const kind of ['rect', 'ellipse', 'diamond'] as const) {
      const svg = svgOf(shape({ shape: kind, strokeStyle: 'neat', width: 200, height: 200 }));
      expect(svg).not.toContain('data-ink');
      expect(svg).not.toContain('data-shade');
      const [outline] = tags(svg, 'data-outline');
      expect(outline).toContain('stroke-width="2.2"');
      expect(shapePaths(geometry({ shape: kind, strokeStyle: 'neat' })).ink).toBe('');
    }
    expect(shapePaths(geometry({ strokeStyle: 'neat', edges: 'sharp' })).fill).toBe(
      'M0 0L100 0L100 60L0 60Z',
    );
  });

  test('the colour sits a touch off the outline: up to 0.7 px across, 0.4 ± 0.5 px down', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const ellipse = shapePaths(geometry({ shape: 'ellipse', seed })).fill;
      const [, x, y] = /^M(\S+) (\S+)A/.exec(ellipse) ?? [];
      // M is the left end of the ellipse: (0, 30) moved by the offset.
      expect(Math.abs(Number(x))).toBeLessThanOrEqual(0.7 + 0.01);
      expect(Number(y) - 30).toBeGreaterThanOrEqual(-0.1 - 0.01);
      expect(Number(y) - 30).toBeLessThanOrEqual(0.9 + 0.01);
    }
    // Scaled by the wobble: none, and the colour fills the box exactly.
    expect(shapePaths(geometry({ shape: 'diamond', wobble: 0 })).fill).toBe(
      'M50 0L100 30L50 60L0 30Z',
    );
    expect(shapePaths(geometry({ shape: 'ellipse', wobble: 0 })).fill).toMatch(/^M0 30A/);
  });

  test('ink is kept per geometry and drawn the same after the cache is dropped', () => {
    const first = shapePaths(geometry());
    expect(shapePaths(geometry())).toBe(first);
    clearShapeCache();
    expect(shapePaths(geometry())).toEqual(first);
    expect(shapePaths(geometry({ width: 101 })).ink).not.toBe(first.ink);
  });
});

describe('shading', () => {
  test('only hand-drawn boxes whose shorter side is 36 px or more', () => {
    expect(shadePaths(geometry({ width: 35, height: 200 }))).toBe('');
    expect(shadePaths(geometry({ width: 36, height: 200 }))).not.toBe('');
    expect(shadePaths(geometry({ width: 200, height: 35 }))).toBe('');
    expect(shadePaths(geometry({ width: 200, height: 36 }))).not.toBe('');
    expect(shadePaths(geometry({ strokeStyle: 'neat', width: 200, height: 200 }))).toBe('');
  });

  test('loose strokes in the lower right, seeded apart from the outline', () => {
    const g = geometry({ width: 160, height: 100 });
    const d = shadePaths(g);
    const starts = [...d.matchAll(/M(\S+) (\S+)Q/g)].map(([, x, y]) => [Number(x), Number(y)]);
    expect(starts.length).toBeGreaterThan(2);
    // Beyond the centre along the −50° shading's normal (towards the lower right).
    const n = [Math.cos((40 * Math.PI) / 180), Math.sin((40 * Math.PI) / 180)];
    for (const [x, y] of starts) {
      expect(
        ((x as number) - 80) * (n[0] as number) + ((y as number) - 50) * (n[1] as number),
      ).toBeGreaterThan(0);
    }
    expect(shadePaths({ ...g })).toBe(d);
    expect(shadePaths({ ...g, seed: 43 })).not.toBe(d);
  });

  test('drawn over solid fills only, at 30%, a deeper shade of the fill (a dark tone on a dark canvas)', () => {
    const el = shape({ width: 120, height: 80 });
    const [shade] = tags(svgOf(el), 'data-shade');
    expect(shade).toContain(`stroke="${AS_CHOSEN.shadeLine('#fde4ec')}"`);
    expect(AS_CHOSEN.shadeLine('#fde4ec')).toBe(AS_CHOSEN.patternLine('#fde4ec'));
    expect(shade).toContain('stroke-opacity="0.3"');
    expect(shade).toContain('stroke-width="1"');
    expect(shade).toContain('fill="none"');
    const dark = toSvgString(renderShape(el, undefined, DARK_CANVAS) ?? '');
    expect(tags(dark, 'data-shade')[0]).toContain(`stroke="${DARK_CANVAS.shadeLine('#fde4ec')}"`);
    expect(svgOf({ ...el, fillStyle: 'hachure' })).not.toContain('data-shade');
    expect(svgOf({ ...el, fill: null })).not.toContain('data-shade');
    expect(svgOf({ ...el, width: 35 })).not.toContain('data-shade');
  });
});

describe('lines and arrows in ink', () => {
  const hand = (route: ShapeElement['route'], extra: Partial<ShapeElement> = {}) => ({
    ...line('l', 0, 0, 240, 120),
    route,
    bend: route === 'curve' || route === 'elbow' ? 30 : undefined,
    stroke: '#2f6fd6',
    strokeStyle: 'hand' as const,
    wobble: 1,
    seed: 77,
    ...extra,
  });

  test.each(['straight', 'curve', 'elbow', 'smooth'] as const)(
    'a hand-drawn %s arrow is a shaft and a one-stroke head in ink',
    (route) => {
      const paths = linePaths(hand(route));
      const polys = polygons(paths.ink);
      expect(polys).toHaveLength(2);
      for (const poly of polys) expect(area(poly)).toBeGreaterThan(0);
      // The shaft runs from end to end, a hair off at most.
      const shaft = polys[0] as P[];
      const near = (x: number, y: number) =>
        Math.min(...shaft.map(([px, py]) => Math.hypot(px - x, py - y)));
      expect(near(0, 0)).toBeLessThan(1.5);
      expect(near(240, 120)).toBeLessThan(1.5);
      const [drawn] = tags(toSvgString(renderLine(hand(route))), 'data-line');
      expect(drawn).toContain('data-ink=""');
      expect(drawn).toContain('fill="#2f6fd6"');
      expect(drawn).not.toContain('stroke=');
    },
  );

  test('a hand-drawn line has no head; a neat one no ink', () => {
    expect(polygons(linePaths({ ...hand('straight'), shape: 'line' }).ink)).toHaveLength(1);
    const neat = linePaths({ ...hand('curve'), strokeStyle: 'neat' });
    expect(neat.ink).toBe('');
    const svg = toSvgString(renderLine({ ...hand('curve'), strokeStyle: 'neat' }));
    expect(svg).not.toContain('data-ink');
    expect(svg).toContain('stroke-width="2.2"');
  });

  test.each(['dashed', 'dotted'] as const)('a %s hand-drawn arrow keeps plain strokes', (dash) => {
    const svg = toSvgString(renderLine(hand('curve', { strokeDash: dash })));
    expect(svg).not.toContain('data-ink');
    expect(tags(svg, 'data-line')[0]).toContain('stroke-dasharray=');
    expect(tags(svg, 'data-head')).toHaveLength(1);
  });

  test('the ink sits under the label cut, as the stroke did', () => {
    const labelled = hand('straight', { label: { text: 'yes', style, verticalAlign: 'middle' } });
    const svg = toSvgString(renderLine(labelled));
    expect(svg).toMatch(/<g mask="url\([^)]*\)"><path data-line="" data-ink=""/);
  });

  test('hand-drawn paths are kept until the line changes', () => {
    const el = hand('smooth');
    const first = linePaths(el);
    expect(linePaths({ ...el })).toBe(first);
    expect(linePaths({ ...el, x: 1 }).ink).not.toBe(first.ink);
    clearLineCache();
    expect(linePaths({ ...el })).toEqual(first);
  });
});

describe('tables in ink', () => {
  const frozen = (el: TableElement) => Object.freeze(el) as Frozen<TableElement>;
  const handTable = (extra: Partial<TableElement> = {}) =>
    frozen({ ...table('t', 10, 20, 3), stroke: '#3a3a52', strokeStyle: 'hand', seed: 5, ...extra });

  test('the frame side by side, the rules thinner at 0.75 opacity', () => {
    const el = handTable();
    const paths = tablePaths(el, tableLayout(el));
    expect(polygons(paths.outerInk)).toHaveLength(4);
    // One column rule and three row rules.
    const rules = polygons(paths.innerInk);
    expect(rules).toHaveLength(4);
    const widest = (polys: P[][]) =>
      Math.max(...polys.map((p) => (2 * Math.abs(area(p))) / (polyLengthOf(p) || 1)));
    expect(widest(rules)).toBeLessThan(widest(polygons(paths.outerInk)));
    const svg = toSvgString(renderTable(el));
    const [grid] = tags(svg, 'data-grid');
    expect(grid).toContain('data-ink=""');
    expect(grid).toContain('fill="#3a3a52"');
    expect(grid).toContain('fill-opacity="0.75"');
    const [outline] = tags(svg, 'data-outline');
    expect(outline).toContain('data-ink=""');
    expect(outline).not.toContain('stroke=');
  });

  test('neat tables are unchanged', () => {
    const svg = toSvgString(renderTable(frozen(table('t', 0, 0, 2))));
    expect(svg).not.toContain('data-ink');
    expect(tags(svg, 'data-grid')[0]).toContain('stroke-opacity="0.75"');
    expect(tags(svg, 'data-outline')[0]).toContain('stroke-width="1.98"');
  });

  test('a table keeps its ink until it moves or its columns or rows change', () => {
    const el = handTable();
    const first = tablePaths(el, tableLayout(el));
    expect(tablePaths(handTable(), tableLayout(el))).toBe(first);
    const moved = handTable({ x: 11 });
    expect(tablePaths(moved, tableLayout(moved)).outerInk).not.toBe(first.outerInk);
    const wider = handTable({ colWidths: [140, 80] });
    expect(tablePaths(wider, tableLayout(wider)).innerInk).not.toBe(first.innerInk);
  });
});

test('an export draws the same ink as the editor', () => {
  const elements: Element[] = [
    shape({ id: 'r', shape: 'rect', width: 120, height: 80 }),
    shape({ id: 'e', shape: 'ellipse', x: 200 }),
    { ...line('a', 0, 200, 200, 260), strokeStyle: 'hand', wobble: 1, seed: 9 },
    { ...table('t', 300, 200, 2), strokeStyle: 'hand' },
  ];
  const doc = createDocumentStore({
    ...(structuredClone(example) as Document),
    layout: { mode: 'free', notebookGap: 48 },
    sheets: [],
    elements,
  }).document;
  const exported = toSvgString(renderScene(doc, { idPrefix: 'x' }));
  const inks = tags(exported, 'data-ink').map(dOf);
  expect(inks).toContain(shapePaths(geometry({ width: 120, height: 80 })).ink);
  expect(inks).toContain(shapePaths(geometry({ shape: 'ellipse' })).ink);
  expect(inks).toContain(linePaths(doc.elements[2] as Frozen<ShapeElement>).ink);
  const t = doc.elements[3] as Frozen<TableElement>;
  expect(inks).toContain(tablePaths(t, tableLayout(t)).outerInk);
  // Drawn again from scratch, the export is the same.
  clearShapeCache();
  clearLineCache();
  clearTableCache();
  expect(toSvgString(renderScene(doc, { idPrefix: 'x' }))).toBe(exported);
});

function polyLengthOf(poly: readonly P[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i] as P;
    const q = poly[(i + 1) % poly.length] as P;
    sum += Math.hypot(q[0] - p[0], q[1] - p[1]);
  }
  return sum;
}
