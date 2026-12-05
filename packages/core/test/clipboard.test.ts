// Cut, copy and paste of blocks, including between pages, and copy and paste of style. Each
// change is one undo step; without a system clipboard the editor's own copy is used.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  CLIPBOARD_KIND,
  copyPayload,
  createEditor,
  type Document,
  type Editor,
  type EditorClipboard,
  type Element,
  type ImageElement,
  type NoteElement,
  readPayload,
  type ShapeElement,
  validateDocument,
  writePayload,
} from '../src';
import { FakeElement, fakeContainer } from './fake-dom';
import { line, note, rect } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function docWith(elements: Element[], extra: Partial<Document> = {}): Document {
  return {
    schemaVersion: 2,
    id: 'doc_clip',
    title: 'Clipboard',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
    ...extra,
  };
}

function mount(
  elements: Element[] = [],
  clipboard?: EditorClipboard,
  extra: Partial<Document> = {},
) {
  const { container, root } = fakeContainer();
  const editor = createEditor(container, {
    document: docWith(elements, extra),
    toolbar: false,
    clipboard,
  });
  return { editor, root };
}

const els = (ed: Editor) => ed.getDocument().elements;
const get = <T extends Element>(ed: Editor, id: string) =>
  els(ed).find((el) => el.id === id) as unknown as T;
const valid = (ed: Editor) => validateDocument(structuredClone(ed.getDocument()));

// A laid-out 800 × 600 canvas, so the editor knows what is on screen.
function withScreen<T>(run: () => T): T {
  const proto = FakeElement.prototype as unknown as Record<string, unknown>;
  proto.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600 });
  Object.defineProperty(proto, 'isConnected', { configurable: true, get: () => true });
  try {
    return run();
  } finally {
    delete proto.getBoundingClientRect;
    delete proto.isConnected;
  }
}

describe('clipboard payload', () => {
  test('carries groups, the lines between copied blocks, world coordinates and assets', () => {
    const asset = {
      id: 'sha1',
      kind: 'raster' as const,
      mime: 'image/webp',
      width: 10,
      height: 10,
      bytes: 100,
      name: 'a.webp',
      store: 'local' as const,
      ref: 'sha1',
    };
    const image: ImageElement = {
      id: 'img',
      type: 'image',
      parentId: 's1',
      x: 10,
      y: 10,
      rotation: 0,
      z: 0,
      locked: false,
      assetId: 'sha1',
      width: 10,
      height: 10,
    };
    const sheet = {
      id: 's1',
      name: 'Page 1',
      x: 1000,
      y: 500,
      width: 400,
      height: 600,
      paper: { color: '#fff', template: 'blank' as const, spacing: 32, lineColor: '#ddd' },
      order: 0,
    };
    const doc = docWith(
      [
        { ...rect('a', 0, 0), groupId: 'g' },
        { ...rect('b', 300, 0), groupId: 'g' },
        rect('c', 0, 300),
        {
          ...line('ab', 100, 30, 300, 30),
          startBinding: { elementId: 'a' },
          endBinding: { elementId: 'b' },
        },
        {
          ...line('ac', 50, 60, 50, 300),
          startBinding: { elementId: 'a' },
          endBinding: { elementId: 'c' },
        },
        image,
      ],
      { sheets: [sheet], assets: { sha1: asset } },
    );
    const payload = copyPayload(doc, ['a', 'img']);
    expect(payload?.kind).toBe(CLIPBOARD_KIND);
    // b comes with its group, ab joins two copied blocks; c and ac stay.
    expect(payload?.elements.map((el) => el.id)).toEqual(['a', 'b', 'ab', 'img']);
    expect(payload?.elements.find((el) => el.id === 'img')).toMatchObject({
      parentId: null,
      x: 1010,
      y: 510,
    });
    expect(payload?.assets).toEqual({ sha1: asset });
    const back = readPayload(writePayload(payload as never));
    expect(back?.elements).toEqual(payload?.elements);
  });

  test('a line copied without one of its blocks lets go of it', () => {
    const doc = docWith([
      rect('a', 0, 0),
      rect('b', 300, 0),
      {
        ...line('l', 100, 30, 300, 30),
        startBinding: { elementId: 'a' },
        endBinding: { elementId: 'b' },
      },
    ]);
    const payload = copyPayload(doc, ['a', 'l']);
    const l = payload?.elements.find((el) => el.id === 'l') as ShapeElement;
    expect(l.startBinding).toEqual({ elementId: 'a' });
    expect(l.endBinding).toBeUndefined();
    expect(readPayload(writePayload(payload as never))).not.toBeNull();
  });

  test('anything else is not a payload', () => {
    expect(readPayload('hello')).toBeNull();
    expect(readPayload(null)).toBeNull();
    expect(readPayload(`{"kind":"${CLIPBOARD_KIND}"`)).toBeNull();
    expect(readPayload(JSON.stringify({ kind: CLIPBOARD_KIND, elements: [] }))).toBeNull();
    // Broken elements are refused rather than pasted.
    const bad = { kind: CLIPBOARD_KIND, schemaVersion: 2, elements: [{ id: 'x', type: 'shape' }] };
    expect(readPayload(JSON.stringify(bad))).toBeNull();
    const dangling = {
      kind: CLIPBOARD_KIND,
      schemaVersion: 2,
      elements: [{ ...line('l', 0, 0, 10, 0), startBinding: { elementId: 'gone' } }],
    };
    expect(readPayload(JSON.stringify(dangling))).toBeNull();
  });
});

describe('copy, cut and paste', () => {
  test('paste lands a step right and down each time, selected, one undo step each', async () => {
    const { editor } = mount([rect('a', 0, 0)]);
    expect(editor.canPaste()).toBe(false);
    expect(await editor.pasteElements()).toEqual([]);
    expect(editor.copyElements(['a'])).toBe(true);
    expect(editor.canPaste()).toBe(true);
    const first = await editor.pasteElements();
    const second = await editor.pasteElements();
    expect(editor.getSelection()).toEqual(second);
    expect([get(editor, first[0] as string).x, get(editor, second[0] as string).x]).toEqual([
      16, 32,
    ]);
    expect(els(editor)).toHaveLength(3);
    editor.undo();
    expect(els(editor)).toHaveLength(2);
    valid(editor);
  });

  test('pasted lines stay attached only when both ends are pasted too', async () => {
    const { editor } = mount([
      rect('a', 0, 0),
      rect('b', 300, 0),
      {
        ...line('l', 100, 30, 300, 30),
        startBinding: { elementId: 'a' },
        endBinding: { elementId: 'b' },
      },
    ]);
    editor.copyElements(['a', 'b']);
    const ids = await editor.pasteElements();
    expect(ids).toHaveLength(3);
    const pasted = ids.map((id) => get(editor, id));
    const copyLine = pasted.find(
      (el) => el.type === 'shape' && el.shape === 'arrow',
    ) as ShapeElement;
    const blocks = pasted.filter((el) => el !== copyLine).map((el) => el.id);
    expect(blocks).toContain(copyLine.startBinding?.elementId);
    expect(blocks).toContain(copyLine.endBinding?.elementId);

    editor.copyElements(['a', 'l']);
    const alone = await editor.pasteElements();
    const loose = alone
      .map((id) => get(editor, id))
      .find((el) => el.type === 'shape' && el.shape === 'arrow') as ShapeElement;
    expect(loose.startBinding?.elementId).not.toBe('a');
    expect(loose.endBinding).toBeUndefined();
    valid(editor);
  });

  test('a pasted group is a new group', async () => {
    const { editor } = mount([
      { ...rect('a', 0, 0), groupId: 'g' },
      { ...rect('b', 300, 0), groupId: 'g' },
    ]);
    editor.copyElements(['a']);
    const ids = await editor.pasteElements();
    expect(ids).toHaveLength(2);
    const groups = new Set(ids.map((id) => get(editor, id).groupId));
    expect(groups.size).toBe(1);
    expect(groups.has('g')).toBe(false);
    expect(editor.getSelection()).toHaveLength(2);
  });

  test('cut is one undo step, takes attached lines, and pastes back in place', async () => {
    const { editor } = mount([
      rect('a', 40, 40),
      rect('b', 300, 0),
      { ...rect('lock', 500, 0), locked: true },
      {
        ...line('l', 140, 70, 300, 30),
        startBinding: { elementId: 'a' },
        endBinding: { elementId: 'b' },
      },
    ]);
    expect(editor.cutElements(['a', 'lock']).sort()).toEqual(['a', 'l']);
    expect(els(editor).map((el) => el.id)).toEqual(['b', 'lock']);
    const [id] = await editor.pasteElements();
    expect(get(editor, id as string)).toMatchObject({ x: 40, y: 40 });
    editor.undo();
    editor.undo();
    expect(els(editor).map((el) => el.id)).toEqual(['a', 'b', 'lock', 'l']);
  });

  test('Paste here puts the top-left corner at the point, on the page there', async () => {
    const { editor } = mount([rect('a', 0, 0)]);
    const page = editor.addSheet({ size: 'a5', x: 1000, y: 0 });
    editor.copyElements(['a']);
    const [id] = await editor.pasteElements({ at: { x: 1100, y: 50 } });
    expect(get(editor, id as string)).toMatchObject({ parentId: page, x: 100, y: 50 });
  });

  test('between pages: off screen, the copy goes in the middle of the screen, on that page', async () => {
    await withScreen(async () => {
      const { editor } = mount();
      const a = editor.addSheet({ size: 'a5', x: 0, y: 0 });
      const b = editor.addSheet({ size: 'a5', x: 3000, y: 0 });
      editor.load({
        ...structuredClone(editor.getDocument()),
        elements: [{ ...rect('r', 20, 20, 100, 60), parentId: a }],
      });
      editor.copyElements(['r']);
      // Looking at page b: world 3000..3800 across.
      editor.setViewport({ x: -3000, y: 0, zoom: 1 });
      const [id] = await editor.pasteElements();
      expect(get(editor, id as string)).toMatchObject({ parentId: b, x: 350, y: 270 });
      // Back on page a, where it was copied: a step right and down of it.
      editor.setViewport({ x: 0, y: 0, zoom: 1 });
      const [again] = await editor.pasteElements();
      expect(get(editor, again as string)).toMatchObject({ parentId: a });
    });
  });

  test('a system clipboard gets copies, and a menu paste reads it', async () => {
    let system = '';
    const clipboard: EditorClipboard = {
      write: vi.fn((text: string) => {
        system = text;
      }),
      read: vi.fn(async () => system),
    };
    const { editor } = mount([rect('a', 0, 0)], clipboard);
    editor.copyElements(['a']);
    expect(readPayload(system)?.elements[0]?.id).toBe('a');
    // Another editor's copy on the system clipboard pastes here too.
    const other = mount([note('n', 0, 0, 'from elsewhere')]);
    other.editor.copyElements(['n']);
    system = writePayload(copyPayload(other.editor.getDocument(), ['n']) as never);
    const [id] = await editor.pasteElements();
    expect(get<NoteElement>(editor, id as string).text).toBe('from elsewhere');
    // Plain text on the clipboard: nothing to paste.
    system = 'just words';
    expect(await editor.pasteElements()).toEqual([]);
    // Unreadable: the editor's own copy.
    clipboard.read = async () => {
      throw new Error('denied');
    };
    expect(await editor.pasteElements()).toHaveLength(1);
  });

  test('a host can paste text it has from an event', async () => {
    const source = mount([rect('a', 0, 0)]);
    const text = writePayload(copyPayload(source.editor.getDocument(), ['a']) as never);
    const { editor } = mount();
    expect(await editor.pasteElements({ text })).toHaveLength(1);
    expect(await editor.pasteElements({ text: 'nope' })).toEqual([]);
  });
});

describe('keyboard cut, copy and paste', () => {
  const setup = (elements: Element[]) => {
    const { editor, root } = mount(elements);
    const svg = root.children[0];
    const key = (k: string, extra: Record<string, unknown> = {}) =>
      root.dispatch({
        type: 'keydown',
        key: k,
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        repeat: false,
        isComposing: false,
        defaultPrevented: false,
        composedPath: () => [svg],
        preventDefault() {
          this.defaultPrevented = true;
        },
        ...extra,
      });
    const data = new Map<string, string>();
    const clip = (type: 'copy' | 'cut' | 'paste') =>
      root.dispatch({
        type,
        defaultPrevented: false,
        composedPath: () => [svg],
        clipboardData: {
          setData: (t: string, v: string) => data.set(t, v),
          getData: (t: string) => data.get(t) ?? '',
        },
        preventDefault() {
          this.defaultPrevented = true;
        },
      });
    return { editor, key, clip, data };
  };

  test("Ctrl+C then the browser's copy event puts the blocks on the clipboard", () => {
    const { editor, key, clip, data } = setup([rect('a', 0, 0)]);
    editor.setSelection(['a']);
    const down = key('c');
    expect(down.defaultPrevented).toBe(false);
    expect(clip('copy').defaultPrevented).toBe(true);
    expect(readPayload(data.get('text/plain'))?.elements[0]?.id).toBe('a');
    clip('paste');
    expect(els(editor)).toHaveLength(2);
    expect(editor.getSelection()).toHaveLength(1);
    expect(editor.getSelection()[0]).not.toBe('a');
  });

  test('with no browser event, the key does it one task later', () => {
    const { editor, key } = setup([rect('a', 0, 0)]);
    editor.setSelection(['a']);
    key('x');
    vi.runAllTimers();
    expect(els(editor)).toHaveLength(0);
    key('v');
    vi.runAllTimers();
    expect(els(editor)).toHaveLength(1);
    expect(els(editor)[0]).toMatchObject({ x: 0, y: 0 });
  });

  test('a paste event with something else on the clipboard is left alone', () => {
    const { editor, key, clip, data } = setup([rect('a', 0, 0)]);
    editor.copyElements(['a']);
    data.set('text/plain', 'some text');
    key('v');
    expect(clip('paste').defaultPrevented).toBe(false);
    vi.runAllTimers();
    expect(els(editor)).toHaveLength(1);
  });

  test('Ctrl+G groups, Ctrl+Shift+G ungroups, Ctrl+Alt+C and V copy and paste style', () => {
    const { editor, key } = setup([
      { ...rect('a', 0, 0), stroke: '#ff0000', fill: '#00ff00' },
      rect('b', 200, 0),
    ]);
    editor.setSelection(['a', 'b']);
    expect(key('g').defaultPrevented).toBe(true);
    expect(get(editor, 'a').groupId).toBeDefined();
    key('G', { shiftKey: true });
    expect(get(editor, 'a').groupId).toBeUndefined();
    editor.setSelection(['a']);
    key('ç', { altKey: true, code: 'KeyC' });
    editor.setSelection(['b']);
    key('√', { altKey: true, code: 'KeyV' });
    expect(get<ShapeElement>(editor, 'b')).toMatchObject({ stroke: '#ff0000', fill: '#00ff00' });
  });
});

describe('copy and paste style', () => {
  test('each block takes the parts of the style it has, as one undo step', () => {
    const { editor } = mount([
      {
        ...rect('a', 0, 0),
        stroke: '#e2557a',
        fill: '#fde4ec',
        strokeStyle: 'hand',
        edges: 'round',
      },
      { ...rect('e', 200, 0), shape: 'ellipse' },
      line('l', 0, 200, 100, 200),
      note('n', 400, 0, 'x'),
    ]);
    expect(editor.canPasteStyle()).toBe(false);
    expect(editor.copyStyle('a')).toBe(true);
    expect(editor.pasteStyle(['e', 'l', 'n'])).toBe(true);
    expect(get<ShapeElement>(editor, 'e')).toMatchObject({
      stroke: '#e2557a',
      fill: '#fde4ec',
      strokeStyle: 'hand',
    });
    // Edges are for rectangles; a line has no fill.
    expect(get<ShapeElement>(editor, 'e').edges).toBeUndefined();
    expect(get<ShapeElement>(editor, 'l')).toMatchObject({ stroke: '#e2557a', fill: null });
    // A note has none of a shape's parts.
    expect(get<NoteElement>(editor, 'n').color).toBe(note('n', 0, 0, '').color);
    editor.undo();
    expect(get<ShapeElement>(editor, 'e').stroke).toBe('auto');
  });

  test('text style and colour go from note to note', () => {
    const font = { ...note('m', 0, 0, '').style, font: 'Caveat', fontSize: 30 };
    const { editor } = mount([
      { ...note('n', 0, 0, 'a'), color: '#ffe8a3', style: font },
      note('m', 300, 0, 'b'),
    ]);
    editor.setSelection(['n']);
    editor.copyStyle();
    editor.setSelection(['m']);
    editor.pasteStyle();
    expect(get<NoteElement>(editor, 'm')).toMatchObject({
      color: '#ffe8a3',
      style: font,
      text: 'b',
    });
  });
});
