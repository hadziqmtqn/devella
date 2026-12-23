// Making and typing into text boxes and sticky notes through the editor, with pointer, key and
// textarea events as the browser sends them.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createEditor,
  type Document,
  type Element,
  NOTE_COLORS,
  type NoteElement,
  type TextElement,
  textLayoutGeneration,
} from '../src';
import {
  type FakeElement,
  FakeEventTarget,
  fakeContainer,
  richSurface,
  richWords,
  typeRich,
} from './fake-dom';
import { line, rect, style, table, todo } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function docWith(elements: Element[]): Document {
  return {
    schemaVersion: 2,
    id: 'doc_text',
    title: 'Text',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
  };
}

const hello = (extra: Partial<TextElement> = {}): TextElement => ({
  id: 'hello',
  type: 'text',
  parentId: null,
  x: 300,
  y: 300,
  rotation: 0,
  z: 0,
  locked: false,
  text: '**Hello**',
  style,
  width: 100,
  autoWidth: false,
  ...extra,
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
  const mouse = { button: 0, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
  const pointer = (type: string, x: number, y: number) =>
    svg.dispatch({ type, clientX: x, clientY: y, pointerId: 1, ...mouse, preventDefault() {} });
  const click = (x: number, y: number) => {
    pointer('pointerdown', x, y);
    pointer('pointerup', x, y);
  };
  const doubleClick = (x: number, y: number) => {
    click(x, y);
    click(x, y);
    pointer('dblclick', x, y);
  };
  const drag = (from: [number, number], to: [number, number]) => {
    pointer('pointerdown', ...from);
    pointer('pointermove', ...to);
    pointer('pointerup', ...to);
  };
  const key = (k: string, extra: Record<string, unknown> = {}) =>
    root.dispatch({
      type: 'keydown',
      key: k,
      ...mouse,
      repeat: false,
      defaultPrevented: false,
      composedPath: () => [svg],
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...extra,
    });
  // Text boxes and notes are typed in the rich text surface.
  const area = () => richSurface(root);
  const type = (value: string) => typeRich(area() as FakeElement, value);
  const words = () => richWords(area() as FakeElement);
  const areaKey = (k: string, extra: Record<string, unknown> = {}) => {
    const event = {
      type: 'keydown',
      key: k,
      ...mouse,
      isComposing: false,
      stopped: false,
      defaultPrevented: false,
      stopPropagation() {
        this.stopped = true;
      },
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...extra,
    };
    return (area() as FakeElement).dispatch(event);
  };
  const elements = () => editor.getDocument().elements;
  const added = () => elements().at(-1) as Element;
  return {
    editor,
    root,
    svg,
    click,
    doubleClick,
    drag,
    key,
    area,
    type,
    words,
    areaKey,
    elements,
    added,
  };
}

describe('the text tool', () => {
  test('T picks it; a click makes a text box there and starts typing', () => {
    const { editor, key, click, area, added } = mount();
    const tools: string[] = [];
    editor.on('toolchange', ({ tool }) => tools.push(tool));
    key('t');
    expect(editor.getTool()).toBe('text');
    click(100, 200);
    const el = added() as TextElement;
    expect(el).toMatchObject({ type: 'text', text: '', autoWidth: true, parentId: null, x: 100 });
    // Centred on the click's line.
    expect(el.y).toBeCloseTo(200 - (24 * 1.3) / 2);
    expect(el.style).toMatchObject({ font: 'Patrick Hand', fontSize: 24, color: 'auto' });
    // Back to select, typing in the new block, which is selected.
    expect(tools).toEqual(['text', 'select']);
    expect(area()?.hidden).toBe(false);
    expect(area()?.getAttribute('aria-label')).toBe('Text content');
    expect(editor.getSelection()).toEqual([el.id]);
  });

  test('making a block and typing into it is one undo step', () => {
    const { editor, key, click, type, areaKey, area, elements } = mount();
    key('t');
    click(100, 200);
    type('H');
    type('Hi');
    type('Hi there');
    const event = areaKey('Escape');
    expect(event.stopped).toBe(true);
    expect(area()?.hidden).toBe(true);
    expect(elements()).toHaveLength(1);
    expect(elements()[0]).toMatchObject({ text: 'Hi there' });
    expect(editor.undo()).toBe(true);
    expect(elements()).toHaveLength(0);
    expect(editor.undo()).toBe(false);
    expect(editor.redo()).toBe(true);
    expect(elements()[0]).toMatchObject({ text: 'Hi there' });
  });

  test('a text box left empty is removed, without an undo step', () => {
    const { editor, key, click, areaKey, elements } = mount();
    key('t');
    click(100, 200);
    areaKey('Escape');
    expect(elements()).toHaveLength(0);
    expect(editor.undo()).toBe(false);
    expect(editor.getSelection()).toEqual([]);
  });

  test('a click outside (the textarea losing focus) commits', () => {
    const { key, click, type, area, elements } = mount();
    key('t');
    click(100, 200);
    type('kept');
    area()?.dispatch({ type: 'blur' });
    expect(area()?.hidden).toBe(true);
    expect(elements()[0]).toMatchObject({ text: 'kept' });
  });

  test('a drag makes a box of that width, which wraps', () => {
    const { key, drag, added } = mount();
    key('t');
    drag([100, 100], [300, 140]);
    expect(added()).toMatchObject({ type: 'text', x: 100, y: 100, width: 200, autoWidth: false });
  });

  test('typed text is kept as escaped Markdown', () => {
    const { key, click, type, areaKey, added } = mount();
    key('t');
    click(100, 200);
    type('*not bold*');
    areaKey('Escape');
    expect(added()).toMatchObject({ text: '\\*not bold\\*' });
  });

  test('a click on an existing text box types into it instead', () => {
    const { key, click, area, words, elements } = mount([hello()]);
    key('t');
    click(310, 310);
    expect(elements()).toHaveLength(1);
    expect(words()).toBe('Hello');
    expect(area()?.hidden).toBe(false);
  });

  test('a click on a to-do list or a table types into it instead of stacking a text box (#185)', () => {
    const { editor, key, click, elements } = mount([
      todo('td', 100, 100, 'Plan', [['Milk', false]]),
      table('tb', 500, 100),
    ]);
    key('t');
    click(150, 150);
    expect(elements()).toHaveLength(2);
    expect(editor.getActivity()).toMatchObject({ typing: 'td', placing: null });
    expect(editor.getTool()).toBe('select');
    key('Escape');
    key('t');
    click(520, 110);
    expect(elements()).toHaveLength(2);
    expect(editor.getActivity()).toMatchObject({ typing: 'tb', placing: null });
  });

  test('while a new text box is typed, activity names the text tool; then nothing (#185)', () => {
    const { editor, key, click, doubleClick, areaKey } = mount([hello()]);
    key('t');
    click(100, 200);
    expect(editor.getTool()).toBe('select');
    expect(editor.getActivity().placing).toBe('text');
    areaKey('Escape');
    expect(editor.getActivity()).toMatchObject({ typing: null, placing: null });
    // A double-click on empty canvas makes one too.
    doubleClick(100, 450);
    expect(editor.getActivity().placing).toBe('text');
    areaKey('Escape');
    // Typing into a block already there is not placing one.
    doubleClick(310, 310);
    expect(editor.getActivity()).toMatchObject({ placing: null });
    expect(editor.getActivity().typing).not.toBeNull();
  });

  test('typing keys never reach the canvas shortcuts; Esc is the textarea’s', () => {
    const { editor, key, click, areaKey } = mount();
    key('t');
    click(100, 200);
    // The textarea stops its own keys, so T, N, V or Delete type instead.
    expect(areaKey('n').stopped).toBe(true);
    expect(areaKey('Delete').stopped).toBe(true);
    expect(editor.getTool()).toBe('select');
    // Ctrl/Cmd + Enter also commits.
    expect(areaKey('Enter', { ctrlKey: true }).defaultPrevented).toBe(true);
  });

  test('Esc while the text tool is picked goes back to select', () => {
    const { editor, key } = mount();
    key('t');
    key('Escape');
    expect(editor.getTool()).toBe('select');
  });
});

describe('the sticky note tool', () => {
  test('N picks it; a click makes a yellow taped note, and an empty note stays', () => {
    const { editor, key, click, areaKey, added } = mount();
    key('n');
    expect(editor.getTool()).toBe('note');
    click(200, 200);
    const note = added() as NoteElement;
    expect(note).toMatchObject({
      type: 'note',
      x: 176,
      y: 176,
      width: 230,
      minHeight: 160,
      color: NOTE_COLORS.yellow,
      padding: 18,
      text: '',
    });
    expect(note.pinned).toBeUndefined();
    areaKey('Escape');
    expect(editor.getDocument().elements).toHaveLength(1);
  });

  test('setTool options choose the colour, the pin and the text style', () => {
    const { editor, click, added, areaKey } = mount();
    editor.setTool('note', { color: NOTE_COLORS.pink, pinned: true, font: 'Caveat', ink: '#333' });
    click(200, 200);
    expect(added()).toMatchObject({
      color: NOTE_COLORS.pink,
      pinned: true,
      style: { font: 'Caveat', color: '#333' },
    });
    areaKey('Escape');
    // Kept for the next note.
    editor.setTool('note');
    click(600, 200);
    expect(added()).toMatchObject({ color: NOTE_COLORS.pink, pinned: true });
  });

  test('bad options are ignored, and an unknown tool throws', () => {
    const { editor, click, added } = mount();
    editor.setTool('text', { fontSize: -3, font: '', align: 'middle' as 'left' });
    click(100, 100);
    expect((added() as TextElement).style).toEqual({
      font: 'Patrick Hand',
      fontSize: 24,
      color: 'auto',
      align: 'left',
      lineHeight: 1.3,
      // New text is written in uniform letters (#184): no `natural`.
    });
    expect(() => editor.setTool('image' as 'select')).toThrow('Unknown tool');
  });
});

describe('editing existing blocks', () => {
  test('a double-click types into a text box; Esc keeps its Markdown if unchanged', () => {
    const { editor, doubleClick, words, areaKey, elements, svg } = mount([hello()]);
    doubleClick(310, 310);
    expect(words()).toBe('Hello');
    expect(editor.getSelection()).toEqual(['hello']);
    // The drawn text hides under the textarea (the stylesheet hides `[data-editing] [data-text]`).
    const node = () => svg.find('data-id', 'hello')[0] as FakeElement;
    expect(node().getAttribute('data-editing')).toBe('');
    areaKey('Escape');
    expect(node().getAttribute('data-editing')).toBeNull();
    expect(elements()[0]).toMatchObject({ text: '**Hello**' });
    expect(editor.undo()).toBe(false);
  });

  // `only` keeps a browser that darkens pages by itself from turning the ink (#282).
  test.each([
    ['#2b2840', 'only light'],
    ['#ffffff', 'only dark'],
  ])('text in %s is typed in the %s scheme', (color, scheme) => {
    const { doubleClick, area } = mount([hello({ style: { ...style, color } })]);
    doubleClick(310, 310);
    expect(area()?.style).toMatchObject({ color, colorScheme: scheme });
  });

  test('a double-click on empty canvas makes a text box', () => {
    const { doubleClick, area, added } = mount();
    doubleClick(50, 60);
    expect(added()).toMatchObject({ type: 'text', x: 50, autoWidth: true });
    expect(area()?.hidden).toBe(false);
  });

  test('Enter types into the selected block; an edit of an existing block is one step', () => {
    const { editor, click, key, area, type, areaKey, elements } = mount([hello()]);
    click(310, 310);
    expect(key('Enter').defaultPrevented).toBe(true);
    expect(area()?.hidden).toBe(false);
    type('Hello');
    type('Hello you');
    areaKey('Escape');
    expect(elements()[0]).toMatchObject({ text: 'Hello you' });
    editor.undo();
    expect(elements()[0]).toMatchObject({ text: '**Hello**' });
  });

  test('emptying an existing text box removes it, and undo brings it back', () => {
    const { editor, type, areaKey, elements } = mount([hello()]);
    expect(editor.editText('hello')).toBe(true);
    type('');
    areaKey('Escape');
    expect(elements()).toHaveLength(0);
    editor.undo();
    expect(elements()[0]).toMatchObject({ id: 'hello', text: '**Hello**' });
  });

  test('locked blocks and other elements cannot be typed into', () => {
    const { editor, area } = mount([
      hello({ locked: true }),
      { ...rect('r', 0, 0), locked: true },
      { ...line('l', 0, 0, 50, 50), locked: true },
    ]);
    expect(editor.editText('hello')).toBe(false);
    expect(editor.editText('r')).toBe(false);
    expect(editor.editText('l')).toBe(false);
    expect(editor.editText('nope')).toBe(false);
    expect(area()).toBeUndefined();
  });

  test('undo while typing ends the edit', () => {
    const { editor, key, click, type, area, elements } = mount();
    key('t');
    click(100, 200);
    type('gone');
    editor.undo();
    vi.advanceTimersByTime(20);
    expect(elements()).toHaveLength(0);
    expect(area()?.hidden).toBe(true);
  });

  test('typing into another block straight away ends the first edit and selects the second', () => {
    const { editor, words, type, elements } = mount([hello(), hello({ id: 'other', y: 400 })]);
    const seen: (readonly string[])[] = [];
    editor.on('selectionchange', ({ ids }) => seen.push(ids));
    editor.editText('hello');
    type('Changed');
    editor.editText('other');
    expect(words()).toBe('Hello');
    expect(editor.getSelection()).toEqual(['other']);
    expect(seen.at(-1)).toEqual(['other']);
    expect(elements()[0]).toMatchObject({ text: 'Changed' });
  });

  test('the textarea is made on the first edit and removed with the editor', () => {
    const { editor, root, area } = mount([hello()]);
    expect(area()).toBeUndefined();
    editor.editText('hello');
    expect(area()).toBeDefined();
    editor.destroy();
    expect(root.children).toHaveLength(0);
  });
});

describe('fonts', () => {
  test('text is measured again once a wave of font loading is over', async () => {
    const { container, root } = fakeContainer();
    let finish = () => {};
    const fonts = Object.assign(new FakeEventTarget(), {
      status: 'loaded',
      ready: Promise.resolve(),
    });
    Object.assign(root.ownerDocument, { fonts });
    const editor = createEditor(container, { document: docWith([hello()]) });
    const before = textLayoutGeneration();
    await Promise.resolve();
    // Nothing was loading at mount: nothing to measure again.
    expect(textLayoutGeneration()).toBe(before);

    fonts.status = 'loading';
    fonts.ready = new Promise<void>((resolve) => {
      finish = resolve;
    });
    fonts.dispatch({ type: 'loading' });
    fonts.dispatch({ type: 'loading' });
    fonts.dispatch({ type: 'loadingdone' });
    expect(textLayoutGeneration()).toBe(before);
    finish();
    await fonts.ready;
    await Promise.resolve();
    expect(textLayoutGeneration()).toBe(before + 1);

    editor.destroy();
    expect(fonts.listeners.get('loading')?.size ?? 0).toBe(0);
  });
});
