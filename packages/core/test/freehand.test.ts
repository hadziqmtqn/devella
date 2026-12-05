// Freehand ink without a DOM (#28): the pressure simulation, point simplification, pen outlines,
// adding and erasing strokes, and the eraser's hit test.

import { describe, expect, test } from 'vitest';
import {
  addInk,
  createDocumentStore,
  type Document,
  type Element,
  eraseInk,
  HIGHLIGHT_OPACITY,
  type HighlightElement,
  inkTouches,
  inkUnder,
  PressureFilter,
  penOutline,
  renderScene,
  type Sheet,
  START_PRESSURE,
  type StrokeElement,
  speedPressure,
  toSvgString,
} from '../src';
import { polygonPath, smoothLine } from '../src/ink/outline';
import { simplify } from '../src/ink/simplify';
import { segmentsDistance } from '../src/model/geometry';
import { sheetOrigins } from '../src/pages';
import { SpatialIndex } from '../src/render/spatial';
import { rect, style } from './fixtures';

const sample = (
  clientX: number,
  time: number,
  extra: { pressure?: number; pen?: boolean } = {},
) => ({
  clientX,
  clientY: 0,
  time,
  pressure: extra.pressure ?? 0,
  pen: extra.pen ?? false,
});

describe('pressure', () => {
  test('a mouse draws full when slow and thin when fast, eased between samples', () => {
    expect(speedPressure(0)).toBe(1);
    expect(speedPressure(0.4)).toBeCloseTo(0.9);
    expect(speedPressure(5)).toBe(0.25);

    const slow = new PressureFilter(sample(0, 0));
    expect(slow.first).toBe(START_PRESSURE);
    // 1 px in 10 ms: nearly still, so pressure climbs toward 1, 30% of the way each sample.
    expect(slow.next(sample(1, 10))).toBeCloseTo(0.6 + (1 - 0.6) * 0.3);
    let p = 0;
    for (let i = 2; i < 30; i++) p = slow.next(sample(i, i * 10));
    expect(p).toBeGreaterThan(0.95);

    const fast = new PressureFilter(sample(0, 0));
    for (let i = 1; i < 30; i++) p = fast.next(sample(i * 40, i * 8));
    expect(p).toBeLessThan(0.3);
  });

  test('a stylus uses its own pressure; events in the same millisecond do not divide by zero', () => {
    const pen = new PressureFilter(sample(0, 0, { pen: true, pressure: 0.2 }));
    expect(pen.first).toBe(0.2);
    let p = 0;
    for (let i = 1; i < 30; i++) p = pen.next(sample(i * 100, i, { pen: true, pressure: 0.9 }));
    expect(p).toBeCloseTo(0.9, 2);

    const same = new PressureFilter(sample(0, 5));
    expect(Number.isFinite(same.next(sample(3, 5)))).toBe(true);
  });
});

describe('simplify', () => {
  test('drops points on a straight run, keeps corners and their pressure', () => {
    const line = [
      [0, 0, 0.5],
      [5, 0.1, 0.6],
      [10, 0, 0.7],
      [10, 10, 0.8],
    ] as const;
    expect(simplify(line, 0.3)).toEqual([
      [0, 0, 0.5],
      [10, 0, 0.7],
      [10, 10, 0.8],
    ]);
    expect(simplify(line, 0.05)).toHaveLength(4);
    expect(simplify([[1, 2]], 1)).toEqual([[1, 2]]);
  });

  test('a 2,000-point wobble stays its shape with far fewer points', () => {
    const points = Array.from({ length: 2000 }, (_, i) => [i / 4, Math.sin(i / 100) * 50, 0.5]);
    const kept = simplify(points, 0.3);
    expect(kept.length).toBeLessThan(200);
    expect(kept[0]).toBe(points[0]);
    expect(kept.at(-1)).toBe(points.at(-1));
  });
});

describe('outlines', () => {
  test('a pen outline is as wide as its size at full pressure, about half at the lowest', () => {
    const run = (p: number) => Array.from({ length: 30 }, (_, i) => [i * 4, 0, p]);
    const width = (poly: [number, number][]) => {
      const ys = poly.map(([, y]) => y);
      return Math.max(...ys) - Math.min(...ys);
    };
    expect(width(penOutline(run(1), 6))).toBeCloseTo(6, 1);
    expect(width(penOutline(run(0.25), 6))).toBeCloseTo(6 * 0.55, 1);
    // A single click still leaves a dot.
    expect(penOutline([[10, 10, 0.6]], 6).length).toBeGreaterThan(4);
  });

  test('paths: a closed polygon and an open smoothed line', () => {
    expect(
      polygonPath([
        [0, 0],
        [10, 0],
        [10, 10],
      ]),
    ).toBe('M0 0Q0 0 5 0 10 0 10 5 10 10 5 5Z');
    expect(
      smoothLine([
        [0, 0],
        [10, 0],
        [10, 10],
      ]),
    ).toBe('M0 0Q10 0 10 5L10 10');
    expect(smoothLine([[3, 4]])).toBe('M3 4l0.01 0');
    expect(polygonPath([])).toBe('');
  });
});

const sheet: Sheet = {
  id: 'p1',
  name: 'Page 1',
  x: 0,
  y: 0,
  width: 400,
  height: 300,
  paper: { color: '#ffffff', template: 'blank', spacing: 32, lineColor: '#ddd' },
  order: 0,
};

function docWith(elements: Element[], sheets: Sheet[] = []): Document {
  return {
    schemaVersion: 2,
    id: 'doc_ink',
    title: 'Ink',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets,
    elements,
    assets: {},
  };
}

const textBox = (id: string, x: number, y: number, z: number, parentId: string | null = null) => ({
  id,
  type: 'text' as const,
  parentId,
  x,
  y,
  rotation: 0,
  z,
  locked: false,
  text: 'Words',
  style,
  width: 120,
  autoWidth: false,
});

describe('adding ink', () => {
  test('a pen stroke is one undo step, on the sheet it starts on, relative to its top-left', () => {
    const store = createDocumentStore(docWith([rect('r', 0, 0)], [sheet]));
    let id: string | null = null;
    store.change((draft) => {
      id = addInk(draft, {
        kind: 'pen',
        points: [
          [50.123, 60, 0.6],
          [40, 80, 0.71234],
          [90, 70, 0.8],
        ],
        color: 'auto',
        size: 3.5,
      });
    });
    const el = store.document.elements.find((e) => e.id === id) as StrokeElement;
    expect(el).toMatchObject({ type: 'stroke', tool: 'pen', parentId: 'p1', x: 40, y: 60 });
    expect(el.points).toEqual([
      [10.12, 0, 0.6],
      [0, 20, 0.71],
      [50, 10, 0.8],
    ]);
    // On top of what is already on the sheet.
    expect(el.z).toBe(1);
    store.undo();
    expect(store.document.elements.map((e) => e.id)).toEqual(['r']);
  });

  test('a stroke that starts off every sheet is loose, in world coordinates', () => {
    const store = createDocumentStore(docWith([], [sheet]));
    store.change((draft) => {
      addInk(draft, {
        kind: 'pen',
        points: [
          [500, 500, 0.5],
          [520, 510, 0.5],
        ],
        color: '#e5484d',
        size: 2,
      });
    });
    expect(store.document.elements[0]).toMatchObject({ parentId: null, x: 500, y: 500 });
  });

  test('a sheet drawn elsewhere (notebook layout) keeps the stroke in its coordinates', () => {
    const store = createDocumentStore({
      ...docWith([], [sheet]),
      layout: { mode: 'notebook', notebookGap: 48 },
    });
    const o = sheetOrigins(store.document).get('p1') ?? { x: 0, y: 0 };
    store.change((draft) => {
      addInk(draft, { kind: 'pen', points: [[o.x + 10, o.y + 20, 0.5]], color: 'auto', size: 2 });
    });
    expect(store.document.elements[0]).toMatchObject({ parentId: 'p1', x: 10, y: 20 });
  });

  test('a highlighter stroke is see-through and goes under the text it covers', () => {
    const doc = docWith([
      textBox('t1', 100, 100, 3),
      textBox('t2', 100, 140, 5),
      textBox('far', 600, 600, 1),
      rect('card', 80, 80, 200, 200),
    ]);
    doc.elements[3] = { ...(doc.elements[3] as Element), z: 2 };
    const store = createDocumentStore(doc);
    const add = (points: number[][]) => {
      let id: string | null = null;
      store.change((draft) => {
        id = addInk(draft, { kind: 'highlighter', points, color: '#ffe27a', size: 18 });
      });
      return store.document.elements.find((e) => e.id === id) as HighlightElement;
    };
    const over = add([
      [100, 110, 0.5],
      [200, 150, 0.9],
    ]);
    expect(over).toMatchObject({ type: 'highlight', opacity: HIGHLIGHT_OPACITY });
    expect(over.points).toEqual([
      [0, 0],
      [100, 40],
    ]);
    // Below both text boxes, above the card they sit on.
    expect(over.z).toBe(2.5);
    // Over no text: on top, like any new block.
    expect(
      add([
        [400, 400, 0.5],
        [450, 400, 0.5],
      ]).z,
    ).toBe(6);
  });

  test('ink renders without a DOM: a filled pen outline and a flat-ended highlighter line', () => {
    const store = createDocumentStore(docWith([]));
    store.change((draft) => {
      addInk(draft, {
        kind: 'pen',
        points: [
          [10, 10, 0.6],
          [60, 30, 0.8],
        ],
        color: 'auto',
        size: 4,
      });
      addInk(draft, {
        kind: 'highlighter',
        points: [
          [0, 50, 0],
          [80, 50, 0],
        ],
        color: '#ffe27a',
        size: 18,
      });
    });
    const svg = toSvgString(renderScene(store.document, { idPrefix: 't' }));
    expect(svg).toMatch(
      /<path data-ink="pen" d="M[^"]+Z" transform="translate\(10 10\)" style="fill:var\(--devella-ink/,
    );
    expect(svg).toContain(
      'stroke="#ffe27a" stroke-width="18" stroke-linecap="butt" stroke-linejoin="round" opacity="0.7"',
    );
    expect(svg).not.toContain('mix-blend-mode');
  });
});

describe('the eraser', () => {
  const pen = (
    id: string,
    x: number,
    y: number,
    extra: Partial<StrokeElement> = {},
  ): StrokeElement => ({
    id,
    type: 'stroke',
    tool: 'pen',
    parentId: null,
    x,
    y,
    rotation: 0,
    z: 0,
    locked: false,
    color: 'auto',
    size: 4,
    points: [
      [0, 0, 0.5],
      [100, 0, 0.5],
    ],
    ...extra,
  });

  test('segments: crossing is distance 0, apart is the closest gap', () => {
    const p = (x: number, y: number) => ({ x, y });
    expect(segmentsDistance(p(0, -5), p(0, 5), p(-5, 0), p(5, 0))).toBe(0);
    expect(segmentsDistance(p(0, 0), p(10, 0), p(0, 3), p(10, 3))).toBe(3);
    expect(segmentsDistance(p(0, 0), p(0, 0), p(5, 4), p(5, -4))).toBe(5);
  });

  test('touches a stroke within reach plus half its width, along the whole pointer path', () => {
    const el = pen('a', 0, 100);
    const at = (x: number, y: number) => ({ x, y });
    expect(inkTouches(el, undefined, at(50, 109), at(50, 109), 8)).toBe(true); // 9 ≤ 2 + 8
    expect(inkTouches(el, undefined, at(50, 111), at(50, 111), 8)).toBe(false);
    // A fast swipe from above to below crosses it between two samples.
    expect(inkTouches(el, undefined, at(50, 0), at(50, 200), 8)).toBe(true);
    // On a sheet drawn at 1000, 0 the stroke is there, not at 0, 0.
    expect(inkTouches(el, { x: 1000, y: 0 }, at(1050, 100), at(1050, 100), 1)).toBe(true);
  });

  test('finds unlocked ink only, through the spatial index', () => {
    const doc = createDocumentStore(
      docWith([
        pen('a', 0, 100),
        pen('locked', 0, 100, { locked: true }),
        rect('box', 0, 90, 100, 20),
        pen('far', 0, 400),
      ]),
    ).document;
    const index = new SpatialIndex();
    index.sync(doc.elements, sheetOrigins(doc));
    expect(inkUnder(doc, index, { x: 50, y: 50 }, { x: 50, y: 150 }, 8)).toEqual(['a']);
    expect(inkUnder(doc, index, { x: 500, y: 500 }, { x: 600, y: 600 }, 8)).toEqual([]);
  });

  test('erasing removes ink whole in one undo step, never other blocks or locked ink', () => {
    const store = createDocumentStore(
      docWith([pen('a', 0, 0), pen('locked', 0, 50, { locked: true }), rect('box', 0, 90)]),
    );
    store.change((draft) => {
      expect(eraseInk(draft, ['a', 'locked', 'box', 'missing'])).toEqual(['a']);
    });
    expect(store.document.elements.map((e) => e.id)).toEqual(['locked', 'box']);
    store.undo();
    expect(store.document.elements.map((e) => e.id)).toEqual(['a', 'locked', 'box']);
  });
});
