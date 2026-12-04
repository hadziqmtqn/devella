// Rectangles, ellipses and diamonds without a DOM: seeded hand-drawn paths, fill styles, edges,
// stroke styles, automatic ink, label layout, changing the kind and hit testing.

import { afterEach, describe, expect, test } from 'vitest';
import {
  AS_CHOSEN,
  createDocumentStore,
  type Document,
  type Element,
  hitsShape,
  INK,
  isBoxShape,
  labelArea,
  labelInk,
  labelLayout,
  outlinePoint,
  renderScene,
  renderShape,
  type ShapeElement,
  type ShapeGeometry,
  seededRandom,
  shapePaths,
  toSvgString,
  updateShapes,
} from '../src';
import { clearShapeCache, shapeCacheSize } from '../src/shapes/paths';
import { setTextMeasurer } from '../src/text/layout';
import { example, line, style } from './fixtures';

afterEach(() => {
  clearShapeCache();
  setTextMeasurer(null);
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
  strokeStyle: 'neat',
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

describe('seeded hand-drawn outlines', () => {
  test('the generator gives the same numbers for the same seed', () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    const c = seededRandom(8);
    const first = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(first);
    expect(c()).not.toBe(first[0]);
    for (const n of first) {
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
    }
  });

  test.each(['rect', 'ellipse', 'diamond'] as const)(
    'a hand-drawn %s is the same every time',
    (kind) => {
      const g = geometry({ shape: kind });
      const drawn = shapePaths(g);
      clearShapeCache();
      expect(shapePaths({ ...g })).toEqual(drawn);
      // Another seed wobbles differently, in ink and in the plain outline; an ellipse's colour
      // keeps its size and only sits a touch elsewhere.
      const other = shapePaths({ ...g, seed: 43 });
      expect(other.stroke).not.toBe(drawn.stroke);
      expect(other.ink).not.toBe(drawn.ink);
      if (kind === 'ellipse') expect(other.fill).toMatch(/^M\S+ \S+A50 30 0 1 0 /);
    },
  );

  test('a known seed draws a known outline (stable across builds and engines)', () => {
    expect(shapePaths(geometry({ shape: 'diamond', seed: 1842 })).fill).toMatchInlineSnapshot(
      `"M50.01 0.53L101.61 29.5L51.65 58.76L-0.29 30.9Z"`,
    );
  });

  test('neat shapes are exact and ignore the seed', () => {
    const a = shapePaths(geometry({ strokeStyle: 'neat', edges: 'sharp', seed: 1 }));
    const b = shapePaths(geometry({ strokeStyle: 'neat', edges: 'sharp', seed: 2 }));
    expect(a).toEqual(b);
    expect(a.stroke).toBe('M0 0L100 0L100 60L0 60Z');
    expect(shapePaths(geometry({ shape: 'diamond', strokeStyle: 'neat' })).stroke).toBe(
      'M50 0L100 30L50 60L0 30Z',
    );
  });

  test('wobble scales the wobble: 0 keeps the corners in place', () => {
    const still = shapePaths(geometry({ shape: 'diamond', wobble: 0 }));
    expect(still.fill).toBe('M50 0L100 30L50 60L0 30Z');
    const loose = shapePaths(geometry({ shape: 'diamond', wobble: 3 }));
    expect(loose.fill).not.toBe(shapePaths(geometry({ shape: 'diamond' })).fill);
  });

  test('paths are kept per geometry: moving a shape reuses them', () => {
    const el = shape({ strokeStyle: 'hand' });
    const first = svgOf(el);
    const cached = shapeCacheSize();
    const moved = svgOf({ ...el, x: 500, y: 300 });
    expect(shapeCacheSize()).toBe(cached);
    // Only the transform differs.
    expect(moved.replace(/translate\([^)]*\)/, '')).toBe(first.replace(/translate\([^)]*\)/, ''));
    svgOf({ ...el, width: 120 });
    expect(shapeCacheSize()).toBe(cached + 1);
  });
});

describe('edges and stroke styles', () => {
  test('round rectangles use 16% of the shorter side (8–48 px), also hand-drawn', () => {
    const round = shapePaths(
      geometry({ strokeStyle: 'neat', edges: 'round', width: 200, height: 100 }),
    );
    expect(round.stroke.startsWith('M16 0H184Q200 0 200 16')).toBe(true);
    const small = shapePaths(
      geometry({ strokeStyle: 'neat', edges: 'round', width: 40, height: 30 }),
    );
    expect(small.stroke.startsWith('M8 0H32Q40 0 40 8')).toBe(true);
    const huge = shapePaths(
      geometry({ strokeStyle: 'neat', edges: 'round', width: 600, height: 400 }),
    );
    expect(huge.stroke.startsWith('M48 0')).toBe(true);
    // Hand-drawn round edges are a smooth curve through many points; sharp ones a bowed polygon.
    const handRound = shapePaths(geometry({ edges: 'round' }));
    const handSharp = shapePaths(geometry({ edges: 'sharp' }));
    expect(handRound.stroke.split('C').length).toBeGreaterThan(20);
    expect(handSharp.stroke.split('Q').length).toBe(5);
  });

  test('sharp rectangles have square corners', () => {
    expect(shapePaths(geometry({ strokeStyle: 'neat', edges: 'sharp' })).stroke).toBe(
      'M0 0L100 0L100 60L0 60Z',
    );
  });

  test('solid, dashed and dotted outlines', () => {
    expect(svgOf(shape())).not.toContain('stroke-dasharray');
    expect(svgOf(shape({ strokeDash: 'dashed' }))).toContain('stroke-dasharray="7.92 5.72"');
    expect(svgOf(shape({ strokeDash: 'dotted' }))).toContain('stroke-dasharray="0.01 5.28"');
  });

  test('an automatic outline follows the surface ink', () => {
    const svg = svgOf(shape({ stroke: 'auto' }));
    expect(svg).toContain('style="stroke:var(--devella-ink,#2b2840)"');
    expect(svgOf(shape())).toContain('stroke="#e5484d"');
  });
});

describe('fill styles', () => {
  const fills = (el: ShapeElement) => {
    const svg = svgOf(el);
    return {
      svg,
      fill: /data-fill="(\w+)"[^>]*fill="([^"]+)"/.exec(svg)?.slice(1),
      hatch: /<path data-hatch="" d="([^"]*)"([^>]*)/.exec(svg)?.slice(1),
    };
  };

  test('solid fills the outline with the colour', () => {
    const { fill, hatch } = fills(shape());
    expect(fill).toEqual(['solid', '#fde4ec']);
    expect(hatch).toBeUndefined();
  });

  test('no background draws only the outline', () => {
    const { svg } = fills(shape({ fill: null, fillStyle: 'hachure' }));
    expect(svg).not.toContain('data-fill');
    expect(svg).not.toContain('data-hatch');
  });

  test('hachure draws lines in a deeper shade over a soft base, about 7 px apart', () => {
    const el = shape({ fillStyle: 'hachure', width: 140, height: 140 });
    const { fill, hatch } = fills(el);
    expect(fill).toEqual(['hachure', AS_CHOSEN.patternBase('#fde4ec')]);
    const [d, attrs] = hatch as [string, string];
    expect(attrs).toContain(`stroke="${AS_CHOSEN.patternLine('#fde4ec')}"`);
    expect(attrs).toContain('fill="none"');
    // Lines across the diagonal of a 134 px (inset) square, 7 px apart: about 190 / 7.
    const lines = d.split('M').length - 1;
    expect(lines).toBeGreaterThan(20);
    expect(lines).toBeLessThan(32);
  });

  test('cross-hatch draws two sets of lines; hand-drawn lines are drawn twice', () => {
    const one = fills(shape({ fillStyle: 'hachure' })).hatch?.[0] ?? '';
    const two = fills(shape({ fillStyle: 'cross' })).hatch?.[0] ?? '';
    const count = (d: string) => d.split('M').length - 1;
    expect(count(two)).toBeGreaterThan(count(one) * 1.6);
    const hand = fills(shape({ fillStyle: 'hachure', strokeStyle: 'hand' })).hatch?.[0] ?? '';
    expect(hand).toContain('Q');
    expect(count(hand)).toBeGreaterThan(count(one) * 1.6);
  });

  test('dots fill circles inside the outline, not outside it', () => {
    const { hatch } = fills(
      shape({ shape: 'diamond', fillStyle: 'dots', width: 120, height: 120 }),
    );
    const [d, attrs] = hatch as [string, string];
    expect(attrs).toContain(`fill="${AS_CHOSEN.patternLine('#fde4ec')}"`);
    expect(attrs).not.toContain('stroke=');
    const centres = [...d.matchAll(/M([\d.-]+) ([\d.-]+)a1\.5/g)].map(([, x, y]) => ({
      x: Number(x) + 1.5,
      y: Number(y),
    }));
    expect(centres.length).toBeGreaterThan(40);
    for (const p of centres)
      expect(Math.abs(p.x - 60) + Math.abs(p.y - 60)).toBeLessThanOrEqual(60);
  });

  test('the derived colours keep the hue', () => {
    expect(AS_CHOSEN.patternBase('#fde4ec')).toMatch(/^#f[c-f][e-f][0-9a-f]{3}$/);
    expect(AS_CHOSEN.patternLine('#fde4ec')).not.toBe('#fde4ec');
    expect(AS_CHOSEN.patternLine('not a colour')).toBe('not a colour');
  });
});

describe('labels', () => {
  const label = (text: string, extra: Partial<NonNullable<ShapeElement['label']>> = {}) => ({
    text,
    verticalAlign: 'middle' as const,
    style: { ...style, fontSize: 20, align: 'center' as const },
    ...extra,
  });

  test('wrap to the label area inside the shape', () => {
    // The estimate: 10 px per character at 20 px.
    const el = shape({ width: 168, height: 120, label: label('one two three four') });
    const area = labelArea(el as Parameters<typeof labelArea>[0]);
    expect(area).toEqual({ x: 24, y: 30, width: 140, height: 100 });
    const { layout, box } = labelLayout(el as Parameters<typeof labelLayout>[0]);
    expect(layout.lines.map((l) => l.text)).toEqual(['one two three', 'four']);
    // In the middle of the area.
    expect(box.y).toBeCloseTo(30 + (100 - 2 * 26) / 2);
    const top = labelLayout({ ...el, label: label('one', { verticalAlign: 'top' }) } as never);
    expect(top.box.y).toBe(30);
  });

  test('an ellipse and a diamond keep their sides clear', () => {
    const ellipse = labelArea(shape({ shape: 'ellipse', width: 200, height: 100 }) as never);
    expect(ellipse).toEqual({ x: 40, y: 35, width: 140, height: 70 });
    const diamond = labelArea(shape({ shape: 'diamond', width: 200, height: 100 }) as never);
    expect(diamond.width).toBeCloseTo(104);
  });

  test('are drawn as text in the shape, centred, with the drawn lines', () => {
    const svg = svgOf(shape({ width: 168, height: 120, label: label('one two three four') }));
    expect(svg).toContain('text-anchor="middle"');
    expect(svg).toContain('<tspan x="84"');
    expect(svg).toContain('>one two three</tspan>');
    expect(svg).toContain('>four</tspan>');
    expect(svgOf(shape({ label: label('') }))).not.toContain('<text');
  });

  test('automatic ink reads against the fill or the base under its pattern, else follows the surface', () => {
    expect(labelInk(shape({ fill: '#fde4ec' }))).toBe(INK.dark);
    expect(labelInk(shape({ fill: '#1d1b2a' }))).toBe(INK.light);
    // On paper a pattern sits on a light base, even for a dark fill.
    for (const fillStyle of ['hachure', 'cross', 'dots'] as const) {
      expect(labelInk(shape({ fill: '#1d1b2a', fillStyle }))).toBe(INK.dark);
    }
    expect(labelInk(shape({ fill: null }))).toBe('auto');
    expect(labelInk(shape({ fill: 'transparent' }))).toBe('auto');
    const dark = svgOf(shape({ fill: '#1d1b2a', label: label('hi') }));
    expect(dark).toContain(`fill="${INK.light}"`);
    const bare = svgOf(shape({ fill: null, label: label('hi') }));
    expect(bare).toContain('fill:var(--devella-ink');
  });
});

describe('changing shapes', () => {
  const store = (elements: Element[]) =>
    createDocumentStore({
      ...(structuredClone(example) as Document),
      layout: { mode: 'free', notebookGap: 48 },
      sheets: [],
      elements,
    });

  test('changing the kind keeps the label, colours and seed', () => {
    const s = store([
      shape({ label: { text: 'Keep me', verticalAlign: 'middle', style }, seed: 9 }),
      line('l', 0, 0, 10, 10),
    ]);
    let changed: string[] = [];
    s.change((d) => {
      changed = updateShapes(d, ['s', 'l'], { shape: 'ellipse' });
    });
    expect(changed).toEqual(['s']);
    const [el, ln] = s.document.elements as [ShapeElement, ShapeElement];
    expect(el).toMatchObject({ shape: 'ellipse', seed: 9, stroke: '#e5484d', fill: '#fde4ec' });
    expect(el.label?.text).toBe('Keep me');
    expect(ln.shape).toBe('arrow');
  });

  test('a kind with less room grows the shape until the label fits', () => {
    const text = 'a label long enough to need three lines';
    const s = store([
      shape({ width: 200, height: 80, label: { text, verticalAlign: 'middle', style } }),
    ]);
    s.change((d) => updateShapes(d, ['s'], { shape: 'diamond' }));
    const el = s.document.elements[0] as ShapeElement;
    const area = labelArea(el as never);
    const { layout } = labelLayout(el as never);
    expect(layout.height).toBeLessThanOrEqual(area.height + 0.5);
    expect(el.height).toBeGreaterThan(80);
    expect(el.y).toBe(20);
  });

  test('style changes: the stroke colours the label too; solid deletes the dash', () => {
    const s = store([
      shape({ strokeDash: 'dotted', label: { text: 'x', verticalAlign: 'middle', style } }),
    ]);
    s.change((d) =>
      updateShapes(d, ['s'], {
        stroke: '#2f8a72',
        fill: null,
        fillStyle: 'cross',
        edges: 'sharp',
        strokeStyle: 'hand',
        strokeDash: 'solid',
        wobble: 9,
        font: 'Caveat',
        fontSize: 30,
      }),
    );
    const el = s.document.elements[0] as ShapeElement;
    expect(el).toMatchObject({
      stroke: '#2f8a72',
      fill: null,
      fillStyle: 'cross',
      edges: 'sharp',
      strokeStyle: 'hand',
      wobble: 3,
    });
    expect(el.strokeDash).toBeUndefined();
    expect(el.label?.style).toMatchObject({ color: '#2f8a72', font: 'Caveat', fontSize: 30 });
  });

  test('values of the wrong type are ignored; edges only on rectangles', () => {
    const s = store([shape({ shape: 'ellipse' })]);
    s.change((d) =>
      updateShapes(d, ['s'], {
        stroke: 3 as never,
        fillStyle: 'zigzag' as never,
        edges: 'round',
        strokeDash: 'wavy' as never,
      }),
    );
    expect(s.document.elements[0]).toEqual(shape({ shape: 'ellipse' }));
  });
});

describe('outlines', () => {
  test('an ellipse and a diamond are hit inside their outline, not in the box corners', () => {
    const ellipse = shape({ shape: 'ellipse', x: 0, y: 0, width: 100, height: 60 }) as never;
    expect(hitsShape(ellipse, { x: 50, y: 30 }, 0)).toBe(true);
    expect(hitsShape(ellipse, { x: 99, y: 30 }, 0)).toBe(true);
    expect(hitsShape(ellipse, { x: 4, y: 4 }, 0)).toBe(false);
    expect(hitsShape(ellipse, { x: 102, y: 30 }, 3)).toBe(true);
    const diamond = shape({ shape: 'diamond', x: 0, y: 0, width: 100, height: 60 }) as never;
    expect(hitsShape(diamond, { x: 50, y: 5 }, 0)).toBe(true);
    expect(hitsShape(diamond, { x: 10, y: 5 }, 0)).toBe(false);
    expect(hitsShape(diamond, { x: 25, y: 13 }, 2)).toBe(true);
    const rect = shape({ x: 0, y: 0 }) as never;
    expect(hitsShape(rect, { x: 1, y: 1 }, 0)).toBe(true);
  });

  test('a ray from the centre leaves through the outline', () => {
    const ellipse = shape({ shape: 'ellipse', x: 0, y: 0, width: 100, height: 60 }) as never;
    expect(outlinePoint(ellipse, { x: 500, y: 30 })).toEqual({ x: 100, y: 30 });
    const diamond = shape({ shape: 'diamond', x: 0, y: 0, width: 100, height: 60 }) as never;
    const p = outlinePoint(diamond, { x: 100, y: 60 });
    expect(p.x).toBeCloseTo(75);
    expect(p.y).toBeCloseTo(45);
    const rect = shape({ x: 0, y: 0 }) as never;
    expect(outlinePoint(rect, { x: 50, y: -100 })).toEqual({ x: 50, y: 0 });
  });

  test('lines, arrows and stars are not box shapes and keep the placeholder', () => {
    expect(isBoxShape(line('l', 0, 0, 5, 5))).toBe(false);
    expect(renderShape(shape({ shape: 'star' }))).toBeNull();
    const svg = toSvgString(
      renderScene(
        createDocumentStore({
          ...(structuredClone(example) as Document),
          layout: { mode: 'free', notebookGap: 48 },
          sheets: [],
          elements: [shape({ shape: 'star' })],
        }).document,
        { idPrefix: 't' },
      ),
    );
    expect(svg).toContain('data-placeholder="shape"');
  });
});
