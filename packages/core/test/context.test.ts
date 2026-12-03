// Asking for a context menu: the selection rules, what is under the pointer, long press on a
// touch screen, Shift + F10, and when the browser's own menu stays, with events as browsers send
// them.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { type ContextMenuEvent, createEditor, type Document, type Element } from '../src';
import { LONG_PRESS_MS, LongPress } from '../src/context/long-press';
import { CONTEXT_DEDUPE_MS } from '../src/context/requests';
import { keyboardTarget, targetAt } from '../src/context/target';
import { sheetOrigins } from '../src/pages';
import { SpatialIndex } from '../src/render/spatial';
import type { Frozen } from '../src/store';
import { type FakeElement, FakeEventTarget, fakeContainer } from './fake-dom';
import { rect, table } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function docWith(elements: Element[], extra: Partial<Document> = {}): Document {
  return {
    schemaVersion: 2,
    id: 'doc_context',
    title: 'Context',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
    ...extra,
  };
}

const page = {
  id: 'p1',
  name: 'Page 1',
  x: 1000,
  y: 0,
  width: 400,
  height: 500,
  paper: { color: '#fffdf9', template: 'blank' as const, spacing: 28, lineColor: '#d8d4ea' },
  order: 0,
};

const indexOf = (doc: Frozen<Document>) => {
  const index = new SpatialIndex();
  index.sync(doc.elements, sheetOrigins(doc));
  return index;
};

describe('targetAt', () => {
  const doc = docWith(
    [
      rect('a', 0, 0),
      { ...rect('g1', 200, 0), groupId: 'g' },
      { ...rect('g2', 400, 0), groupId: 'g' },
      table('t', 0, 200),
    ],
    { sheets: [page] },
  ) as Frozen<Document>;
  const index = indexOf(doc);

  test('a block that is not selected is selected with its group', () => {
    const found = targetAt(doc, index, { x: 250, y: 30 }, ['a']);
    expect(found.selection).toEqual(['g1', 'g2']);
    expect(found.target).toEqual({ kind: 'selection', ids: ['g1', 'g2'], element: 'g1' });
  });

  test('a block inside the selection keeps the selection', () => {
    const found = targetAt(doc, index, { x: 50, y: 30 }, ['g1', 'a']);
    expect(found.selection).toEqual(['g1', 'a']);
    expect(found.target).toMatchObject({ kind: 'selection', element: 'a' });
  });

  test('a table names the cell under the pointer', () => {
    const found = targetAt(doc, index, { x: 150, y: 250 }, []);
    expect(found.target).toMatchObject({ element: 't', cell: { row: 1, col: 1 } });
  });

  test('an empty spot on a page, or on the canvas, clears the selection', () => {
    expect(targetAt(doc, index, { x: 1100, y: 100 }, ['a'])).toEqual({
      target: { kind: 'page', sheet: 'p1' },
      selection: [],
    });
    expect(targetAt(doc, index, { x: 700, y: 700 }, ['a']).target).toEqual({ kind: 'canvas' });
  });
});

describe('keyboardTarget', () => {
  const doc = docWith([rect('a', 0, 0, 100, 60), table('t', 300, 0)], {
    sheets: [page],
  }) as Frozen<Document>;

  test('the selection, with the menu at its middle; a table at its first cell', () => {
    expect(keyboardTarget(doc, ['a'], { x: 0, y: 0 })).toEqual({
      target: { kind: 'selection', ids: ['a'], element: 'a' },
      at: { x: 50, y: 30 },
    });
    expect(keyboardTarget(doc, ['t'], { x: 0, y: 0 }).target).toMatchObject({
      cell: { row: 0, col: 0 },
    });
  });

  test('without a selection: the page or canvas in the middle of the screen', () => {
    expect(keyboardTarget(doc, [], { x: 1200, y: 200 }).target).toEqual({
      kind: 'page',
      sheet: 'p1',
    });
    expect(keyboardTarget(doc, ['gone'], { x: 600, y: 900 })).toEqual({
      target: { kind: 'canvas' },
      at: { x: 600, y: 900 },
    });
  });
});

describe('LongPress', () => {
  const touch = (type: string, x: number, y: number, extra: Record<string, unknown> = {}) => ({
    type,
    pointerType: 'touch',
    pointerId: 1,
    isPrimary: true,
    clientX: x,
    clientY: y,
    ...extra,
  });
  const setup = () => {
    const target = new FakeEventTarget();
    const fire = vi.fn();
    const press = new LongPress(target as unknown as EventTarget, globalThis, fire);
    return { target, fire, press };
  };

  test('fires when a finger stays down, still, long enough', () => {
    const { target, fire } = setup();
    target.dispatch(touch('pointerdown', 10, 10));
    target.dispatch(touch('pointermove', 15, 14));
    vi.advanceTimersByTime(LONG_PRESS_MS - 1);
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fire).toHaveBeenCalledWith(expect.objectContaining({ clientX: 10, clientY: 10 }));
  });

  test('moving, lifting, a second finger or a mouse do not fire', () => {
    const { target, fire } = setup();
    target.dispatch(touch('pointerdown', 10, 10));
    target.dispatch(touch('pointermove', 30, 10));
    target.dispatch(touch('pointerdown', 10, 10));
    target.dispatch(touch('pointerup', 10, 10));
    target.dispatch(touch('pointerdown', 10, 10));
    target.dispatch(touch('pointerdown', 50, 50, { pointerId: 2, isPrimary: false }));
    target.dispatch(touch('pointerdown', 10, 10, { pointerType: 'mouse' }));
    vi.advanceTimersByTime(LONG_PRESS_MS * 2);
    expect(fire).not.toHaveBeenCalled();
  });

  test('fireNow fires a pending press at once, and only once', () => {
    const { target, fire, press } = setup();
    expect(press.fireNow()).toBe(false);
    target.dispatch(touch('pointerdown', 10, 10));
    expect(press.pending).toBe(true);
    expect(press.fireNow()).toBe(true);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fire).toHaveBeenCalledTimes(1);
  });
});

// The editor, with its canvas at the page's top-left corner (screen = world at zoom 1).
function mount(elements: Element[] = [], extra: Partial<Document> = {}) {
  const { container, root } = fakeContainer();
  const editor = createEditor(container, { document: docWith(elements, extra), toolbar: false });
  const svg = root.children[0] as FakeElement & Record<string, unknown>;
  Object.assign(svg, {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    setPointerCapture() {},
    releasePointerCapture() {},
    hasPointerCapture: () => false,
  });
  const events: ContextMenuEvent[] = [];
  const menu = (x: number, y: number, extra: Record<string, unknown> = {}) => {
    const event = {
      type: 'contextmenu',
      clientX: x,
      clientY: y,
      defaultPrevented: false,
      composedPath: () => [svg],
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...extra,
    };
    svg.dispatch(event);
    return event;
  };
  const key = (k: string, extra: Record<string, unknown> = {}) => {
    const event = {
      type: 'keydown',
      key: k,
      shiftKey: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      repeat: false,
      isComposing: false,
      defaultPrevented: false,
      composedPath: () => [svg],
      stopPropagation() {},
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...extra,
    };
    root.dispatch(event);
    return event;
  };
  const listen = () => editor.on('contextmenu', (event) => events.push(event));
  return { editor, root, svg, events, menu, key, listen };
}

describe('the contextmenu event', () => {
  test('without listeners the browser keeps its menu', () => {
    const { menu } = mount([rect('a', 0, 0)]);
    expect(menu(10, 10).defaultPrevented).toBe(false);
  });

  test('a right click selects what is under it and asks for a menu there', () => {
    const { editor, menu, events, listen } = mount([rect('a', 100, 100), rect('b', 300, 100)]);
    listen();
    editor.setSelection(['b']);
    const event = menu(150, 120);
    expect(event.defaultPrevented).toBe(true);
    expect(editor.getSelection()).toEqual(['a']);
    expect(events).toEqual([
      {
        screen: { x: 150, y: 120 },
        world: { x: 150, y: 120 },
        target: { kind: 'selection', ids: ['a'], element: 'a' },
        source: 'pointer',
      },
    ]);
  });

  test('works in world units when the canvas is panned and zoomed', () => {
    const { menu, events, listen } = mount([rect('a', 100, 100)], {
      viewport: { x: 50, y: 20, zoom: 2 },
    });
    listen();
    menu(50 + 120 * 2, 20 + 110 * 2);
    expect(events[0]?.world).toEqual({ x: 120, y: 110 });
    expect(events[0]?.target).toMatchObject({ element: 'a' });
  });

  test('a text field keeps the browser menu', () => {
    const { menu, events, listen } = mount();
    listen();
    const field = { tagName: 'TEXTAREA', isContentEditable: false };
    const event = menu(10, 10, { composedPath: () => [field] });
    expect(event.defaultPrevented).toBe(false);
    expect(events).toHaveLength(0);
  });

  test('ends typing first, keeping the text', () => {
    const { editor, root, menu, events, listen } = mount();
    listen();
    const id = editor.addBlock('text', { x: 100, y: 300 }) as string;
    const area = root.children.find((el) => el.tagName === 'textarea') as FakeElement & {
      value: string;
      hidden: boolean;
    };
    area.value = 'Kept';
    area.dispatch({ type: 'input' });
    menu(600, 500);
    expect(area.hidden).toBe(true);
    expect(editor.getDocument().elements.find((el) => el.id === id)).toMatchObject({
      text: 'Kept',
    });
    expect(events[0]?.target).toEqual({ kind: 'canvas' });
    expect(editor.getSelection()).toEqual([]);
  });

  test('Shift + F10 and the menu key ask for a menu for the selection', () => {
    const { editor, key, events, listen } = mount([rect('a', 100, 100, 100, 60)]);
    // Nothing listens: the key does nothing and is not taken.
    expect(key('F10', { shiftKey: true }).defaultPrevented).toBe(false);
    listen();
    editor.setSelection(['a']);
    expect(key('F10', { shiftKey: true }).defaultPrevented).toBe(true);
    expect(events[0]).toEqual({
      screen: { x: 150, y: 130 },
      world: { x: 150, y: 130 },
      target: { kind: 'selection', ids: ['a'], element: 'a' },
      source: 'keyboard',
    });
    expect(editor.getSelection()).toEqual(['a']);
    vi.advanceTimersByTime(CONTEXT_DEDUPE_MS);
    key('ContextMenu');
    expect(events).toHaveLength(2);
    // F10 alone is not it.
    key('F10');
    expect(events).toHaveLength(2);
  });

  test('the browser menu event right after a key or long press is not a second request', () => {
    const { key, menu, events, listen } = mount();
    listen();
    key('ContextMenu');
    expect(menu(10, 10).defaultPrevented).toBe(true);
    expect(events).toHaveLength(1);
    vi.advanceTimersByTime(CONTEXT_DEDUPE_MS);
    menu(10, 10);
    expect(events).toHaveLength(2);
  });

  test('a long press asks for a menu, and the browser long-press menu does not ask again', () => {
    const { editor, svg, menu, events, listen } = mount([rect('a', 100, 100)]);
    listen();
    const touch = (type: string, x: number, y: number) =>
      svg.dispatch({
        type,
        pointerType: 'touch',
        pointerId: 7,
        isPrimary: true,
        button: 0,
        clientX: x,
        clientY: y,
        shiftKey: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        preventDefault() {},
      });
    touch('pointerdown', 120, 120);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ source: 'touch', target: { element: 'a' } });
    expect(editor.getSelection()).toEqual(['a']);
    menu(120, 120, { pointerType: 'touch' });
    touch('pointerup', 120, 120);
    expect(events).toHaveLength(1);
    // The press was not also a drag: nothing moved.
    expect(editor.getDocument().elements[0]?.x).toBe(100);
  });

  test('the browser long-press menu before our timer opens ours at once', () => {
    const { svg, menu, events, listen } = mount();
    listen();
    svg.dispatch({
      type: 'pointerdown',
      pointerType: 'touch',
      pointerId: 3,
      isPrimary: true,
      button: 0,
      clientX: 40,
      clientY: 40,
      preventDefault() {},
    });
    menu(40, 40);
    expect(events).toEqual([expect.objectContaining({ source: 'touch' })]);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(events).toHaveLength(1);
  });

  test('stops after destroy', () => {
    const { editor, menu, events, listen } = mount();
    listen();
    editor.destroy();
    expect(menu(10, 10).defaultPrevented).toBe(false);
    expect(events).toHaveLength(0);
  });
});
