// The line and arrow tools, line handles and line labels through the editor, with pointer, key
// and textarea events as the browser sends them.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEditor, type Document, type Element, type ShapeElement } from '../src';
import { rowBox } from '../src/table/layout';
import { type FakeElement, fakeContainer } from './fake-dom';
import { line, rect, table } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function docWith(elements: Element[]): Document {
  return {
    schemaVersion: 2,
    id: 'doc_lines',
    title: 'Lines',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
  };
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
  const click = (x: number, y: number, extra: Partial<typeof mods> = {}) => {
    pointer('pointerdown', x, y, extra);
    pointer('pointerup', x, y, extra);
  };
  const doubleClick = (x: number, y: number) => {
    click(x, y);
    click(x, y);
    pointer('dblclick', x, y);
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
  const type = (value: string) => {
    const a = area() as FakeElement & { value: string };
    a.value = value;
    a.dispatch({ type: 'input' });
  };
  const areaKey = (k: string) => (area() as FakeElement).dispatch(keyEvent(k));
  const elements = () => editor.getDocument().elements;
  const el = (id: string) => elements().find((e) => e.id === id) as ShapeElement;
  const added = () => elements().at(-1) as ShapeElement;
  // The editor draws on a timer when there is no window.
  const frame = () => vi.advanceTimersByTime(20);
  const overlay = () => svg.find('data-layer', 'overlay')[0] as FakeElement;
  return {
    editor,
    svg,
    pointer,
    click,
    doubleClick,
    drag,
    key,
    area,
    type,
    areaKey,
    elements,
    el,
    added,
    frame,
    overlay,
  };
}

const startOf = (l: ShapeElement) => ({ x: l.x, y: l.y });
const endOf = (l: ShapeElement) => ({ x: l.x + l.width, y: l.y + l.height });

// The world centre of a table's row.
function rowCentre(t: ReturnType<typeof table>, row: number) {
  const b = rowBox(t, row);
  if (!b) throw new Error(`no row ${row}`);
  return [b.x + b.width / 2, b.y + b.height / 2] as [number, number];
}

describe('the line and arrow tools', () => {
  test.each([
    ['l', 'line'],
    ['a', 'arrow'],
  ])('%s draws a %s that attaches to the blocks it starts and ends on', (k, kind) => {
    const { editor, key, drag, added } = mount([rect('a', 0, 0), rect('b', 300, 0)]);
    key(k);
    expect(editor.getTool()).toBe(kind);
    drag([50, 30], [350, 30]);
    const l = added();
    expect(l).toMatchObject({
      shape: kind,
      startBinding: { elementId: 'a' },
      endBinding: { elementId: 'b' },
    });
    // On each block's edge, a few px out, facing the other.
    expect(startOf(l)).toEqual({ x: 106, y: 30 });
    expect(endOf(l)).toEqual({ x: 294, y: 30 });
    // Selected, back to the select tool; one undo step.
    expect(editor.getSelection()).toEqual([l.id]);
    expect(editor.getTool()).toBe('select');
    editor.undo();
    expect(editor.getDocument().elements).toHaveLength(2);
    expect(editor.undo()).toBe(false);
  });

  test('Alt draws without attaching', () => {
    const { editor, drag, added } = mount([rect('a', 0, 0), rect('b', 300, 0)]);
    editor.setTool('line');
    drag([50, 30], [350, 30], { altKey: true });
    const l = added();
    expect(l.startBinding).toBeUndefined();
    expect(l.endBinding).toBeUndefined();
    expect(startOf(l)).toEqual({ x: 50, y: 30 });
    expect(endOf(l)).toEqual({ x: 350, y: 30 });
  });

  test('a click makes a 160 px line running right', () => {
    const { editor, click, added } = mount();
    editor.setTool('arrow');
    click(500, 300);
    expect(added()).toMatchObject({ shape: 'arrow', x: 500, y: 300, width: 160, height: 0 });
    expect(editor.getTool()).toBe('select');
  });

  test('Shift turns the line in 45° steps', () => {
    const { editor, drag, added } = mount();
    editor.setTool('line');
    drag([500, 300], [600, 390], { shiftKey: true });
    const l = added();
    expect(l.width).toBeCloseTo(l.height, 1);
    expect(Math.hypot(l.width, l.height)).toBeCloseTo(Math.hypot(100, 90), 1);
  });

  test('a cancelled drag leaves nothing behind', () => {
    const { editor, pointer, elements } = mount();
    editor.setTool('line');
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 200, 150);
    expect(elements()).toHaveLength(1);
    pointer('pointercancel', 200, 150);
    expect(elements()).toHaveLength(0);
    expect(editor.undo()).toBe(false);
  });

  test('the block an end will attach to is outlined, unless Alt is held', () => {
    const { editor, pointer, frame, overlay } = mount([rect('a', 0, 0)]);
    editor.setTool('line');
    pointer('pointermove', 50, 30);
    frame();
    expect(overlay().find('data-bind-hint', 'a')).toHaveLength(1);
    pointer('pointermove', 50, 30, { altKey: true });
    frame();
    expect(overlay().find('data-bind-hint')).toHaveLength(0);
    pointer('pointermove', 50, 200);
    frame();
    expect(overlay().find('data-bind-hint')).toHaveLength(0);
  });

  test('an end on a table body row attaches to the row; row to row is an S-curve', () => {
    const left = table('t1', 0, 0, 3);
    const right = table('t2', 500, 0, 3);
    const { editor, drag, added, frame, overlay, pointer } = mount([left, right]);
    editor.setTool('arrow');
    pointer('pointermove', ...rowCentre(left, 2));
    frame();
    expect(overlay().find('data-bind-row', '2')).toHaveLength(1);
    drag(rowCentre(left, 2), rowCentre(right, 1));
    const l = added();
    expect(l.startBinding).toEqual({ elementId: 't1', row: 2 });
    expect(l.endBinding).toEqual({ elementId: 't2', row: 1 });
    expect(l.route).toBe('smooth');
    // From the row's side that faces the other end, at the row's middle.
    const [, y2] = rowCentre(left, 2);
    const [, y1] = rowCentre(right, 1);
    expect(startOf(l)).toEqual({ x: 206, y: y2 });
    expect(endOf(l)).toEqual({ x: 494, y: y1 });
    editor.undo();
    expect(editor.getDocument().elements).toHaveLength(2);
  });

  test('the header row is not a row tie: the end attaches to the table', () => {
    const t = table('t', 0, 0, 2);
    const { editor, drag, added } = mount([t]);
    editor.setTool('line');
    drag(rowCentre(t, 0), [500, 300]);
    expect(added().startBinding).toEqual({ elementId: 't' });
  });

  test('setTool options style the next lines', () => {
    const { editor, drag, added } = mount();
    editor.setTool('arrow', { route: 'elbow', stroke: '#c0392b', strokeDash: 'dashed' });
    drag([100, 100], [300, 250]);
    expect(added()).toMatchObject({ route: 'elbow', stroke: '#c0392b', strokeDash: 'dashed' });
  });
});

describe('line handles', () => {
  const tied = (): Element[] => [
    rect('a', 0, 0),
    rect('b', 300, 0),
    { ...line('l', 106, 30, 220, 30), startBinding: { elementId: 'a' } },
  ];

  test('dropping an end on a block attaches it; Alt drops it free', () => {
    const { editor, click, drag, el } = mount(tied());
    click(160, 30);
    expect(editor.getSelection()).toEqual(['l']);
    drag([220, 30], [350, 30]);
    expect(el('l').endBinding).toEqual({ elementId: 'b' });
    expect(endOf(el('l'))).toEqual({ x: 294, y: 30 });
    editor.undo();
    expect(el('l').endBinding).toBeUndefined();
    expect(endOf(el('l'))).toEqual({ x: 220, y: 30 });
    drag([220, 30], [350, 30], { altKey: true });
    expect(el('l').endBinding).toBeUndefined();
    expect(endOf(el('l'))).toEqual({ x: 350, y: 30 });
  });

  test('pulling the bend handle curves a straight line, as one undo step', () => {
    const { editor, click, drag, el } = mount([line('l', 100, 200, 300, 200)]);
    click(150, 200);
    drag([200, 200], [200, 240]);
    expect(el('l').route).toBe('curve');
    expect(Math.abs(el('l').bend ?? 0)).toBeCloseTo(40);
    // The ends stay put.
    expect(startOf(el('l'))).toEqual({ x: 100, y: 200 });
    expect(endOf(el('l'))).toEqual({ x: 300, y: 200 });
    editor.undo();
    expect(el('l').route ?? 'straight').toBe('straight');
    expect(editor.undo()).toBe(false);
  });

  test('moving a line on its own lets go of its blocks', () => {
    const { click, drag, el } = mount(tied());
    click(130, 30);
    // Away from the bend handle at the middle; Alt turns snapping off.
    drag([130, 30], [130, 130], { altKey: true });
    expect(el('l').startBinding).toBeUndefined();
    expect(startOf(el('l'))).toEqual({ x: 106, y: 130 });
  });

  test('moving a block brings the ends attached to it along', () => {
    const { click, drag, el } = mount(tied());
    click(50, 30);
    drag([50, 30], [50, 230]);
    expect(el('a')).toMatchObject({ x: 0, y: 200 });
    const s = startOf(el('l'));
    // Still on a's outline (grown by the gap), facing the free end up and to the right.
    expect(Math.max(Math.abs(s.x - 50) / 56, Math.abs(s.y - 230) / 36)).toBeCloseTo(1);
    expect(s.x).toBeGreaterThan(50);
    expect(s.y).toBeLessThan(230);
  });
});

describe('line labels', () => {
  test('double-click types a label at the halfway point; one undo takes it back', () => {
    const { editor, doubleClick, area, type, areaKey, el } = mount([line('l', 100, 200, 300, 200)]);
    doubleClick(150, 200);
    expect(area()?.hidden).toBe(false);
    expect(el('l').label).toBeUndefined();
    type('owns');
    expect(el('l').label?.text).toBe('owns');
    areaKey('Escape');
    expect(area()?.hidden).toBe(true);
    expect(el('l').label?.text).toBe('owns');
    expect(editor.getSelection()).toEqual(['l']);
    editor.undo();
    expect(el('l').label).toBeUndefined();
  });

  test('Enter on a selected line types into its label; editText does the same', () => {
    const { editor, key, area, type, areaKey, el } = mount([line('l', 100, 200, 300, 200)]);
    editor.setSelection(['l']);
    key('Enter');
    expect(area()?.hidden).toBe(false);
    type('has');
    areaKey('Escape');
    expect(el('l').label?.text).toBe('has');
    expect(editor.editText('l')).toBe(true);
    type('has many');
    areaKey('Escape');
    expect(el('l').label?.text).toBe('has many');
  });

  test('a label left empty is not kept', () => {
    const { editor, area, areaKey, el } = mount([line('l', 100, 200, 300, 200)]);
    expect(editor.editText('l')).toBe(true);
    expect(area()?.hidden).toBe(false);
    areaKey('Escape');
    expect(el('l').label).toBeUndefined();
    expect(editor.undo()).toBe(false);
  });

  test('the label cuts the stroke and stays upright', () => {
    const { frame, svg } = mount([
      {
        ...line('l', 100, 300, 300, 100),
        label: {
          text: 'label',
          verticalAlign: 'middle',
          style: {
            font: 'Patrick Hand',
            fontSize: 18,
            color: 'auto',
            align: 'center',
            lineHeight: 1.3,
          },
        },
      },
    ]);
    frame();
    const shape = svg.find('data-shape', 'arrow')[0] as FakeElement;
    // The strokes sit under a mask with a hole where the label is.
    expect(shape.find('data-cut')).toHaveLength(1);
    const masked = shape.children.find((c) => c.getAttribute('mask'));
    expect(masked?.find('data-line').length).toBeGreaterThan(0);
    // The text is not turned with the line.
    const text = shape.children.find((c) => c.tagName === 'text' || c.find('data-text').length);
    expect(text?.getAttribute('transform') ?? '').not.toMatch(/rotate/);
  });
});

describe('updateLines', () => {
  test('changes the selected lines and keeps the style for the next ones', () => {
    const { editor, el, drag, added } = mount([line('l', 100, 200, 300, 200)]);
    editor.setSelection(['l']);
    editor.updateLines({ route: 'curve', strokeDash: 'dotted' });
    expect(el('l').route).toBe('curve');
    expect(el('l').bend).toBeCloseTo(40);
    expect(el('l').strokeDash).toBe('dotted');
    editor.updateLines({ shape: 'line' }, ['l']);
    expect(el('l').shape).toBe('line');
    editor.setTool('arrow');
    drag([100, 400], [300, 400]);
    expect(added()).toMatchObject({ shape: 'arrow', route: 'curve', strokeDash: 'dotted' });
  });
});
