// Connected blocks through the editor: Tab and Shift + Tab on a selected block and while typing its
// label, the + buttons (a click, a drag to a block or to empty canvas), the overlay they draw,
// deleting a connected block, undo, and `addConnected`, with pointer, key and textarea events as
// the browser sends them.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createEditor,
  type Document,
  type Element,
  type NoteElement,
  type ShapeElement,
} from '../src';
import { isLine } from '../src/model/geometry';
import { type FakeElement, fakeContainer, richSurface, typeRich } from './fake-dom';
import { rect, style, table } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function docWith(elements: Element[]): Document {
  return {
    schemaVersion: 2,
    id: 'doc_connect',
    title: 'Connect',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
  };
}

const labelled = (id: string, x: number, y: number, text: string): ShapeElement => ({
  ...rect(id, x, y, 100, 60),
  stroke: '#2f6fd6',
  label: { text, style, verticalAlign: 'middle' },
});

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
  const mods = { button: 0, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
  const pointer = (type: string, x: number, y: number, extra: Partial<typeof mods> = {}) =>
    svg.dispatch({
      type,
      clientX: x,
      clientY: y,
      pointerId: 1,
      ...mods,
      ...extra,
      preventDefault() {},
    });
  const click = (x: number, y: number) => {
    pointer('pointerdown', x, y);
    pointer('pointerup', x, y);
  };
  const drag = (from: [number, number], to: [number, number], extra: Partial<typeof mods> = {}) => {
    pointer('pointerdown', ...from, extra);
    pointer('pointermove', (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, extra);
    pointer('pointermove', ...to, extra);
    pointer('pointerup', ...to, extra);
  };
  const keyEvent = (k: string, extra: Record<string, unknown> = {}) => ({
    type: 'keydown',
    key: k,
    ...mods,
    repeat: false,
    isComposing: false,
    defaultPrevented: false,
    composedPath: () => [svg],
    stopPropagation() {},
    preventDefault() {
      this.defaultPrevented = true;
    },
    ...extra,
  });
  const key = (k: string, extra: Record<string, unknown> = {}) => root.dispatch(keyEvent(k, extra));
  const area = () =>
    root.children.find((el) => el.tagName === 'textarea') as
      | (FakeElement & { value: string; hidden: boolean })
      | undefined;
  const typing = () => area()?.hidden === false || richSurface(root)?.hidden === false;
  // Notes are typed as rich text; shape labels in the textarea.
  const type = (value: string) => {
    const rich = richSurface(root);
    if (rich && !rich.hidden) {
      typeRich(rich, value);
      return;
    }
    const a = area() as FakeElement & { value: string };
    a.value = value;
    a.dispatch({ type: 'input' });
  };
  const areaKey = (k: string, extra: Record<string, unknown> = {}) =>
    (area() as FakeElement).dispatch(keyEvent(k, extra));
  const elements = () => editor.getDocument().elements;
  const el = (id: string) => elements().find((e) => e.id === id) as ShapeElement;
  const selected = () => el(editor.getSelection()[0] as string);
  const lines = () => elements().filter(isLine);
  // `boolean`, not an inferred predicate: isLine is true for some shapes only, so its negation
  // must not narrow shapes away.
  const blocks = () => elements().filter((e): boolean => !isLine(e));
  const labels = () => blocks().map((e) => (e.type === 'shape' ? e.label?.text : undefined));
  // The editor draws on a timer when there is no window.
  const frame = () => vi.advanceTimersByTime(20);
  const overlay = () => svg.find('data-layer', 'overlay')[0] as FakeElement;
  return {
    editor,
    svg,
    pointer,
    click,
    drag,
    key,
    area,
    typing,
    type,
    areaKey,
    elements,
    el,
    selected,
    lines,
    labels,
    blocks,
    frame,
    overlay,
  };
}

describe('Tab and Shift + Tab', () => {
  test('Tab adds a connected block on the right, Shift + Tab on the left, typing in it', () => {
    const { editor, key, selected, lines, typing } = mount([labelled('a', 0, 0, 'Root')]);
    editor.setSelection(['a']);
    expect(key('Tab').defaultPrevented).toBe(true);
    const right = selected();
    expect(right).toMatchObject({ x: 210, y: 0, shape: 'rect', label: { text: '' } });
    expect(typing()).toBe(true);
    expect(lines()[0]).toMatchObject({
      route: 'smooth',
      stroke: '#2f6fd6',
      startBinding: { elementId: 'a' },
      endBinding: { elementId: right.id },
    });

    editor.setSelection(['a']);
    key('Tab', { shiftKey: true });
    expect(selected()).toMatchObject({ x: -210, y: 0 });
    expect(lines()).toHaveLength(2);
  });

  test('a mind map by typing: each Tab ends the label and goes on in a new block', () => {
    const { editor, key, type, areaKey, selected, blocks, lines, labels, el } = mount([
      labelled('a', 0, 0, ''),
    ]);
    editor.setSelection(['a']);
    key('Enter');
    type('Root');
    expect(areaKey('Tab').defaultPrevented).toBe(true);
    const b = selected().id;
    type('Branch');
    areaKey('Tab');
    const c = selected().id;
    type('Leaf');
    areaKey('Escape');

    expect(labels()).toEqual(['Root', 'Branch', 'Leaf']);
    expect([el(b).x, el(c).x]).toEqual([210, 420]);
    expect(lines().map((l) => [l.startBinding?.elementId, l.endBinding?.elementId])).toEqual([
      ['a', b],
      [b, c],
    ]);
    // A block, its connector and its words are one undo step.
    editor.undo();
    expect(blocks()).toHaveLength(2);
    expect(lines()).toHaveLength(1);
    expect(el(b).label?.text).toBe('Branch');
    editor.undo();
    expect(blocks()).toHaveLength(1);
    expect(lines()).toHaveLength(0);
    expect(el('a').label?.text).toBe('Root');
  });

  test('Shift + Tab while typing goes on to the left', () => {
    const { editor, areaKey, type, selected } = mount([labelled('a', 0, 0, 'Root')]);
    editor.editText('a');
    areaKey('Tab', { shiftKey: true });
    type('Left');
    expect(selected()).toMatchObject({ x: -210, label: { text: 'Left' } });
  });

  test('a sticky note branches into a sticky note', () => {
    const n: NoteElement = {
      id: 'n',
      type: 'note',
      parentId: null,
      x: 0,
      y: 0,
      rotation: 0,
      z: 0,
      locked: false,
      text: 'Idea',
      style,
      width: 160,
      minHeight: 120,
      color: '#ffe58f',
      padding: 14,
    };
    const { editor, key, type, selected, lines } = mount([n]);
    editor.setSelection(['n']);
    key('Tab');
    type('Next');
    expect(selected()).toMatchObject({ type: 'note', text: 'Next', color: '#ffe58f', x: 270 });
    expect(lines()[0]).toMatchObject({ stroke: 'auto' });
  });

  test('Tab leaves other blocks, table cells and focused buttons alone', () => {
    const { editor, key, areaKey, elements } = mount([
      { ...rect('locked', 0, 0), locked: true },
      { ...rect('turned', 0, 200), rotation: 30 },
      table('t', 400, 0),
    ]);
    editor.setSelection(['locked']);
    expect(key('Tab').defaultPrevented).toBe(false);
    editor.setSelection(['turned']);
    expect(key('Tab').defaultPrevented).toBe(false);
    // Two blocks selected: nothing to add to.
    editor.setSelection(['locked', 'turned']);
    expect(key('Tab').defaultPrevented).toBe(false);
    // Typing in a table cell, Tab still moves to the next cell.
    editor.editTableCell('t', 1, 0);
    expect(areaKey('Tab').defaultPrevented).toBe(true);
    expect(elements()).toHaveLength(3);
    areaKey('Escape');

    // A button inside the editor keeps Tab for moving the focus.
    const { editor: e2, key: k2, elements: els2 } = mount([rect('a', 0, 0)]);
    e2.setSelection(['a']);
    const button = { closest: (selector: string) => (selector.includes('button') ? {} : null) };
    expect(k2('Tab', { composedPath: () => [button] }).defaultPrevented).toBe(false);
    expect(els2()).toHaveLength(1);
  });
});

describe('+ buttons', () => {
  test('a selected shape shows four + buttons; none when locked, turned or moving', () => {
    const { editor, frame, overlay, pointer } = mount([
      rect('a', 0, 0),
      { ...rect('locked', 300, 0), locked: true },
      { ...rect('turned', 0, 300), rotation: 30 },
    ]);
    editor.setSelection(['a']);
    frame();
    expect(
      overlay()
        .find('data-connect')
        .map((n) => n.getAttribute('data-connect')),
    ).toEqual(['right', 'left', 'bottom', 'top']);
    editor.setSelection(['locked']);
    frame();
    expect(overlay().find('data-connect')).toHaveLength(0);
    editor.setSelection(['turned']);
    frame();
    expect(overlay().find('data-connect')).toHaveLength(0);
    // While the block is dragged, they hide.
    editor.setSelection(['a']);
    pointer('pointerdown', 50, 30);
    pointer('pointermove', 80, 40);
    frame();
    expect(overlay().find('data-connect')).toHaveLength(0);
    pointer('pointerup', 80, 40);
    frame();
    expect(overlay().find('data-connect')).toHaveLength(4);
  });

  test('a click on a + adds a block on that side and starts typing in it', () => {
    const { editor, click, selected, typing, type, lines } = mount([rect('a', 0, 0)]);
    editor.setSelection(['a']);
    // The + below the 100 × 60 block, 24 px under its edge.
    click(50, 84);
    expect(selected()).toMatchObject({ x: 0, y: 140 });
    expect(typing()).toBe(true);
    type('Below');
    expect(selected().label?.text).toBe('Below');
    expect(lines()).toHaveLength(1);
    editor.undo();
    expect(editor.getDocument().elements).toHaveLength(1);
  });

  test('dragging a + onto another block joins them, with a preview while dragging', () => {
    const { editor, pointer, frame, overlay, lines, blocks, typing } = mount([
      rect('a', 0, 0),
      rect('b', 400, 200),
    ]);
    editor.setSelection(['a']);
    pointer('pointerdown', 124, 30);
    pointer('pointermove', 300, 120);
    frame();
    const free = overlay().find('data-connect-preview');
    expect(free).toHaveLength(1);
    expect(free[0]?.getAttribute('data-connect-preview')).toBe('');
    expect(overlay().find('data-connect')).toHaveLength(0);
    pointer('pointermove', 450, 230);
    frame();
    expect(overlay().find('data-connect-preview', 'b')).toHaveLength(1);
    expect(overlay().find('data-bind-hint', 'b')).toHaveLength(1);
    pointer('pointerup', 450, 230);
    frame();
    expect(overlay().find('data-connect-preview')).toHaveLength(0);

    expect(blocks()).toHaveLength(2);
    expect(lines()[0]).toMatchObject({
      startBinding: { elementId: 'a' },
      endBinding: { elementId: 'b' },
      route: 'smooth',
    });
    expect(editor.getSelection()).toEqual(['b']);
    expect(typing()).toBe(false);
    editor.undo();
    expect(lines()).toHaveLength(0);
  });

  test('dragging a + to empty canvas drops a new block centred there', () => {
    const { editor, drag, selected, typing, lines } = mount([rect('a', 0, 0)]);
    editor.setSelection(['a']);
    drag([124, 30], [500, 300]);
    expect(selected()).toMatchObject({ x: 450, y: 270, width: 100, height: 60 });
    expect(typing()).toBe(true);
    expect(lines()[0]?.endBinding?.elementId).toBe(selected().id);
  });

  test('Alt drops the new block even over another block; Esc cancels the drag', () => {
    const { editor, drag, pointer, blocks, frame, overlay } = mount([
      rect('a', 0, 0),
      rect('b', 400, 200),
    ]);
    editor.setSelection(['a']);
    drag([124, 30], [450, 230], { altKey: true });
    expect(blocks()).toHaveLength(3);

    editor.setSelection(['a']);
    pointer('pointerdown', 124, 30);
    pointer('pointermove', 300, 300);
    pointer('pointercancel', 300, 300);
    frame();
    expect(overlay().find('data-connect-preview')).toHaveLength(0);
    expect(blocks()).toHaveLength(3);
  });
});

describe('deleting connected blocks', () => {
  test('deleting the middle block deletes both its connectors; one undo restores them', () => {
    const { editor, key, areaKey, type, blocks, lines, labels } = mount([labelled('a', 0, 0, 'A')]);
    editor.setSelection(['a']);
    key('Tab');
    type('B');
    areaKey('Tab');
    type('C');
    areaKey('Escape');
    const middle = blocks()[1] as Element;
    expect(lines()).toHaveLength(2);

    editor.setSelection([middle.id]);
    key('Delete');
    expect(labels()).toEqual(['A', 'C']);
    expect(lines()).toHaveLength(0);
    editor.undo();
    expect(blocks()).toHaveLength(3);
    expect(lines()).toHaveLength(2);
  });
});

describe('addConnected', () => {
  test('adds on a side, selects the block and starts typing; null for other blocks', () => {
    const { editor, el, typing } = mount([rect('a', 0, 0), { ...rect('l', 0, 200), locked: true }]);
    const id = editor.addConnected('a', 'top');
    expect(id).not.toBeNull();
    expect(el(id as string)).toMatchObject({ x: 0, y: -140 });
    expect(editor.getSelection()).toEqual([id]);
    expect(typing()).toBe(true);
    // Right by default; then stacked under the first one.
    const next = editor.addConnected('a') as string;
    expect(el(next)).toMatchObject({ x: 210, y: 0 });
    expect(el(editor.addConnected('a') as string)).toMatchObject({ x: 210, y: 88 });

    expect(editor.addConnected('l')).toBeNull();
    expect(editor.addConnected('missing')).toBeNull();
    expect(editor.addConnected('a', 'sideways' as never)).toBeNull();
  });
});
