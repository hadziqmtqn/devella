// Drawing rectangles, ellipses and diamonds and typing their labels through the editor, with
// pointer, key and textarea events as the browser sends them.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createEditor,
  DEFAULT_SHAPE,
  type Document,
  type Element,
  INK,
  type ShapeElement,
} from '../src';
import { type FakeElement, fakeContainer } from './fake-dom';
import { style } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function docWith(elements: Element[], sheets: Document['sheets'] = []): Document {
  return {
    schemaVersion: 2,
    id: 'doc_shapes',
    title: 'Shapes',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets,
    elements,
    assets: {},
  };
}

const box = (extra: Partial<ShapeElement> = {}): ShapeElement => ({
  id: 'box',
  type: 'shape',
  shape: 'ellipse',
  parentId: null,
  x: 100,
  y: 100,
  rotation: 0,
  z: 0,
  locked: false,
  width: 200,
  height: 100,
  stroke: '#3b7fc4',
  fill: '#dcecfb',
  strokeStyle: 'hand',
  wobble: 1,
  seed: 5,
  ...extra,
});

// An editor whose canvas sits at the page's top-left corner, so screen = world at zoom 1.
function mount(initial: Element[] = [], sheets: Document['sheets'] = []) {
  const { container, root } = fakeContainer();
  const editor = createEditor(container, { document: docWith(initial, sheets) });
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
  const added = () => elements().at(-1) as ShapeElement;
  return { editor, pointer, click, doubleClick, drag, key, area, type, areaKey, elements, added };
}

describe('the shape tools', () => {
  test.each([
    ['r', 'rect'],
    ['o', 'ellipse'],
    ['d', 'diamond'],
  ])(
    '%s picks the %s tool; a drag draws one, selected, and the select tool comes back',
    (k, kind) => {
      const { editor, key, drag, added } = mount();
      const tools: string[] = [];
      editor.on('toolchange', ({ tool }) => tools.push(tool));
      key(k);
      expect(editor.getTool()).toBe(kind);
      drag([300, 200], [140, 260]);
      const el = added();
      expect(el).toMatchObject({
        type: 'shape',
        shape: kind,
        parentId: null,
        x: 140,
        y: 200,
        width: 160,
        height: 60,
        stroke: DEFAULT_SHAPE.stroke,
        fill: DEFAULT_SHAPE.fill,
        fillStyle: 'solid',
        strokeStyle: 'hand',
        wobble: 1,
      });
      expect(el.label).toBeUndefined();
      expect(Number.isInteger(el.seed)).toBe(true);
      // Rectangles get round edges; the others have none.
      expect(el.edges).toBe(kind === 'rect' ? 'round' : undefined);
      expect(editor.getSelection()).toEqual([el.id]);
      expect(tools).toEqual([kind, 'select']);
    },
  );

  test('Shift keeps the shape square or round', () => {
    const { editor, drag, added } = mount();
    editor.setTool('ellipse');
    drag([300, 300], [200, 360], { shiftKey: true });
    expect(added()).toMatchObject({ x: 200, y: 300, width: 100, height: 100 });
  });

  test('a new shape has no fill: an outline only (#144)', () => {
    const { editor, drag, added } = mount();
    expect(editor.getToolOptions('rect').fill).toBeNull();
    for (const kind of ['rect', 'ellipse', 'diamond'] as const) {
      editor.setTool(kind);
      drag([100, 100], [220, 180]);
      expect(added()).toMatchObject({ shape: kind, fill: null });
    }
  });

  test('a click makes a shape of the default size, centred on the click', () => {
    const { editor, click, added } = mount();
    editor.setTool('diamond');
    click(400, 300);
    expect(added()).toMatchObject({ shape: 'diamond', x: 320, y: 240, width: 160, height: 120 });
  });

  test('drawing a shape is one undo step, and a cancelled drag takes it back', () => {
    const { editor, drag, pointer, elements } = mount();
    editor.setTool('rect');
    drag([100, 100], [200, 200]);
    expect(elements()).toHaveLength(1);
    editor.undo();
    expect(elements()).toHaveLength(0);
    editor.setTool('rect');
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 180, 160);
    expect(elements()).toHaveLength(1);
    // What Esc and a lost pointer both do to the gesture.
    pointer('pointercancel', 180, 160);
    expect(elements()).toHaveLength(0);
    expect(editor.undo()).toBe(false);
  });

  test('a shape drawn on a sheet belongs to it, in its coordinates', () => {
    const sheet = {
      id: 'sh',
      name: 'Page 1',
      x: 50,
      y: 40,
      width: 500,
      height: 400,
      paper: { color: '#fffdf9', template: 'blank' as const, spacing: 32, lineColor: '#ddd' },
      order: 0,
    };
    const { editor, drag, added } = mount([], [sheet]);
    editor.setTool('rect');
    drag([100, 100], [200, 160]);
    expect(added()).toMatchObject({ parentId: 'sh', x: 50, y: 60, width: 100, height: 60 });
  });

  test('tool options set what new shapes look like; bad values are ignored', () => {
    const { editor, drag, added } = mount();
    editor.setTool('rect', {
      stroke: '#e5484d',
      fill: null,
      fillStyle: 'dots',
      edges: 'sharp',
      strokeStyle: 'neat',
      strokeDash: 'dashed',
      wobble: 'lots' as never,
    });
    drag([100, 100], [200, 200]);
    expect(added()).toMatchObject({
      stroke: '#e5484d',
      fill: null,
      fillStyle: 'dots',
      edges: 'sharp',
      strokeStyle: 'neat',
      strokeDash: 'dashed',
      wobble: 1,
    });
    // Kept for the next shape, of any kind.
    editor.setTool('ellipse');
    drag([300, 100], [400, 200]);
    expect(added()).toMatchObject({ shape: 'ellipse', fillStyle: 'dots', strokeDash: 'dashed' });
  });

  test('a press on the empty corner of an ellipse selects nothing', () => {
    const { editor, click } = mount([box()]);
    click(110, 108);
    expect(editor.getSelection()).toEqual([]);
    click(200, 150);
    expect(editor.getSelection()).toEqual(['box']);
  });
});

describe('labels', () => {
  test('double-click types a label inside the shape; Esc ends it; one undo takes it back', () => {
    const { editor, doubleClick, area, type, areaKey, added } = mount([box()]);
    doubleClick(200, 150);
    expect(area()?.hidden).toBe(false);
    // Nothing is stored until something is typed.
    expect(added().label).toBeUndefined();
    type('Hello');
    expect(added().label).toEqual({
      text: 'Hello',
      verticalAlign: 'middle',
      style: { ...DEFAULT_SHAPE.label, color: '#3b7fc4' },
    });
    type('Hello there');
    areaKey('Escape');
    expect(area()?.hidden).toBe(true);
    expect(added().label?.text).toBe('Hello there');
    expect(editor.getSelection()).toEqual(['box']);
    editor.undo();
    expect(added().label).toBeUndefined();
  });

  test('Enter on a selected shape types into its label', () => {
    const { editor, key, area, type, added } = mount([box()]);
    editor.setSelection(['box']);
    key('Enter');
    expect(area()?.hidden).toBe(false);
    type('Typed');
    expect(added().label?.text).toBe('Typed');
  });

  test('the textarea sits in the label area, centred, in the label ink', () => {
    const { editor, area, type } = mount([box({ fill: '#1d1b2a' })]);
    editor.editText('box');
    type('Hi');
    const s = (area() as FakeElement & { style: Record<string, string> }).style;
    // The ellipse's label area: 15% in from each side, the line in its middle.
    expect(s.left).toBe('130px');
    expect(s.width).toBe('140px');
    expect(s.textAlign).toBe('center');
    expect(s.whiteSpace).toBe('pre-wrap');
    expect(s.color).toBe('#3b7fc4');
  });

  test('automatic ink on a dark solid fill is light', () => {
    const { editor, area } = mount([box({ fill: '#1d1b2a', stroke: 'auto' })]);
    editor.editText('box');
    const s = (area() as FakeElement & { style: Record<string, string> }).style;
    expect(s.color).toBe(INK.light);
  });

  test('a label that no longer fits grows the shape', () => {
    const { editor, type, added } = mount([box({ shape: 'rect', width: 120, height: 50 })]);
    editor.editText('box');
    type('one two three four five six seven');
    expect(added().height).toBeGreaterThan(50);
    expect(added().y).toBe(100);
  });

  test('emptying a label removes it, in the same undo step', () => {
    const labelled = box({ label: { text: 'Old', verticalAlign: 'middle', style } });
    const { editor, type, areaKey, added } = mount([labelled]);
    editor.editText('box');
    type('');
    areaKey('Escape');
    expect(added().label).toBeUndefined();
    editor.undo();
    expect(added().label?.text).toBe('Old');
  });

  test('locked shapes and lines take no label', () => {
    const { editor } = mount([box({ locked: true })]);
    expect(editor.editText('box')).toBe(false);
  });
});

describe('updateShapes', () => {
  test('changes the selected shapes as one undo step, keeping the label', () => {
    const labelled = box({ label: { text: 'Keep', verticalAlign: 'middle', style } });
    const { editor, elements } = mount([labelled, box({ id: 'other', x: 400 })]);
    editor.setSelection(['box']);
    expect(editor.updateShapes({ shape: 'rect', fillStyle: 'hachure' })).toEqual(['box']);
    const [changed, other] = elements() as [ShapeElement, ShapeElement];
    expect(changed).toMatchObject({ shape: 'rect', fillStyle: 'hachure' });
    expect(changed.label?.text).toBe('Keep');
    expect(other.shape).toBe('ellipse');
    editor.undo();
    expect(elements()[0]).toEqual(labelled);
  });

  test('the style is kept for new shapes, the kind is not', () => {
    const { editor, drag, added } = mount([box()]);
    editor.updateShapes({ shape: 'diamond', fillStyle: 'cross' }, ['box']);
    editor.setTool('rect');
    drag([400, 100], [500, 200]);
    expect(added()).toMatchObject({ shape: 'rect', fillStyle: 'cross' });
  });
});
