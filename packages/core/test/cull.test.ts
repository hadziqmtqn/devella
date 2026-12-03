import { describe, expect, test, vi } from 'vitest';
import { createDocumentStore, type Document, type Element, type Sheet } from '../src';
import { worldBox as worldBounds } from '../src/model/geometry';
import { SpatialIndex } from '../src/render/spatial';
import { SceneView } from '../src/render/view';
import { FakeDocument, type FakeElement } from './fake-dom';
import { example, rect } from './fixtures';

const sheet = (id: string, x: number, y = 0): Sheet => ({
  id,
  name: id,
  x,
  y,
  width: 400,
  height: 300,
  paper: { color: '#fffdf9', template: 'blank', spacing: 32, lineColor: '#ccc' },
  order: 0,
});

const doc = (
  sheets: Sheet[],
  elements: Element[],
  mode: Document['layout']['mode'] = 'free',
): Document => ({
  ...(structuredClone(example) as Document),
  layout: { mode, notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  sheets: sheets.map((s, order) => ({ ...s, order })),
  elements,
});

// A row of 100 × 60 rectangles, 200 px apart: r0 at x 0, r1 at 200, …
const row = (count: number) => Array.from({ length: count }, (_, i) => rect(`r${i}`, i * 200, 0));

describe('the spatial index', () => {
  test('finds elements by world box, with sheets offsetting their elements', () => {
    const index = new SpatialIndex();
    const sheets = new Map([['s', sheet('s', 1000, 500)]]);
    index.sync([rect('free', 0, 0), { ...rect('on', 10, 10), parentId: 's' }], sheets);
    expect(index.size).toBe(2);
    expect(index.search({ x: 0, y: 0, width: 50, height: 50 })).toEqual(new Set(['free']));
    expect(index.search({ x: 1010, y: 510, width: 5, height: 5 })).toEqual(new Set(['on']));
    expect(index.search({ x: 3000, y: 3000, width: 5, height: 5 }).size).toBe(0);
  });

  test('a turned block is found where its corners reach', () => {
    const note = {
      ...structuredClone(example.elements[0]),
      id: 'n',
      parentId: null,
      type: 'note',
      x: 0,
      y: 0,
      text: '',
      width: 200,
      minHeight: 60,
      padding: 0,
      color: '#fff2b8',
      rotation: 90,
    } as Element;
    const box = worldBounds(note, undefined);
    expect(box.width).toBeCloseTo(60, 6);
    expect(box.height).toBeCloseTo(200, 6);
    expect(box.y).toBeCloseTo(-70, 6);
  });

  test('sync re-indexes changed elements only and drops deleted ones', () => {
    const index = new SpatialIndex();
    const elements = row(10);
    index.sync(elements, new Map());
    const moved = { ...rect('r3', 5000, 5000) };
    const next = [...elements.slice(0, 3), moved, ...elements.slice(4, 9)];
    index.sync(next, new Map());
    expect(index.size).toBe(9);
    expect(index.search({ x: 600, y: 0, width: 10, height: 10 }).size).toBe(0);
    expect(index.search({ x: 5000, y: 5000, width: 10, height: 10 })).toEqual(new Set(['r3']));
    expect(index.search({ x: 1800, y: 0, width: 10, height: 10 }).size).toBe(0); // r9 deleted
  });
});

describe('viewport culling', () => {
  function setup(d: Document, size: { width: number; height: number } | null) {
    const dom = new FakeDocument();
    const svg = dom.createElementNS('', 'svg');
    const view = new SceneView(svg as unknown as SVGSVGElement, { idPrefix: 't' });
    const store = createDocumentStore(d);
    view.setSize(size);
    view.update(store.document);
    const ids = () =>
      svg
        .find('data-id')
        .map((el) => el.getAttribute('data-id'))
        .sort((a, b) => Number(a?.slice(1)) - Number(b?.slice(1)));
    const node = (id: string) => svg.find('data-id', id)[0];
    const sheets = () => svg.find('data-sheet').map((el) => el.getAttribute('data-sheet'));
    return { svg, view, store, ids, node, sheets, draw: () => view.update(store.document) };
  }

  test('without a size everything is drawn', () => {
    const { ids } = setup(doc([], row(20)), null);
    expect(ids()).toHaveLength(20);
  });

  test('only elements near the screen are in the DOM', () => {
    // 400 px wide screen at zoom 1: the DOM holds x -200 … 600 (half a screen each side).
    const { ids } = setup(doc([], row(20)), { width: 400, height: 300 });
    expect(ids()).toEqual(['r0', 'r1', 'r2', 'r3']);
  });

  test('a short pan touches no DOM; a long one swaps elements, reusing their nodes', () => {
    const { store, ids, node, draw, svg } = setup(doc([], row(20)), { width: 400, height: 300 });
    const r2 = node('r2');
    const loose = svg.find('data-layer', 'loose')[0] as FakeElement;
    const insert = vi.spyOn(loose, 'insertBefore');

    store.setViewport({ x: -80, y: 0, zoom: 1 }); // the screen is now x 80 … 480
    draw();
    expect(insert).not.toHaveBeenCalled();
    expect(ids()).toEqual(['r0', 'r1', 'r2', 'r3']);

    store.setViewport({ x: -2000, y: 0, zoom: 1 }); // x 2000 … 2400
    draw();
    expect(ids()).toEqual(['r9', 'r10', 'r11', 'r12', 'r13']);
    expect(r2?.parentNode).toBeNull();

    store.setViewport({ x: 0, y: 0, zoom: 1 });
    draw();
    expect(ids()).toEqual(['r0', 'r1', 'r2', 'r3']);
    expect(node('r2')).toBe(r2); // unchanged while away: not rebuilt
  });

  test('a big pan step puts what is on screen in at once and the rest over a few frames', () => {
    // 10 × 10 squares every 20 px: 100 columns, 30 rows, in z order left to right, top to bottom.
    const grid = Array.from({ length: 3000 }, (_, i) => ({
      ...rect(`g${i}`, (i % 100) * 20, Math.floor(i / 100) * 20, 10, 10),
      z: i,
    }));
    const { store, view, ids, draw, svg } = setup(doc([], grid), { width: 400, height: 300 });
    expect(view.filling).toBe(false); // a new document is drawn whole

    store.setViewport({ x: -400, y: 0, zoom: 1 }); // the screen is now x 400 … 800, y 0 … 300
    draw();
    const onScreen = grid.filter((el) => el.x + 10 >= 400 && el.x <= 800 && el.y <= 300);
    const present = new Set(ids());
    expect(onScreen.every((el) => present.has(el.id))).toBe(true);
    expect(view.filling).toBe(true);

    // The area is now x 200 … 1000, y -150 … 450: the rest comes 40 at a time.
    const area = grid.filter((el) => el.x + 10 >= 200 && el.x <= 1000 && el.y <= 450);
    let frames = 0;
    let before = present.size;
    while (view.filling) {
      view.fill();
      frames += 1;
      const now = ids().length;
      expect(now - before).toBeLessThanOrEqual(40);
      before = now;
    }
    expect(ids()).toEqual(area.map((el) => el.id));
    expect(frames).toBe(Math.ceil((area.length - present.size) / 40));

    // Drawing order is z order, whatever order the elements came in.
    const layer = svg.find('data-layer', 'loose')[0] as FakeElement;
    const order = layer.children.map((el) => Number(el.getAttribute('data-id')?.slice(1)));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  test('a document change while filling draws the whole area at once', () => {
    const grid = Array.from({ length: 3000 }, (_, i) =>
      rect(`g${i}`, (i % 100) * 20, Math.floor(i / 100) * 20, 10, 10),
    );
    const { store, view, ids, draw } = setup(doc([], grid), { width: 400, height: 300 });
    store.setViewport({ x: -400, y: 0, zoom: 1 });
    draw();
    expect(view.filling).toBe(true);
    store.change((d) => d.set('title', 'renamed'));
    draw();
    expect(view.filling).toBe(false);
    const area = grid.filter((el) => el.x + 10 >= 200 && el.x <= 1000 && el.y <= 450);
    expect(ids()).toHaveLength(area.length);
  });

  test('a pan that drops the first elements moves none of the kept ones', () => {
    const { store, ids, node, draw, svg } = setup(doc([], row(20)), { width: 400, height: 300 });
    const kept = ['r1', 'r2', 'r3'].map((id) => node(id));
    const loose = svg.find('data-layer', 'loose')[0] as FakeElement;
    const insert = vi.spyOn(loose, 'insertBefore');

    store.setViewport({ x: -400, y: 0, zoom: 1 }); // x 400 … 800, kept: 200 … 1000
    draw();
    expect(ids()).toEqual(['r1', 'r2', 'r3', 'r4', 'r5']);
    // Only the new ones go in; the ones that stay are not taken out and put back.
    const inserted = insert.mock.calls.map(([n]) => (n as FakeElement).getAttribute('data-id'));
    expect(inserted).toEqual(['r4', 'r5']);
    expect(['r1', 'r2', 'r3'].map((id) => node(id))).toEqual(kept);
  });

  test('zooming out brings more in; zooming far back in lets them go', () => {
    const { store, ids, draw } = setup(doc([], row(20)), { width: 400, height: 300 });
    store.setViewport({ x: 0, y: 0, zoom: 0.25 }); // x 0 … 1600, kept: -800 … 2400
    draw();
    expect(ids()).toHaveLength(13);
    store.setViewport({ x: 0, y: 0, zoom: 1 });
    draw();
    expect(ids()).toEqual(['r0', 'r1', 'r2', 'r3']);
  });

  test('an element changed while away is drawn fresh when it comes back', () => {
    const { store, node, draw } = setup(doc([], row(20)), { width: 400, height: 300 });
    store.change((d) =>
      d.updateElement('r15', (el) => {
        el.y = 40;
      }),
    );
    draw();
    expect(node('r15')).toBeUndefined();
    store.setViewport({ x: -3000, y: 0, zoom: 1 });
    draw();
    expect(node('r15')?.find('data-shape')[0]?.getAttribute('transform')).toBe(
      'translate(3000 40)',
    );
  });

  test('editing moves an element into and out of view', () => {
    const { store, ids, draw } = setup(doc([], row(20)), { width: 400, height: 300 });
    store.change((d) =>
      d.updateElement('r10', (el) => {
        el.x = 50;
        el.z = 1;
      }),
    );
    draw();
    expect(ids()).toEqual(['r0', 'r1', 'r2', 'r3', 'r10']);
    store.change((d) => d.removeElements(['r1']));
    draw();
    expect(ids()).toEqual(['r0', 'r2', 'r3', 'r10']);
  });

  test('sheets off screen leave the DOM with their elements', () => {
    const { store, sheets, ids, draw } = setup(
      doc(
        [sheet('near', 0), sheet('far', 5000)],
        [
          { ...rect('r0', 10, 10), parentId: 'near' },
          { ...rect('r1', 10, 10), parentId: 'far' },
        ],
      ),
      { width: 400, height: 300 },
    );
    expect(sheets()).toEqual(['near']);
    expect(ids()).toEqual(['r0']);
    store.setViewport({ x: -5000, y: 0, zoom: 1 });
    draw();
    expect(sheets()).toEqual(['far']);
    expect(ids()).toEqual(['r1']);
  });

  test('in notebook layout, culling follows where pages are drawn, not their x, y', () => {
    // Pages stack 300 + 48 px apart: p1 at y 0, p2 at 348, p3 at 696. Their own x, y say
    // otherwise and must be ignored.
    const { store, sheets, ids, draw, svg } = setup(
      doc(
        [sheet('p1', 9000, 9000), sheet('p2', 9000, 9000), sheet('p3', 0, 0)],
        [
          { ...rect('r0', 10, 10), parentId: 'p1' },
          { ...rect('r1', 10, 10), parentId: 'p2' },
          { ...rect('r2', 10, 10), parentId: 'p3' },
        ],
        'notebook',
      ),
      { width: 400, height: 300 }, // kept: y -150 … 450
    );
    expect(sheets()).toEqual(['p1', 'p2']);
    expect(ids()).toEqual(['r0', 'r1']);
    // A page partly in the area keeps its paper and clip path.
    const p2 = svg.find('data-sheet', 'p2')[0] as FakeElement;
    expect(p2.find('class', 'paper')).toHaveLength(1);
    expect(p2.descendants().some((el) => el.tagName === 'clipPath')).toBe(true);

    store.setViewport({ x: 0, y: -700, zoom: 1 }); // y 700 … 1000, kept: 550 … 1150
    draw();
    expect(sheets()).toEqual(['p2', 'p3']); // p2's lower part is in the area, r1 at its top is not
    expect(ids()).toEqual(['r2']);
  });

  test('a new size takes effect on the next update', () => {
    const { view, ids, draw } = setup(doc([], row(20)), { width: 400, height: 300 });
    view.setSize({ width: 1200, height: 300 }); // kept: -600 … 1800
    expect(ids()).toHaveLength(4);
    draw();
    expect(ids()).toHaveLength(10);
    view.setSize(null);
    draw();
    expect(ids()).toHaveLength(20);
  });
});
