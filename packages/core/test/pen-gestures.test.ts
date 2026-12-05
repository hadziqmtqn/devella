// The pen's gestures without a DOM (#29): the shape recogniser, the scribble detector, what a
// scribble covers, and the shape a held stroke becomes.

import { describe, expect, test } from 'vitest';
import {
  addInkShape,
  createDocumentStore,
  type Document,
  type Element,
  isScribble,
  type RecognisedShape,
  recogniseShape,
  type ShapeElement,
  type Sheet,
  type StrokeElement,
  scribbledInk,
} from '../src';
import { sheetOrigins } from '../src/pages';
import { SpatialIndex } from '../src/render/spatial';
import { rect } from './fixtures';

type P = [number, number];

// A steady wobble, so hand-drawn input is the same on every run.
const jitter = (i: number, amount: number) => Math.sin(i * 12.9898) * amount;

/** Points around an ellipse, starting at angle `start`, `turns` times round. */
function ellipse(cx: number, cy: number, rx: number, ry: number, n = 48, turns = 1, noise = 0) {
  return Array.from({ length: n + 1 }, (_, i): P => {
    const a = (i / n) * Math.PI * 2 * turns - Math.PI / 2;
    return [cx + Math.cos(a) * rx + jitter(i, noise), cy + Math.sin(a) * ry + jitter(i + 7, noise)];
  });
}

/** A closed path through `corners`, `step` px between points. */
function polygon(corners: P[], step = 8, noise = 0): P[] {
  const out: P[] = [];
  const ring = [...corners, corners[0] as P];
  for (let c = 1; c < ring.length; c++) {
    const [ax, ay] = ring[c - 1] as P;
    const [bx, by] = ring[c] as P;
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < n; k++) {
      const i = out.length;
      out.push([
        ax + ((bx - ax) * k) / n + jitter(i, noise),
        ay + ((by - ay) * k) / n + jitter(i + 3, noise),
      ]);
    }
  }
  out.push(ring.at(-1) as P);
  return out;
}

const box = (x: number, y: number, w: number, h: number): P[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];
const rhombus = (x: number, y: number, w: number, h: number): P[] => [
  [x + w / 2, y],
  [x + w, y + h / 2],
  [x + w / 2, y + h],
  [x, y + h / 2],
];
const line = (from: P, to: P, n = 30, noise = 0): P[] =>
  Array.from(
    { length: n + 1 },
    (_, i): P => [
      from[0] + ((to[0] - from[0]) * i) / n + jitter(i, noise),
      from[1] + ((to[1] - from[1]) * i) / n + jitter(i + 5, noise),
    ],
  );
/** A zig-zag of `n` strokes, `width` across and `height` tall, moving right as it goes. */
const zigzag = (x: number, y: number, n = 12, width = 120, height = 40): P[] =>
  Array.from({ length: n + 1 }, (_, i): P => [x + (i * width) / n, y + (i % 2) * height]);
/** The same zig-zag walked in small steps, as a mouse would send it. */
const dense = (points: P[], step = 3): P[] => {
  const out: P[] = [points[0] as P];
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1] as P;
    const [bx, by] = points[i] as P;
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return out;
};

type Boxed = Exclude<RecognisedShape, { kind: 'line' }>;

const kind = (points: P[]) => recogniseShape(points)?.kind ?? null;

describe('recogniseShape', () => {
  test('a loop drawn round a circle is a circle: an ellipse with equal sides', () => {
    const shape = recogniseShape(ellipse(200, 200, 60, 60, 48, 1, 2));
    expect(shape?.kind).toBe('ellipse');
    const s = shape as Boxed;
    expect(s.width).toBe(s.height);
    expect(s.width).toBeCloseTo(120, -1);
    expect(Math.abs(s.x + s.width / 2 - 200)).toBeLessThan(2);
  });

  test('a wide loop is an ellipse that keeps its proportions', () => {
    const s = recogniseShape(ellipse(300, 100, 100, 50, 60, 1, 1.5)) as Boxed;
    expect(s.kind).toBe('ellipse');
    expect(s.width).toBeCloseTo(200, -1);
    expect(s.height).toBeCloseTo(100, -1);
  });

  test('a loop that overshoots its start, as hands do, is still a circle', () => {
    expect(kind(ellipse(0, 0, 50, 50, 52, 1.08, 1.5))).toBe('ellipse');
  });

  test('rectangles, wide, tall and wobbly, keep their box', () => {
    const s = recogniseShape(polygon(box(10, 20, 200, 100), 8, 1.5));
    expect(s).toMatchObject({ kind: 'rect' });
    const r = s as Boxed;
    expect(r.x).toBeCloseTo(10, -1);
    expect(r.width).toBeCloseTo(200, -1);
    expect(kind(polygon(box(0, 0, 60, 140), 6, 1))).toBe('rect');
    expect(kind(polygon(box(0, 0, 100, 100), 6))).toBe('rect');
  });

  test('diamonds, from any corner', () => {
    expect(kind(polygon(rhombus(0, 0, 160, 120), 8, 1))).toBe('diamond');
    const fromSide = polygon(rhombus(0, 0, 100, 100), 6);
    expect(kind([...fromSide.slice(10), ...fromSide.slice(1, 11)])).toBe('diamond');
  });

  test('a straight stroke is a line from its first point to its last, at any angle', () => {
    const s = recogniseShape(line([10, 10], [210, 10], 30, 1.5));
    expect(s?.kind).toBe('line');
    const l = s as Extract<RecognisedShape, { kind: 'line' }>;
    expect(Math.hypot(l.from.x - 10, l.from.y - 10)).toBeLessThan(3);
    expect(Math.hypot(l.to.x - 210, l.to.y - 10)).toBeLessThan(3);
    expect(kind(line([0, 0], [120, 160], 30, 2))).toBe('line');
    expect(kind(line([0, 0], [0, -80]))).toBe('line');
  });

  test('near misses stay ink', () => {
    // An arc: its ends are far apart, but it bows too much to be a line.
    const arc = ellipse(0, 0, 80, 80, 48).slice(0, 25);
    expect(kind(arc)).toBeNull();
    // A loop left wide open.
    expect(kind(ellipse(0, 0, 60, 60, 48).slice(0, 34))).toBeNull();
    // Too small to be a shape: a dot, a tick, a tiny circle.
    expect(kind(ellipse(0, 0, 6, 6))).toBeNull();
    expect(kind(line([0, 0], [10, 0]))).toBeNull();
    expect(kind([[0, 0]])).toBeNull();
    // A closed loop flattened almost to a line.
    expect(kind(polygon(box(0, 0, 200, 10), 8))).toBeNull();
    // A wave, a zig-zag, a spiral, a star: none of the four.
    expect(kind(Array.from({ length: 40 }, (_, i): P => [i * 6, Math.sin(i / 3) * 30]))).toBeNull();
    expect(kind(zigzag(0, 0))).toBeNull();
    const spiral = Array.from({ length: 80 }, (_, i): P => {
      const a = i / 6;
      return [Math.cos(a) * (10 + i), Math.sin(a) * (10 + i)];
    });
    expect(kind(spiral)).toBeNull();
    const star = Array.from({ length: 10 }, (_, i): P => {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? 100 : 38;
      return [Math.cos(a) * r, Math.sin(a) * r];
    });
    expect(kind(polygon(star, 6))).toBeNull();
  });
});

describe('isScribble', () => {
  test('a zig-zag that turns back six times or more is a scribble', () => {
    expect(isScribble(dense(zigzag(0, 0, 12)), 1)).toBe(true);
    // Up and down instead of side to side.
    const upDown = zigzag(0, 0, 10).map(([x, y]): P => [y, x]);
    expect(isScribble(dense(upDown), 1)).toBe(true);
  });

  test('fewer turns, a wave, a line, a circle or two, or a shape are not', () => {
    expect(isScribble(dense(zigzag(0, 0, 5)), 1)).toBe(false);
    expect(
      isScribble(
        Array.from({ length: 60 }, (_, i): P => [i * 5, Math.sin(i / 4) * 20]),
        1,
      ),
    ).toBe(false);
    expect(isScribble(line([0, 0], [300, 0], 60), 1)).toBe(false);
    expect(isScribble(ellipse(0, 0, 50, 50, 60, 2), 1)).toBe(false);
    expect(isScribble(polygon(box(0, 0, 100, 80), 4), 1)).toBe(false);
    expect(isScribble(zigzag(0, 0, 6).slice(0, 5), 1)).toBe(false);
  });

  test('turns too small to see at this zoom do not count', () => {
    // 1.5 px tall at 100%: hand tremor, not a scribble.
    const tremor = zigzag(0, 0, 30, 20, 1.5);
    expect(isScribble(dense(tremor, 1), 1)).toBe(false);
    // Zoomed in eight times, the same world size is 12 screen px: a scribble.
    expect(isScribble(dense(tremor, 0.2), 8)).toBe(true);
  });
});

// A pen stroke at x, y running 200 px right.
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
    [200, 0, 0.5],
  ],
  ...extra,
});

const page: Sheet = {
  id: 'page',
  name: 'Page 1',
  x: 1000,
  y: 0,
  width: 400,
  height: 400,
  paper: { color: '#ffffff', template: 'blank', spacing: 32, lineColor: '#dddddd' },
  order: 0,
};

function docWith(elements: Element[], sheets: Sheet[] = []): Document {
  return {
    schemaVersion: 2,
    id: 'doc_gestures',
    title: 'Gestures',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets,
    elements,
    assets: {},
  };
}

function indexed(elements: Element[], sheets: Sheet[] = []) {
  const store = createDocumentStore(docWith(elements, sheets));
  const index = new SpatialIndex();
  index.sync(store.document.elements, sheetOrigins(store.document));
  return { store, doc: store.document, index };
}

describe('scribbledInk', () => {
  test('takes the unlocked ink a scribble runs over, never other blocks', () => {
    const { doc, index } = indexed([
      pen('under', 0, 100),
      pen('locked', 0, 110, { locked: true }),
      pen('far', 0, 400),
      rect('box', 0, 80, 200, 50),
      {
        id: 'mark',
        type: 'highlight',
        parentId: null,
        x: 0,
        y: 120,
        rotation: 0,
        z: 0,
        locked: false,
        color: '#ffe066',
        size: 18,
        opacity: 0.7,
        points: [
          [0, 0],
          [200, 0],
        ],
      },
    ]);
    const scribble = dense(zigzag(20, 85, 14, 160, 40));
    expect(scribbledInk(doc, index, scribble, 1).sort()).toEqual(['mark', 'under']);
  });

  test('a scribble over nothing, or a stroke that is no scribble, takes nothing', () => {
    const { doc, index } = indexed([pen('a', 0, 100)]);
    expect(scribbledInk(doc, index, dense(zigzag(0, 500)), 1)).toEqual([]);
    expect(scribbledInk(doc, index, line([100, 50], [100, 150]), 1)).toEqual([]);
  });

  test('ink on a page is found where the page is drawn', () => {
    const { doc, index } = indexed([pen('on-page', 0, 100, { parentId: 'page' })], [page]);
    expect(scribbledInk(doc, index, dense(zigzag(1020, 85, 14, 160, 40)), 1)).toEqual(['on-page']);
    expect(scribbledInk(doc, index, dense(zigzag(20, 85, 14, 160, 40)), 1)).toEqual([]);
  });
});

describe('addInkShape', () => {
  test('adds the shape on top, hand-drawn in the pen colour, with no fill: one undo step', () => {
    const { store } = indexed([pen('a', 0, 0)]);
    let id = '';
    store.change((draft) => {
      id = addInkShape(
        draft,
        { kind: 'ellipse', x: 10, y: 20, width: 100, height: 100 },
        { x: 60, y: 20 },
        {
          color: '#e5484d',
          seed: 7,
        },
      );
    });
    const el = store.document.elements.find((e) => e.id === id) as ShapeElement;
    expect(el).toMatchObject({
      type: 'shape',
      shape: 'ellipse',
      parentId: null,
      x: 10,
      y: 20,
      width: 100,
      height: 100,
      stroke: '#e5484d',
      fill: null,
      strokeStyle: 'hand',
      seed: 7,
      z: 1,
    });
    store.undo();
    expect(store.document.elements.map((e) => e.id)).toEqual(['a']);
  });

  test('goes on the page the stroke started on, in its coordinates; a line has no arrowhead', () => {
    const { store } = indexed([], [page]);
    store.change((draft) => {
      addInkShape(
        draft,
        { kind: 'line', from: { x: 1050, y: 40 }, to: { x: 1250, y: 60 } },
        { x: 1050, y: 40 },
        {
          color: 'auto',
          seed: 1,
        },
      );
      addInkShape(
        draft,
        { kind: 'rect', x: 980, y: 100, width: 100, height: 50 },
        { x: 1010, y: 100 },
        {
          color: 'auto',
          seed: 2,
        },
      );
    });
    const [lineEl, rectEl] = store.document.elements as ShapeElement[];
    expect(lineEl).toMatchObject({
      shape: 'line',
      parentId: 'page',
      x: 50,
      y: 40,
      width: 200,
      height: 20,
      route: 'straight',
    });
    expect(lineEl?.fill).toBeNull();
    // Starts on the page though its box pokes out to the left.
    expect(rectEl).toMatchObject({
      shape: 'rect',
      parentId: 'page',
      x: -20,
      y: 100,
      edges: 'round',
    });
  });
});
