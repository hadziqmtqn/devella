// The lasso's hit rules and the group frame's scale and turn maths, then both through the editor.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createEditor,
  type Document,
  type Element,
  type ShapeElement,
  type StrokeElement,
  type TextElement,
} from '../src';
import { lassoSelect, pointInPolygon, resample, shareInside } from '../src/lasso/hit';
import { centerOf, localBox, type Point } from '../src/model/geometry';
import { sheetOrigins } from '../src/pages';
import { SpatialIndex } from '../src/render/spatial';
import { toSvgString } from '../src/render/svg';
import {
  groupAngle,
  groupBox,
  groupHandleAt,
  groupHandlePoints,
  rotateElement,
  scaleCorners,
  scaleElement,
  scaleFactor,
} from '../src/selection/group-transform';
import { renderOverlay } from '../src/selection/overlay';
import type { Frozen } from '../src/store';
import { type FakeElement, fakeContainer } from './fake-dom';
import { line, note, rect, style, table, textBox } from './fixtures';

const common = { parentId: null, rotation: 0, z: 0, locked: false };

function stroke(id: string, x: number, y: number, points: [number, number][]): StrokeElement {
  return {
    ...common,
    id,
    type: 'stroke',
    tool: 'pen',
    color: '#222222',
    size: 4,
    x,
    y,
    points: points.map(([px, py]) => [px, py, 0.5]),
  };
}

function docWith(elements: Element[], extra: Partial<Document> = {}): Document {
  return {
    schemaVersion: 2,
    id: 'doc_lasso',
    title: 'Lasso',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
    ...extra,
  };
}

function indexOf(doc: Frozen<Document>): SpatialIndex {
  const index = new SpatialIndex();
  index.sync(doc.elements, sheetOrigins(doc));
  return index;
}

// A rectangle loop from (x1, y1) to (x2, y2).
const loop = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  { x: x1, y: y1 },
  { x: x2, y: y1 },
  { x: x2, y: y2 },
  { x: x1, y: y2 },
];

// Ten points along a horizontal stroke from x = 0 to x = 90.
const ten = Array.from({ length: 10 }, (_, i) => [i * 10, 0] as [number, number]);

describe('lasso hit rules', () => {
  test('point in polygon closes the loop from the last point to the first', () => {
    const tri = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 0, y: 100 },
    ];
    expect(pointInPolygon({ x: 10, y: 10 }, tri)).toBe(true);
    expect(pointInPolygon({ x: 80, y: 80 }, tri)).toBe(false);
    expect(
      shareInside(
        [
          { x: 10, y: 10 },
          { x: 80, y: 80 },
        ],
        tri,
      ),
    ).toBe(0.5);
  });

  test('resample spreads points evenly by length', () => {
    const pts = resample(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      5,
    );
    expect(pts.map((p) => p.x)).toEqual([0, 25, 50, 75, 100]);
  });

  test('ink is taken when about 60% of its points are inside', () => {
    // Points at x = 0..90; a loop to x = 55 holds 6 of 10, to x = 45 only 5.
    const doc = docWith([stroke('ink', 100, 100, ten)]);
    const index = indexOf(doc);
    expect(lassoSelect(doc, index, loop(90, 80, 155, 120))).toEqual(['ink']);
    expect(lassoSelect(doc, index, loop(90, 80, 145, 120))).toEqual([]);
  });

  test('lines count points along their path', () => {
    const doc = docWith([line('l', 0, 100, 200, 100)]);
    const index = indexOf(doc);
    expect(lassoSelect(doc, index, loop(-10, 80, 130, 120))).toEqual(['l']);
    expect(lassoSelect(doc, index, loop(-10, 80, 100, 120))).toEqual([]);
  });

  test('blocks are taken when their centre is inside', () => {
    const doc = docWith([rect('a', 0, 0, 100, 60), rect('b', 300, 0, 100, 60)]);
    const index = indexOf(doc);
    // Centre of a at (50, 30): a loop over its right two thirds still takes it.
    expect(lassoSelect(doc, index, loop(40, -10, 120, 70))).toEqual(['a']);
    expect(lassoSelect(doc, index, loop(60, -10, 120, 70))).toEqual([]);
  });

  test('a lassoed element brings its group', () => {
    const doc = docWith([
      { ...rect('a', 0, 0), groupId: 'g' },
      { ...rect('b', 500, 0), groupId: 'g' },
      rect('c', 900, 0),
    ]);
    expect(lassoSelect(doc, indexOf(doc), loop(-10, -10, 120, 80)).sort()).toEqual(['a', 'b']);
  });

  test('a loop of fewer than three points takes nothing', () => {
    const doc = docWith([rect('a', 0, 0)]);
    expect(
      lassoSelect(doc, indexOf(doc), [
        { x: 0, y: 0 },
        { x: 100, y: 100 },
      ]),
    ).toEqual([]);
  });
});

describe('group frame', () => {
  test('handles sit on the frame; the knob outside its top-right corner', () => {
    const doc = docWith([rect('a', 0, 0, 100, 60), rect('b', 200, 100, 100, 60)]);
    const handles = groupHandlePoints(doc, ['a', 'b'], 1);
    expect(groupBox(doc, ['a', 'b'])).toEqual({ x: 0, y: 0, width: 300, height: 160 });
    expect(handles.map((h) => h.handle)).toEqual(['nw', 'ne', 'se', 'sw', 'rotate']);
    expect(handles[0]?.at).toEqual({ x: -6, y: -6 });
    expect(handles[4]?.at).toEqual({ x: 322, y: -22 });
    expect(groupHandleAt(doc, ['a', 'b'], 1, { x: 306, y: 166 })).toBe('se');
    expect(groupHandleAt(doc, ['a', 'b'], 1, { x: 150, y: 80 })).toBeNull();
  });

  test('one element, or only locked ones, get no frame', () => {
    const doc = docWith([
      { ...rect('a', 0, 0), locked: true },
      { ...rect('b', 200, 0), locked: true },
      rect('c', 400, 0),
    ]);
    expect(groupHandlePoints(doc, ['c'], 1)).toEqual([]);
    expect(groupHandlePoints(doc, ['a', 'b'], 1)).toEqual([]);
    expect(groupHandlePoints(doc, ['a', 'c'], 1)).toHaveLength(5);
  });

  test('the overlay draws the frame for a multi-selection, not while it moves', () => {
    const doc = docWith([rect('a', 0, 0), rect('b', 200, 0)]);
    const svg = (mode?: 'move') =>
      renderOverlay({ doc, ids: ['a', 'b'], zoom: 1, tool: { mode } }, (k) => k)
        .map((n) => toSvgString(n))
        .join('');
    expect(svg()).toContain('data-group-frame');
    expect(svg()).toContain('data-group-handle="rotate"');
    expect(svg('move')).not.toContain('data-group-frame');
  });
});

describe('group scale', () => {
  test('the factor is the pointer distance from the anchor against the corner', () => {
    const box = { x: 0, y: 0, width: 300, height: 400 };
    const [anchor, corner] = scaleCorners(box, 'se');
    expect(anchor).toEqual({ x: 0, y: 0 });
    expect(corner).toEqual({ x: 300, y: 400 });
    expect(scaleFactor(anchor, corner, { x: 600, y: 800 })).toBe(2);
    expect(scaleFactor(anchor, corner, { x: 0, y: 0 })).toBe(0.05);
    expect(scaleCorners(box, 'nw')[0]).toEqual({ x: 300, y: 400 });
  });

  test('shapes scale their size and label from the anchor', () => {
    const orig: ShapeElement = {
      ...rect('a', 100, 100, 100, 60),
      label: { text: 'Hi', style, verticalAlign: 'middle' },
    };
    const edit = structuredClone(orig);
    scaleElement(edit, orig, undefined, 2, { x: 0, y: 0 });
    expect([edit.x, edit.y, edit.width, edit.height]).toEqual([200, 200, 200, 120]);
    expect(edit.label?.style.fontSize).toBe(40);
  });

  test('text scales its font and fixed width; a note its padding and height', () => {
    const t = textBox('t', 0, 0, 'Hello', 200);
    const te = structuredClone(t) as TextElement;
    scaleElement(te, t, undefined, 1.5, { x: 0, y: 0 });
    expect(te.style.fontSize).toBe(30);
    expect(te.width).toBe(300);
    const auto = { ...t, autoWidth: true };
    const ae = structuredClone(auto) as TextElement;
    scaleElement(ae, auto, undefined, 1.5, { x: 0, y: 0 });
    expect(ae.width).toBe(200);
    const n = note('n', 0, 0, 'Note');
    const ne = structuredClone(n);
    scaleElement(ne, n, undefined, 2, { x: 0, y: 0 });
    expect([ne.style.fontSize, ne.width, ne.padding, ne.minHeight]).toEqual([40, 400, 28, 200]);
  });

  test('a table scales its columns and font; its centre keeps its place from the anchor', () => {
    const tb = table('t', 100, 100);
    const edit = structuredClone(tb);
    const before = centerOf(localBox(tb));
    scaleElement(edit, tb, undefined, 0.5, { x: 0, y: 0 });
    expect(edit.colWidths).toEqual([60, 40]);
    expect(edit.style.fontSize).toBe(10);
    const after = centerOf(localBox(edit));
    expect(after.x).toBeCloseTo(before.x / 2);
    expect(after.y).toBeCloseTo(before.y / 2);
  });

  test('ink scales its points and stroke width; pressure stays', () => {
    const s = stroke('s', 100, 50, [
      [0, 0],
      [10, 20],
    ]);
    const edit = structuredClone(s);
    scaleElement(edit, s, undefined, 2, { x: 0, y: 0 });
    expect([edit.x, edit.y, edit.size]).toEqual([200, 100, 8]);
    expect(edit.points).toEqual([
      [0, 0, 0.5],
      [20, 40, 0.5],
    ]);
  });

  test('lines scale both ends and their bend', () => {
    const l = { ...line('l', 10, 10, 110, 10), route: 'curve' as const, bend: 20 };
    const edit = structuredClone(l);
    scaleElement(edit, l, undefined, 3, { x: 10, y: 10 });
    expect([edit.x, edit.y, edit.width, edit.height, edit.bend]).toEqual([10, 10, 300, 0, 60]);
  });

  test('works in a sheet’s frame: the anchor is in world coordinates', () => {
    const r = { ...rect('a', 0, 0, 100, 100), parentId: 'sheet' };
    const edit = structuredClone(r);
    // The sheet is drawn at (1000, 0); the anchor is its corner.
    scaleElement(edit, r, { x: 1000, y: 0 }, 2, { x: 1000, y: 0 });
    expect([edit.x, edit.y, edit.width]).toEqual([0, 0, 200]);
  });
});

describe('group rotate', () => {
  test('the angle follows the knob; Shift steps by 15°', () => {
    expect(groupAngle(0, Math.PI / 2, false)).toBe(90);
    expect(groupAngle(0, (37 * Math.PI) / 180, false)).toBe(37);
    expect(groupAngle(0, (37 * Math.PI) / 180, true)).toBe(30);
  });

  test('blocks go around the centre and turn by the angle', () => {
    const r = { ...rect('a', 100, -30, 100, 60), rotation: 10 };
    const edit = structuredClone(r);
    rotateElement(edit, r, undefined, 90, { x: 0, y: 0 });
    // Centre (150, 0) goes to (0, 150).
    const c = centerOf(localBox(edit));
    expect(c.x).toBeCloseTo(0);
    expect(c.y).toBeCloseTo(150);
    expect(edit.rotation).toBe(100);
    const far = { ...r, rotation: 170 };
    const fe = structuredClone(far);
    rotateElement(fe, far, undefined, 30, { x: 0, y: 0 });
    expect(fe.rotation).toBe(-160);
  });

  test('ink turns its points around the centre and keeps its origin', () => {
    const s = stroke('s', 10, 0, [
      [0, 0],
      [10, 0],
    ]);
    const edit = structuredClone(s);
    rotateElement(edit, s, undefined, 90, { x: 0, y: 0 });
    expect([edit.x, edit.y]).toEqual([10, 0]);
    // World (10, 0) → (0, 10); (20, 0) → (0, 20).
    expect(edit.points).toEqual([
      [-10, 10, 0.5],
      [-10, 20, 0.5],
    ]);
    expect(edit.rotation).toBe(0);
  });

  test('lines turn their ends', () => {
    const l = line('l', 0, 0, 100, 0);
    const edit = structuredClone(l);
    rotateElement(edit, l, undefined, 90, { x: 50, y: 0 });
    expect(edit.x).toBeCloseTo(50);
    expect(edit.y).toBeCloseTo(-50);
    expect(edit.width).toBeCloseTo(0);
    expect(edit.height).toBeCloseTo(100);
  });
});

// The editor, with pointer events as the browser sends them; screen = world at zoom 1.
function mount(elements: Element[]) {
  vi.useFakeTimers();
  const { container, root } = fakeContainer();
  const editor = createEditor(container, { document: docWith(elements) });
  const svg = root.children[0] as FakeElement & Record<string, unknown>;
  Object.assign(svg, {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 800 }),
    setPointerCapture() {},
    releasePointerCapture() {},
    hasPointerCapture: () => true,
  });
  const pointer = (type: string, x: number, y: number, extra: Record<string, unknown> = {}) =>
    svg.dispatch({
      type,
      clientX: x,
      clientY: y,
      pointerId: 1,
      button: 0,
      shiftKey: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      preventDefault() {},
      ...extra,
    });
  const path = (points: [number, number][], extra: Record<string, unknown> = {}) => {
    const [first, ...rest] = points as [[number, number], ...[number, number][]];
    pointer('pointerdown', ...first, extra);
    for (const p of rest) pointer('pointermove', ...p, extra);
    const last = rest[rest.length - 1] ?? first;
    pointer('pointerup', ...last, extra);
  };
  const el = (id: string) => editor.getDocument().elements.find((e) => e.id === id) as Element;
  return { editor, path, el };
}

describe('lasso and group transform in the editor', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test('lasso, move, scale, rotate, and undo each as one step', () => {
    const { editor, path, el } = mount([
      rect('a', 100, 100, 100, 60),
      rect('b', 300, 100, 100, 60),
      stroke('s', 100, 300, ten),
      rect('far', 800, 600),
    ]);
    expect(editor.hasTool('lasso')).toBe(true);
    editor.setTool('lasso');
    path([
      [50, 50],
      [500, 50],
      [500, 400],
      [50, 400],
      [50, 60],
    ]);
    expect([...editor.getSelection()].sort()).toEqual(['a', 'b', 's']);
    expect(editor.getTool()).toBe('lasso');

    // Dragging inside the selection moves it, even between its elements.
    path([
      [250, 200],
      [260, 210],
      [270, 220],
    ]);
    expect([el('a').x, el('a').y]).toEqual([120, 120]);
    expect([el('s').x, el('s').y]).toEqual([120, 320]);

    // The frame: box (120, 120)–(422, 324) grown by 6; its se corner scales from nw.
    const box = groupBox(editor.getDocument(), editor.getSelection());
    if (!box) throw new Error('no box');
    const se = { x: box.x + box.width + 6, y: box.y + box.height + 6 };
    const farther = { x: box.x + box.width * 2, y: box.y + box.height * 2 };
    path([
      [se.x, se.y],
      [farther.x, farther.y],
    ]);
    const a = el('a') as ShapeElement;
    expect(a.width).toBeCloseTo(200, 0);
    expect((el('s') as StrokeElement).size).toBeCloseTo(8, 0);

    // The knob turns everything around the frame's centre.
    const box2 = groupBox(editor.getDocument(), editor.getSelection());
    if (!box2) throw new Error('no box');
    const knob = { x: box2.x + box2.width + 22, y: box2.y - 22 };
    const c = centerOf(box2);
    // A quarter turn clockwise around the centre.
    const turned = { x: c.x - (knob.y - c.y), y: c.y + (knob.x - c.x) };
    path([
      [knob.x, knob.y],
      [turned.x, turned.y],
    ]);
    expect(el('a').rotation).toBe(90);
    expect(el('far').x).toBe(800);

    editor.undo();
    expect(el('a').rotation).toBe(0);
    editor.undo();
    expect((el('a') as ShapeElement).width).toBe(100);
    editor.undo();
    expect([el('a').x, el('a').y]).toEqual([100, 100]);
  });

  test('locked elements shape the frame but stay put', () => {
    const { editor, path, el } = mount([
      rect('a', 100, 100, 100, 60),
      { ...rect('lock', 300, 100, 100, 60), locked: true },
    ]);
    editor.setSelection(['a', 'lock']);
    // se corner of the frame at (406, 166); drag it to double the box from (100, 100).
    path([
      [406, 166],
      [700, 220],
    ]);
    expect((el('a') as ShapeElement).width).toBeGreaterThan(150);
    expect(el('lock')).toMatchObject({ x: 300, y: 100, width: 100 });
  });

  test('lines attached to scaled blocks follow them', () => {
    const { editor, path, el } = mount([
      rect('a', 100, 100, 100, 60),
      rect('b', 400, 100, 100, 60),
      {
        ...line('l', 200, 130, 400, 130),
        startBinding: { elementId: 'a' },
        endBinding: { elementId: 'b' },
      },
    ]);
    editor.setSelection(['a', 'b']);
    path([
      [506, 166],
      [906, 232],
    ]);
    const b = el('b') as ShapeElement;
    const l = el('l') as ShapeElement;
    expect(b.x).toBeGreaterThan(600);
    // The line still ends on b's left side.
    expect(Math.abs(l.x + l.width - b.x)).toBeLessThan(15);
  });
});
