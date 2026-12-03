// The select tool through the editor, with pointer and key events as the browser sends them.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEditor, type Document, type Element, type ShapeElement } from '../src';
import { type FakeElement, fakeContainer } from './fake-dom';
import { line, rect } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function docWith(elements: Element[], extra: Partial<Document> = {}): Document {
  return {
    schemaVersion: 2,
    id: 'doc_sel',
    title: 'Selection',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
    ...extra,
  };
}

// An editor whose canvas sits at the page's top-left corner, so screen = world at zoom 1.
function mount(elements: Element[], extra: Partial<Document> = {}) {
  const { container, root } = fakeContainer();
  const editor = createEditor(container, { document: docWith(elements, extra) });
  const svg = root.children[0] as FakeElement & Record<string, unknown>;
  const captured = new Set<number>();
  Object.assign(svg, {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    setPointerCapture: (id: number) => captured.add(id),
    releasePointerCapture: (id: number) => captured.delete(id),
    hasPointerCapture: (id: number) => captured.has(id),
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
  const click = (x: number, y: number, extra: Record<string, unknown> = {}) => {
    pointer('pointerdown', x, y, extra);
    pointer('pointerup', x, y, extra);
  };
  const drag = (
    from: [number, number],
    to: [number, number],
    extra: Record<string, unknown> = {},
  ) => {
    pointer('pointerdown', ...from, extra);
    pointer('pointermove', (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, extra);
    pointer('pointermove', ...to, extra);
    pointer('pointerup', ...to, extra);
  };
  const key = (k: string, extra: Record<string, unknown> = {}, target: unknown = svg) =>
    root.dispatch({
      type: 'keydown',
      key: k,
      shiftKey: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      repeat: false,
      defaultPrevented: false,
      composedPath: () => [target],
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...extra,
    });
  const el = (id: string) => editor.getDocument().elements.find((e) => e.id === id);
  // The editor draws on a timer when there is no window.
  const frame = () => vi.advanceTimersByTime(20);
  const overlay = () => svg.find('data-layer', 'overlay')[0] as FakeElement;
  return { editor, root, svg, pointer, click, drag, key, el, frame, overlay };
}

describe('selecting', () => {
  test('a click selects the topmost element; a click on nothing clears', () => {
    const { editor, click } = mount([
      { ...rect('below', 0, 0), z: 1 },
      { ...rect('above', 50, 20), z: 2 },
    ]);
    const events: (readonly string[])[] = [];
    editor.on('selectionchange', ({ ids }) => events.push(ids));
    click(60, 30);
    expect(editor.getSelection()).toEqual(['above']);
    click(10, 10);
    expect(editor.getSelection()).toEqual(['below']);
    click(400, 400);
    expect(editor.getSelection()).toEqual([]);
    expect(events).toEqual([['above'], ['below'], []]);
  });

  test('Shift adds to the selection, and takes an element out again', () => {
    const { editor, click } = mount([rect('a', 0, 0), rect('b', 200, 0)]);
    click(10, 10);
    click(210, 10, { shiftKey: true });
    expect(editor.getSelection()).toEqual(['a', 'b']);
    click(10, 10, { shiftKey: true });
    expect(editor.getSelection()).toEqual(['b']);
  });

  test('a box drag selects what it overlaps; with Shift it adds', () => {
    const { editor, drag, click, frame, overlay } = mount([
      rect('a', 0, 0),
      rect('b', 200, 0),
      rect('c', 0, 300),
    ]);
    drag([-20, -20], [150, 100]);
    expect(editor.getSelection()).toEqual(['a']);
    drag([-20, 280], [20, 320], { shiftKey: true });
    expect(editor.getSelection()).toEqual(['a', 'c']);
    // The selection box shows only while dragging.
    frame();
    expect(overlay().find('data-marquee')).toHaveLength(0);
    click(500, 500);
    expect(editor.getSelection()).toEqual([]);
  });

  test('selection is view state: not saved, not an undo step, and pruned when ids leave', () => {
    const { editor, click, key } = mount([rect('a', 0, 0)]);
    const changes = vi.fn();
    editor.on('change', changes);
    click(10, 10);
    vi.advanceTimersByTime(1000);
    expect(changes).not.toHaveBeenCalled();
    expect(editor.undo()).toBe(false);

    key('d', { ctrlKey: true });
    const copies = editor.getSelection();
    expect(copies).toHaveLength(1);
    expect(copies[0]).not.toBe('a');
    editor.undo();
    expect(editor.getSelection()).toEqual([]);

    editor.setSelection(['a', 'missing']);
    expect(editor.getSelection()).toEqual(['a']);
    editor.load(docWith([rect('other', 0, 0)]));
    expect(editor.getSelection()).toEqual([]);
  });

  test('changing the selection redraws the overlay, not the scene', () => {
    const { editor, svg, click, frame, overlay } = mount([rect('a', 0, 0), rect('b', 200, 0)]);
    const node = () => svg.find('data-id', 'a')[0];
    const before = node();
    click(10, 10);
    frame();
    expect(overlay().find('data-selected', 'a')).toHaveLength(1);
    expect(overlay().find('data-handle')).toHaveLength(9);
    editor.setSelection(['a', 'b']);
    frame();
    expect(overlay().find('data-selected')).toHaveLength(2);
    expect(overlay().find('data-handle')).toHaveLength(0);
    expect(node()).toBe(before);
  });
});

describe('moving, resizing and turning', () => {
  test('dragging moves every selected element, as one undo step', () => {
    const { editor, click, drag, el } = mount([rect('a', 0, 0), rect('b', 200, 0)]);
    click(10, 10);
    click(210, 10, { shiftKey: true });
    drag([50, 30], [90, 70], { altKey: true });
    expect(el('a')).toMatchObject({ x: 40, y: 40 });
    expect(el('b')).toMatchObject({ x: 240, y: 40 });
    expect(editor.undo()).toBe(true);
    expect(el('a')).toMatchObject({ x: 0, y: 0 });
    expect(el('b')).toMatchObject({ x: 200, y: 0 });
    expect(editor.undo()).toBe(false);
    expect(editor.getSelection()).toEqual(['a', 'b']);
  });

  test('a press that barely moves is a click, not a move', () => {
    const { editor, drag, el } = mount([rect('a', 0, 0)]);
    drag([10, 10], [11, 11]);
    expect(el('a')).toMatchObject({ x: 0, y: 0 });
    expect(editor.undo()).toBe(false);
  });

  test('moving snaps to other blocks and shows a guide; Alt moves freely', () => {
    const { pointer, el, frame, overlay } = mount([rect('a', 0, 0), rect('b', 300, 200)]);
    pointer('pointerdown', 10, 10);
    pointer('pointermove', 20, 20);
    pointer('pointermove', 14, 204); // top edge at 194 is 6 from b's top edge (200)
    frame();
    expect(el('a')).toMatchObject({ x: 4, y: 200 });
    expect(overlay().find('data-guide', 'y:200')).toHaveLength(1);
    pointer('pointermove', 14, 204, { altKey: true });
    frame();
    expect(el('a')).toMatchObject({ x: 4, y: 194 });
    expect(overlay().find('data-guide')).toHaveLength(0);
    pointer('pointerup', 14, 204, { altKey: true });
  });

  test('a cancelled drag puts everything back and leaves no undo step', () => {
    const { editor, pointer, el } = mount([rect('a', 0, 0)]);
    editor.moveElements(5, 0, ['a']);
    pointer('pointerdown', 10, 10);
    pointer('pointermove', 60, 60, { altKey: true });
    expect(el('a')).toMatchObject({ x: 55, y: 50 });
    pointer('pointercancel', 60, 60);
    expect(el('a')).toMatchObject({ x: 5, y: 0 });
    expect(editor.undo()).toBe(true); // the API move, nothing else
    expect(el('a')).toMatchObject({ x: 0, y: 0 });
    expect(editor.undo()).toBe(false);
  });

  test('a handle resizes, as one undo step', () => {
    const { editor, click, drag, el } = mount([rect('a', 0, 0, 100, 60)]);
    click(10, 10);
    // The se handle sits 4 px outside the corner.
    drag([104, 64], [154, 94], { altKey: true });
    expect(el('a')).toMatchObject({ x: 0, y: 0, width: 150, height: 90 });
    editor.undo();
    expect(el('a')).toMatchObject({ width: 100, height: 60 });
    expect(editor.undo()).toBe(false);
  });

  test('the knob turns around the centre; Shift steps by 15°; one undo step', () => {
    const { editor, click, pointer, el, frame, overlay } = mount([rect('a', 0, 0, 100, 60)]);
    click(50, 30);
    // The knob is off the top-right corner: (104 + 16, -4 - 16).
    const knob = { x: 120, y: -20 };
    const c = { x: 50, y: 30 };
    const turn = (deg: number, shift = false) => {
      const a = Math.atan2(knob.y - c.y, knob.x - c.x) + (deg * Math.PI) / 180;
      const r = Math.hypot(knob.x - c.x, knob.y - c.y);
      pointer('pointermove', c.x + r * Math.cos(a), c.y + r * Math.sin(a), { shiftKey: shift });
    };
    pointer('pointerdown', knob.x, knob.y);
    turn(37);
    expect(el('a')?.rotation).toBe(37);
    frame();
    expect(overlay().find('data-angle', '37')).toHaveLength(1);
    turn(37, true);
    expect(el('a')?.rotation).toBe(30);
    pointer('pointerup', 0, 0);
    editor.undo();
    expect(el('a')?.rotation).toBe(0);
    expect(editor.undo()).toBe(false);
  });

  test('lines, ink and tape get no knob', () => {
    const { click, frame, overlay } = mount([line('l', 0, 0, 100, 0)]);
    click(30, 0);
    frame();
    expect(
      overlay()
        .find('data-handle')
        .map((h) => h.getAttribute('data-handle')),
    ).toEqual(['start', 'end', 'bend']);
  });

  test('a line dragged on its own lets go of blocks that stay', () => {
    const { editor, click, drag, el } = mount([
      rect('a', 0, 0),
      rect('b', 300, 0),
      {
        ...line('l', 100, 30, 300, 30),
        startBinding: { elementId: 'a' },
        endBinding: { elementId: 'b' },
      },
    ]);
    click(310, 10);
    click(200, 30, { shiftKey: true });
    drag([200, 30], [200, 130], { altKey: true });
    const l = el('l') as ShapeElement;
    expect(l.endBinding).toEqual({ elementId: 'b' });
    expect(l.startBinding).toBeUndefined();
    editor.undo();
    expect((el('l') as ShapeElement).startBinding).toEqual({ elementId: 'a' });
  });

  test('a locked block can be selected but not moved or resized', () => {
    const { editor, click, drag, el, frame, overlay } = mount([
      { ...rect('a', 0, 0), locked: true },
    ]);
    click(10, 10);
    expect(editor.getSelection()).toEqual(['a']);
    drag([10, 10], [80, 80]);
    expect(el('a')).toMatchObject({ x: 0, y: 0 });
    frame();
    expect(overlay().find('data-handle')).toHaveLength(0);
    expect(editor.undo()).toBe(false);
    editor.unlockElements();
    drag([10, 10], [80, 80], { altKey: true });
    expect(el('a')).toMatchObject({ x: 70, y: 70 });
  });

  test('a block dropped on a sheet moves into it', () => {
    const page = {
      id: 'sh',
      name: 'Page',
      x: 400,
      y: 0,
      width: 300,
      height: 300,
      paper: { color: '#fff', template: 'blank' as const, spacing: 24, lineColor: '#eee' },
      order: 0,
    };
    const { editor, drag, el } = mount([rect('a', 0, 0, 40, 40)], { sheets: [page] });
    drag([20, 20], [470, 70], { altKey: true });
    expect(el('a')).toMatchObject({ parentId: 'sh', x: 50, y: 50 });
    editor.undo();
    expect(el('a')).toMatchObject({ parentId: null, x: 0, y: 0 });
  });
});

describe('keys', () => {
  test('arrows nudge by 1 px, Shift by 10; a held key is one undo step', () => {
    const { editor, click, key, el } = mount([rect('a', 0, 0)]);
    click(10, 10);
    key('ArrowRight');
    key('ArrowDown', { shiftKey: true });
    expect(el('a')).toMatchObject({ x: 1, y: 10 });
    key('ArrowLeft', { shiftKey: true });
    key('ArrowLeft', { shiftKey: true, repeat: true });
    expect(el('a')).toMatchObject({ x: -19, y: 10 });
    editor.undo();
    expect(el('a')).toMatchObject({ x: 1, y: 10 });
    editor.undo();
    expect(el('a')).toMatchObject({ x: 1, y: 0 });
  });

  test('Delete and Backspace delete the selection and its lines, but not locked blocks', () => {
    const { editor, click, key } = mount([
      rect('a', 0, 0),
      { ...rect('locked', 300, 0), locked: true },
      { ...line('l', 100, 30, 300, 30), startBinding: { elementId: 'a' } },
    ]);
    click(10, 10);
    click(310, 10, { shiftKey: true });
    expect(key('Delete').defaultPrevented).toBe(true);
    expect(editor.getDocument().elements.map((e) => e.id)).toEqual(['locked']);
    expect(editor.getSelection()).toEqual(['locked']);
    editor.undo();
    expect(editor.getDocument().elements).toHaveLength(3);
    click(10, 10);
    key('Backspace');
    expect(editor.getDocument().elements.map((e) => e.id)).toEqual(['locked']);
  });

  test('Ctrl/Cmd + D duplicates and selects the copies; Ctrl/Cmd + Z and Shift + Z', () => {
    const { editor, click, key, el } = mount([rect('a', 0, 0)]);
    click(10, 10);
    key('d', { metaKey: true });
    const [copy] = editor.getSelection();
    expect(copy).toBeDefined();
    expect(el(copy as string)).toMatchObject({ x: 16, y: 16 });
    key('z', { ctrlKey: true });
    expect(editor.getDocument().elements).toHaveLength(1);
    key('Z', { ctrlKey: true, shiftKey: true });
    expect(editor.getDocument().elements).toHaveLength(2);
  });

  test('Esc clears the selection; keys do nothing while typing in a text field', () => {
    const { editor, click, key, el } = mount([rect('a', 0, 0)]);
    click(10, 10);
    const input = { tagName: 'INPUT', isContentEditable: false };
    key('Delete', {}, input);
    key('ArrowRight', {}, input);
    key('z', { ctrlKey: true }, input);
    expect(el('a')).toMatchObject({ x: 0, y: 0 });
    key('Escape');
    expect(editor.getSelection()).toEqual([]);
  });
});

describe('editor API', () => {
  test('commands default to the selection and are undo steps with origin api', () => {
    const { editor, el } = mount([rect('a', 0, 0), rect('b', 200, 0)]);
    const origins: string[] = [];
    editor.on('change', ({ origin }) => origins.push(origin));
    editor.setSelection(['a']);
    expect(editor.moveElements(5, 5)).toBe(true);
    expect(el('a')).toMatchObject({ x: 5, y: 5 });
    expect(editor.lockElements(['b'])).toBe(true);
    expect(editor.moveElements(5, 5, ['b'])).toBe(false);
    const copies = editor.duplicateElements(['a', 'b']);
    expect(copies).toHaveLength(2);
    expect(editor.getSelection()).toEqual(copies);
    // The locked copy stays; the unlocked one goes.
    expect(editor.deleteElements()).toEqual([copies[0]]);
    vi.advanceTimersByTime(1000);
    expect(origins).toEqual(['api']);
  });
});
