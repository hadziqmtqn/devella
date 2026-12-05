// The pen, highlighter and eraser through the editor (#28), with pointer events as the
// browser sends them: what shows while drawing, what lands in the document, and undo.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createEditor,
  type Document,
  type Element,
  type HighlightElement,
  type ShapeElement,
  type StrokeElement,
} from '../src';
import { type FakeElement, fakeContainer } from './fake-dom';
import { rect } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function docWith(elements: Element[]): Document {
  return {
    schemaVersion: 2,
    id: 'doc_ink',
    title: 'Ink',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
  };
}

interface PointerExtra {
  shiftKey?: boolean;
  timeStamp?: number;
  pressure?: number;
  pointerType?: string;
  getCoalescedEvents?: () => object[];
}

// An editor whose canvas sits at the page's top-left corner, so screen = world at zoom 1.
function mount(initial: Element[] = []) {
  const { container, root } = fakeContainer();
  const editor = createEditor(container, { document: docWith(initial) });
  const svg = root.children[0] as FakeElement & Record<string, unknown>;
  const captured = new Set<number>();
  Object.assign(svg, {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    setPointerCapture: (id: number) => captured.add(id),
    releasePointerCapture: (id: number) => captured.delete(id),
    hasPointerCapture: (id: number) => captured.has(id),
  });
  let time = 0;
  const pointer = (type: string, x: number, y: number, extra: PointerExtra = {}) => {
    time += 16;
    return svg.dispatch({
      type,
      clientX: x,
      clientY: y,
      pointerId: 1,
      button: 0,
      shiftKey: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      timeStamp: time,
      pointerType: 'mouse',
      pressure: 0.5,
      preventDefault() {},
      ...extra,
    });
  };
  const active = () => svg.find('data-layer', 'active')[0] as FakeElement;
  const frame = () => vi.advanceTimersByTime(20);
  const elements = () => editor.getDocument().elements;
  const draw = (points: [number, number][], extra: PointerExtra = {}) => {
    const [first, ...rest] = points as [[number, number], ...[number, number][]];
    pointer('pointerdown', ...first, extra);
    for (const p of rest) pointer('pointermove', ...p, extra);
    pointer('pointerup', ...(points.at(-1) as [number, number]), extra);
    frame();
  };
  return { editor, svg, pointer, active, frame, elements, draw };
}

const zigzag = (x: number, y: number, n = 20): [number, number][] =>
  Array.from({ length: n }, (_, i) => [x + i * 6, y + (i % 2) * 8]);

describe('the pen', () => {
  test('a drag draws in the active layer only, then adds one stroke: one undo step', () => {
    const { editor, pointer, active, frame, elements } = mount();
    editor.setTool('pen');
    pointer('pointerdown', 100, 100);
    for (const [x, y] of zigzag(100, 100).slice(1)) pointer('pointermove', x, y);
    frame();
    // Drawn live, not yet in the document.
    expect(
      active()
        .descendants()
        .some((el) => el.getAttribute('data-ink') === 'pen'),
    ).toBe(true);
    expect(elements()).toHaveLength(0);
    pointer('pointerup', 214, 100);
    frame();
    expect(active().children).toHaveLength(0);
    const stroke = elements()[0] as StrokeElement;
    expect(stroke).toMatchObject({ type: 'stroke', tool: 'pen', color: 'auto', size: 3.5 });
    expect(stroke.points.length).toBeGreaterThan(5);
    for (const [, , p] of stroke.points) expect(p).toBeGreaterThanOrEqual(0.25);
    // The tool stays picked for the next stroke.
    expect(editor.getTool()).toBe('pen');
    editor.undo();
    expect(elements()).toHaveLength(0);
  });

  test('draws with the strip settings and setTool options', () => {
    const { editor, draw, elements } = mount();
    editor.setTool('pen', { color: '#e5484d', size: 6 });
    expect(editor.getToolOptions('pen')).toEqual({ color: '#e5484d', size: 6 });
    draw(zigzag(50, 50));
    editor.setDrawingDefaults('pen', { size: 2 });
    draw(zigzag(50, 200));
    expect(elements().map((el) => (el as StrokeElement).size)).toEqual([6, 2]);
    expect((elements()[0] as StrokeElement).color).toBe('#e5484d');
  });

  test('every coalesced sample becomes a point; a stylus keeps its own pressure', () => {
    const { editor, pointer, frame, elements } = mount();
    editor.setTool('pen');
    const pen = { pointerType: 'pen', pressure: 0.9 };
    pointer('pointerdown', 10, 10, pen);
    const samples = Array.from({ length: 10 }, (_, i) => ({
      clientX: 20 + i * 10,
      clientY: 10 + (i % 2) * 10,
      timeStamp: 100 + i,
      ...pen,
    }));
    pointer('pointermove', 110, 20, { ...pen, getCoalescedEvents: () => samples });
    pointer('pointerup', 110, 20, pen);
    frame();
    const stroke = elements()[0] as StrokeElement;
    expect(stroke.points.length).toBeGreaterThanOrEqual(10);
    expect(stroke.points.at(-1)?.[2]).toBeGreaterThan(0.85);
  });

  test('a cancelled stroke (Esc, a lost pointer, another tool) is dropped; a click leaves a dot', () => {
    const { editor, pointer, active, frame, elements } = mount();
    editor.setTool('pen');
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 150, 120);
    pointer('pointercancel', 150, 120);
    frame();
    expect(active().children).toHaveLength(0);
    expect(elements()).toHaveLength(0);
    pointer('pointerdown', 300, 300);
    pointer('pointerup', 300, 300);
    frame();
    expect(elements()).toHaveLength(1);
  });
});

describe('the highlighter', () => {
  test('draws a see-through stroke; Shift makes it straight; a click marks nothing', () => {
    const { editor, draw, elements } = mount();
    editor.setTool('highlighter');
    draw(zigzag(100, 100));
    const mark = elements()[0] as HighlightElement;
    expect(mark).toMatchObject({ type: 'highlight', color: '#ffe27a', size: 18, opacity: 0.7 });
    draw(zigzag(100, 300), { shiftKey: true });
    expect((elements()[1] as HighlightElement).points).toHaveLength(2);
    draw([
      [500, 500],
      [501, 500],
    ]);
    expect(elements()).toHaveLength(2);
  });
});

describe('the eraser', () => {
  const pen = (id: string, y: number): StrokeElement => ({
    id,
    type: 'stroke',
    tool: 'pen',
    parentId: null,
    x: 100,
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
  });

  test('fades the ink it passes over, erases it whole on release, as one undo step', () => {
    const { editor, pointer, frame, svg, elements } = mount([
      pen('a', 100),
      pen('b', 200),
      pen('c', 400),
      rect('box', 150, 140, 40, 20),
    ]);
    editor.setTool('eraser');
    frame();
    const node = (id: string) => svg.find('data-id', id)[0] as FakeElement;
    // A fast swipe straight down: two samples, the strokes and the box between them.
    pointer('pointerdown', 200, 50);
    pointer('pointermove', 200, 250);
    expect(node('a').getAttribute('opacity')).toBe('0.25');
    expect(node('b').getAttribute('opacity')).toBe('0.25');
    expect(node('c').getAttribute('opacity')).toBeNull();
    expect(elements()).toHaveLength(4);
    pointer('pointerup', 200, 250);
    frame();
    expect(elements().map((el) => el.id)).toEqual(['c', 'box']);
    editor.undo();
    expect(elements().map((el) => el.id)).toEqual(['a', 'b', 'c', 'box']);
    frame();
    expect(node('a').getAttribute('opacity')).toBeNull();
  });

  test('a cancelled erase puts the faded ink back, erasing nothing', () => {
    const { editor, pointer, frame, svg, elements } = mount([pen('a', 100)]);
    editor.setTool('eraser');
    frame();
    pointer('pointerdown', 150, 90);
    pointer('pointermove', 150, 110);
    pointer('pointercancel', 150, 120);
    expect((svg.find('data-id', 'a')[0] as FakeElement).getAttribute('opacity')).toBeNull();
    pointer('pointerup', 150, 110);
    expect(elements()).toHaveLength(1);
  });
});

describe('pen gestures (#29)', () => {
  type Pt = [number, number];
  const circle = (cx: number, cy: number, r: number, n = 40): Pt[] =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return [Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r)];
    });
  const scribbleOver = (x: number, y: number): Pt[] =>
    Array.from({ length: 15 }, (_, i) => [x + i * 12, y - 20 + (i % 2) * 40]);
  const stroke = (id: string, y: number): StrokeElement => ({
    id,
    type: 'stroke',
    tool: 'pen',
    parentId: null,
    x: 100,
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
  });
  const hasPen = (el: FakeElement) =>
    el.descendants().some((d) => d.getAttribute('data-ink') === 'pen');

  test('holding still at the end turns a circle into a shape, shown before it is let go', () => {
    const { editor, pointer, active, frame, elements } = mount();
    editor.setTool('pen', { color: '#e5484d' });
    const [first, ...rest] = circle(300, 300, 80) as [Pt, ...Pt[]];
    pointer('pointerdown', ...first);
    for (const p of rest) pointer('pointermove', ...p);
    frame();
    expect(hasPen(active())).toBe(true);
    vi.advanceTimersByTime(600);
    frame();
    // The preview is the shape now, not the stroke.
    expect(hasPen(active())).toBe(false);
    expect(active().children.length).toBeGreaterThan(0);
    // Moving after it was recognised changes nothing.
    pointer('pointermove', 500, 500);
    pointer('pointerup', 500, 500);
    frame();
    expect(elements()).toHaveLength(1);
    const shape = elements()[0] as ShapeElement;
    expect(shape).toMatchObject({ type: 'shape', shape: 'ellipse', stroke: '#e5484d', fill: null });
    expect(shape.width).toBe(shape.height);
    expect(shape.width).toBeGreaterThan(150);
    editor.undo();
    expect(elements()).toHaveLength(0);
  });

  test('without the hold, or when the stroke matches nothing, it stays ink', () => {
    const { editor, pointer, draw, elements } = mount();
    editor.setTool('pen');
    draw(circle(300, 300, 80));
    expect(elements()[0]?.type).toBe('stroke');
    const wave = Array.from(
      { length: 30 },
      (_, i): Pt => [100 + i * 8, 100 + Math.round(Math.sin(i / 3) * 30)],
    ) as [Pt, ...Pt[]];
    pointer('pointerdown', ...wave[0]);
    for (const p of wave.slice(1)) pointer('pointermove', ...p);
    vi.advanceTimersByTime(600);
    pointer('pointerup', ...(wave.at(-1) as Pt));
    expect(elements().map((el) => el.type)).toEqual(['stroke', 'stroke']);
  });

  test('moving on before the hold is up starts the wait over', () => {
    const { editor, pointer, elements } = mount();
    editor.setTool('pen');
    const [first, ...rest] = circle(300, 300, 80) as [Pt, ...Pt[]];
    pointer('pointerdown', ...first);
    for (const p of rest) {
      pointer('pointermove', ...p);
      vi.advanceTimersByTime(300);
    }
    pointer('pointerup', 380, 300);
    expect(elements()[0]?.type).toBe('stroke');
  });

  test('a cancelled stroke during a hold adds nothing', () => {
    const { editor, pointer, elements } = mount();
    editor.setTool('pen');
    const [first, ...rest] = circle(300, 300, 80) as [Pt, ...Pt[]];
    pointer('pointerdown', ...first);
    for (const p of rest) pointer('pointermove', ...p);
    pointer('pointercancel', 380, 300);
    vi.advanceTimersByTime(600);
    pointer('pointerup', 380, 300);
    expect(elements()).toHaveLength(0);
  });

  test('a scribble over strokes erases them and is not kept: one undo brings them back', () => {
    const { editor, draw, elements } = mount([stroke('a', 200), stroke('b', 400)]);
    editor.setTool('pen');
    draw(scribbleOver(110, 200));
    expect(elements().map((el) => el.id)).toEqual(['b']);
    editor.undo();
    expect(elements().map((el) => el.id)).toEqual(['a', 'b']);
    // The same zig-zag over nothing is ink.
    draw(scribbleOver(110, 600));
    expect(elements()).toHaveLength(3);
  });

  test('the highlighter neither makes shapes nor scribbles out', () => {
    const { editor, pointer, draw, elements } = mount([stroke('a', 200)]);
    editor.setTool('highlighter');
    draw(scribbleOver(110, 200));
    const [first, ...rest] = circle(300, 400, 80) as [Pt, ...Pt[]];
    pointer('pointerdown', ...first);
    for (const p of rest) pointer('pointermove', ...p);
    vi.advanceTimersByTime(600);
    pointer('pointerup', 380, 400);
    expect(elements().map((el) => el.type)).toEqual(['stroke', 'highlight', 'highlight']);
  });
});
