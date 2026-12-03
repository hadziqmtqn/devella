// The editor commands the context menu runs: arrange, copy to and move to, convert to, insert
// here, duplicate and rename a page, show all and scroll into view, and the viewport helpers.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createEditor,
  type Document,
  type Editor,
  type Element,
  fitViewport,
  type NoteElement,
  revealViewport,
  type ShapeElement,
  type TextElement,
  type TodoElement,
  validateDocument,
} from '../src';
import { NOTE_PADDING } from '../src/text/blocks';
import { FakeElement, fakeContainer } from './fake-dom';
import { line, note, rect, textBox, todo } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function docWith(elements: Element[], extra: Partial<Document> = {}): Document {
  return {
    schemaVersion: 2,
    id: 'doc_menu',
    title: 'Menu',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
    ...extra,
  };
}

function mount(elements: Element[] = [], extra: Partial<Document> = {}) {
  const { container, root } = fakeContainer();
  const editor = createEditor(container, { document: docWith(elements, extra), toolbar: false });
  const svg = root.children[0] as FakeElement & Record<string, unknown>;
  return { editor, root, svg };
}

const els = (ed: Editor) => ed.getDocument().elements;
const get = <T extends Element>(ed: Editor, id: string) =>
  els(ed).find((el) => el.id === id) as unknown as T;
const valid = (ed: Editor) => validateDocument(structuredClone(ed.getDocument()));

// Two A5 pages side by side, made through the API so their layout is the editor's.
function withPages(elements: (pages: [string, string]) => Element[] = () => []) {
  const { editor } = mount();
  const a = editor.addSheet({ size: 'a5', x: 0, y: 0 });
  const b = editor.addSheet({ size: 'a5', x: 1000, y: 0 });
  editor.load({ ...structuredClone(editor.getDocument()), elements: elements([a, b]) });
  return { editor, a, b };
}

const on = (sheet: string, el: Element): Element => ({ ...el, parentId: sheet });

describe('arrangeElements', () => {
  const stack = () =>
    mount([
      { ...rect('a', 0, 0), z: 0 },
      { ...rect('b', 20, 20), z: 1 },
      { ...rect('c', 40, 40), z: 2 },
      { ...rect('far', 900, 900), z: 3 },
    ]);
  const order = (ed: Editor) => [...els(ed)].sort((x, y) => x.z - y.z).map((el) => el.id);

  test('front and back move past everything on the sheet, in one undo step', () => {
    const { editor } = stack();
    expect(editor.arrangeElements('front', ['a'])).toBe(true);
    expect(order(editor)).toEqual(['b', 'c', 'far', 'a']);
    editor.arrangeElements('back', ['c']);
    expect(order(editor)).toEqual(['c', 'b', 'far', 'a']);
    editor.undo();
    expect(order(editor)).toEqual(['b', 'c', 'far', 'a']);
    valid(editor);
  });

  test('forward and backward step past the nearest overlapping element only', () => {
    const { editor } = stack();
    editor.arrangeElements('forward', ['a']);
    expect(order(editor)).toEqual(['b', 'a', 'c', 'far']);
    // Nothing above c overlaps it: it stays.
    expect(editor.arrangeElements('forward', ['c'])).toBe(false);
    editor.arrangeElements('backward', ['c']);
    expect(order(editor)).toEqual(['b', 'c', 'a', 'far']);
  });

  test('front and back keep the order among the chosen elements; the selection by default', () => {
    const { editor } = stack();
    editor.setSelection(['a', 'b']);
    editor.arrangeElements('front');
    expect(order(editor)).toEqual(['c', 'far', 'a', 'b']);
    expect(editor.arrangeElements('front')).toBe(false);
  });

  test('restacks within each sheet only', () => {
    const { editor, a, b } = withPages(([a, b]) => [
      on(a, { ...rect('p1', 10, 10), z: 0 }),
      on(a, { ...rect('p2', 20, 20), z: 1 }),
      on(b, { ...rect('q1', 10, 10), z: 0 }),
    ]);
    editor.arrangeElements('front', ['p1', 'q1']);
    const onA = els(editor)
      .filter((el) => el.parentId === a)
      .sort((x, y) => x.z - y.z);
    expect(onA.map((el) => el.id)).toEqual(['p2', 'p1']);
    expect(get<Element>(editor, 'q1').z).toBe(0);
    expect(b).toBeTruthy();
  });
});

describe('copyElementsTo and moveElementsTo', () => {
  test('Move to another page keeps the place on the page and takes joining lines along', () => {
    const { editor, a, b } = withPages(([a]) => [
      on(a, rect('r1', 40, 50)),
      on(a, rect('r2', 300, 50)),
      on(a, {
        ...line('l', 140, 80, 300, 80),
        startBinding: { elementId: 'r1' },
        endBinding: { elementId: 'r2' },
      }),
    ]);
    const moved = editor.moveElementsTo(b, ['r1', 'r2']);
    expect(new Set(moved)).toEqual(new Set(['r1', 'r2', 'l']));
    const r1 = get<ShapeElement>(editor, 'r1');
    expect([r1.parentId, r1.x, r1.y]).toEqual([b, 40, 50]);
    expect(get<ShapeElement>(editor, 'l').parentId).toBe(b);
    expect(get<ShapeElement>(editor, 'l').startBinding?.elementId).toBe('r1');
    expect(new Set(editor.getSelection())).toEqual(new Set(moved));
    valid(editor);
    editor.undo();
    expect(get<ShapeElement>(editor, 'r1').parentId).toBe(a);
  });

  test('a line to a block that stays behind stays attached to both', () => {
    const { editor, b } = withPages(([a]) => [
      on(a, rect('r1', 40, 50)),
      on(a, rect('r2', 300, 50)),
      on(a, {
        ...line('l', 140, 80, 300, 80),
        startBinding: { elementId: 'r1' },
        endBinding: { elementId: 'r2' },
      }),
    ]);
    editor.moveElementsTo(b, ['r1']);
    expect(get<ShapeElement>(editor, 'l').startBinding?.elementId).toBe('r1');
    expect(get<ShapeElement>(editor, 'l').endBinding?.elementId).toBe('r2');
    valid(editor);
  });

  test('Copy to the same page sets the copies a little right and down', () => {
    const { editor, a } = withPages(([a]) => [on(a, rect('r1', 40, 50))]);
    const [copy] = editor.copyElementsTo(a, ['r1']);
    const el = get<ShapeElement>(editor, copy as string);
    expect([el.parentId, el.x, el.y]).toEqual([a, 56, 66]);
    expect(editor.getSelection()).toEqual([copy]);
    expect(els(editor)).toHaveLength(2);
  });

  test('blocks from the canvas land near the page corner, inside the page', () => {
    const { editor, a } = withPages(() => [rect('free', -500, -500, 100, 60)]);
    editor.moveElementsTo(a, ['free']);
    const el = get<ShapeElement>(editor, 'free');
    expect([el.parentId, el.x, el.y]).toEqual([a, 64, 64]);
  });

  test('Move to the canvas puts the blocks right of the pages, on top', () => {
    const { editor, b } = withPages(([a]) => [on(a, { ...rect('r1', 40, 50), z: 3 })]);
    editor.moveElementsTo(null, ['r1']);
    const el = get<ShapeElement>(editor, 'r1');
    const pageB = editor.getDocument().sheets.find((s) => s.id === b);
    expect(el.parentId).toBeNull();
    expect(el.x).toBe((pageB?.x ?? 0) + (pageB?.width ?? 0) + 80);
    expect(el.y).toBe(50);
  });

  test('a move to where the blocks already are, and locked blocks, do nothing', () => {
    const { editor, a, b } = withPages(([a]) => [
      on(a, rect('r1', 40, 50)),
      on(a, { ...rect('locked', 200, 50), locked: true }),
    ]);
    expect(editor.moveElementsTo(a, ['r1'])).toEqual([]);
    expect(editor.moveElementsTo(b, ['locked'])).toEqual([]);
    // Locked blocks can still be copied.
    expect(editor.copyElementsTo(b, ['locked'])).toHaveLength(1);
    expect(editor.moveElementsTo('nope', ['r1'])).toEqual([]);
  });
});

describe('convertBlock', () => {
  test('a text box becomes a sticky note around the same words, keeping id and lines', () => {
    const { editor } = mount([
      textBox('t', 100, 100, 'Hello **there**', 200),
      rect('r', 400, 100),
      {
        ...line('l', 300, 120, 400, 120),
        startBinding: { elementId: 't' },
        endBinding: { elementId: 'r' },
      },
    ]);
    expect(editor.convertBlock('t', 'note')).toBe(true);
    const el = get<NoteElement>(editor, 't');
    expect(el.type).toBe('note');
    expect(el.text).toBe('Hello **there**');
    expect([el.x, el.y]).toEqual([100 - NOTE_PADDING, 100 - NOTE_PADDING]);
    expect(el.width).toBe(200 + 2 * NOTE_PADDING);
    expect(get<ShapeElement>(editor, 'l').startBinding?.elementId).toBe('t');
    valid(editor);
    editor.undo();
    expect(get<TextElement>(editor, 't').type).toBe('text');
  });

  test('a note becomes a text box where its words were', () => {
    const { editor } = mount([note('n', 100, 100, 'Words', 240)]);
    editor.convertBlock('n', 'text');
    const el = get<TextElement>(editor, 'n');
    expect(el.type).toBe('text');
    expect([el.x, el.y, el.width]).toEqual([114, 114, 212]);
  });

  test('a note with list lines becomes a to-do list with a title and items', () => {
    const text = 'Groceries\n☐ milk\n☑ eggs\n• bread\n2. **jam**';
    const { editor } = mount([note('n', 100, 100, text)]);
    editor.convertBlock('n', 'todo');
    const el = get<TodoElement>(editor, 'n');
    expect(el.type).toBe('todo');
    expect(el.title).toBe('Groceries');
    expect(el.items).toEqual([
      { text: 'milk', done: false },
      { text: 'eggs', done: true },
      { text: 'bread', done: false },
      { text: 'jam', done: false },
    ]);
    expect(el.color).toBe('#fff3c4');
  });

  test('a single line becomes one item under the default title', () => {
    const { editor } = mount([textBox('t', 0, 0, 'Call Ana')]);
    editor.convertBlock('t', 'todo');
    const el = get<TodoElement>(editor, 't');
    expect(el.title).toBe('To-do list');
    expect(el.items).toEqual([{ text: 'Call Ana', done: false }]);
  });

  test('a to-do list becomes checklist lines under its title', () => {
    const { editor } = mount([
      todo('d', 0, 0, 'Plan', [
        ['draft', true],
        ['send', false],
      ]),
    ]);
    editor.convertBlock('d', 'note');
    expect(get<NoteElement>(editor, 'd').text).toBe('Plan\n☑ draft\n☐ send');
    // And back again.
    editor.convertBlock('d', 'todo');
    const back = get<TodoElement>(editor, 'd');
    expect(back.title).toBe('Plan');
    expect(back.items).toEqual([
      { text: 'draft', done: true },
      { text: 'send', done: false },
    ]);
  });

  test('locked blocks, other kinds and the same kind are left alone', () => {
    const { editor } = mount([
      { ...textBox('t', 0, 0, 'x'), locked: true },
      rect('r', 0, 0),
      note('n', 0, 0, 'y'),
    ]);
    const before = editor.getDocument();
    expect(editor.convertBlock('t', 'note')).toBe(false);
    expect(editor.convertBlock('r', 'note')).toBe(false);
    expect(editor.convertBlock('n', 'note')).toBe(false);
    expect(editor.getDocument()).toBe(before);
  });
});

describe('addBlock', () => {
  test('adds a block of each kind where asked, selected and ready for typing', () => {
    const { editor, root } = mount();
    const id = editor.addBlock('note', { x: 120, y: 80 });
    const el = get<NoteElement>(editor, id as string);
    expect(el.type).toBe('note');
    expect(editor.getSelection()).toEqual([id]);
    const area = root.children.find((c) => c.tagName === 'textarea') as FakeElement & {
      hidden: boolean;
    };
    expect(area.hidden).toBe(false);
    expect(editor.addBlock('table', { x: 400, y: 80 })).not.toBeNull();
    expect(editor.addBlock('todo', { x: 700, y: 80 })).not.toBeNull();
    const list = els(editor).find((e) => e.type === 'todo') as TodoElement;
    expect(list.items).toHaveLength(1);
  });

  test('an unknown kind or point adds nothing', () => {
    const { editor } = mount();
    expect(editor.addBlock('pen' as never, { x: 0, y: 0 })).toBeNull();
    expect(editor.addBlock('text', { x: Number.NaN, y: 0 })).toBeNull();
    expect(els(editor)).toHaveLength(0);
  });
});

describe('duplicateSheet and renameSheet', () => {
  test('duplicates a page with its blocks, as the last page', () => {
    const { editor, a, b } = withPages(([a]) => [on(a, rect('r1', 40, 50))]);
    const copy = editor.duplicateSheet(a) as string;
    const sheets = editor.getDocument().sheets;
    expect(sheets.map((s) => s.id)).toEqual([a, b, copy]);
    const page = sheets.find((s) => s.id === copy);
    expect(page?.name).toBe('Page 1 copy');
    const blocks = els(editor).filter((el) => el.parentId === copy);
    expect(blocks).toHaveLength(1);
    expect([blocks[0]?.x, blocks[0]?.y]).toEqual([40, 50]);
    valid(editor);
    editor.undo();
    expect(editor.getDocument().sheets).toHaveLength(2);
    expect(editor.duplicateSheet('nope')).toBeNull();
  });

  test('renames a page; an empty name is ignored', () => {
    const { editor, a } = withPages();
    expect(editor.renameSheet(a, '  Ideas  ')).toBe(true);
    expect(editor.getDocument().sheets[0]?.name).toBe('Ideas');
    expect(editor.renameSheet(a, '   ')).toBe(false);
    expect(editor.getDocument().sheets[0]?.name).toBe('Ideas');
  });
});

describe('view commands', () => {
  test('are false before the canvas has a size', () => {
    const { editor } = mount([rect('a', 0, 0)]);
    expect(editor.zoomToFit()).toBe(false);
    expect(editor.scrollIntoView(['a'])).toBe(false);
  });

  test('fitViewport fits a box at 100% at most, centred', () => {
    expect(fitViewport({ x: 0, y: 0, width: 100, height: 100 }, 800, 600)).toEqual({
      x: 350,
      y: 250,
      zoom: 1,
    });
    const big = fitViewport({ x: 0, y: 0, width: 2000, height: 1000 }, 800, 600, 50);
    expect(big.zoom).toBeCloseTo(0.35);
    expect(big.x + 1000 * big.zoom).toBeCloseTo(400);
  });

  test('revealViewport keeps the viewport when the box is on screen, else centres it', () => {
    const viewport = { x: 0, y: 0, zoom: 1 };
    expect(revealViewport(viewport, { x: 10, y: 10, width: 50, height: 50 }, 800, 600)).toBe(
      viewport,
    );
    expect(revealViewport(viewport, { x: 2000, y: 0, width: 100, height: 100 }, 800, 600)).toEqual({
      x: 400 - 2050,
      y: 300 - 50,
      zoom: 1,
    });
  });

  test('zoomToFit shows everything (or some elements); scrollIntoView pans to elements', () => {
    // A laid-out 800 × 600 canvas, so the editor knows its size from the start.
    const proto = FakeElement.prototype as unknown as Record<string, unknown>;
    proto.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600 });
    Object.defineProperty(proto, 'isConnected', { configurable: true, get: () => true });
    try {
      const { editor } = mount([rect('a', 0, 0, 100, 100), rect('b', 1500, 0, 100, 100)]);
      expect(editor.zoomToFit()).toBe(true);
      expect(editor.getViewport().zoom).toBeCloseTo((800 - 2 * 48) / 1600);
      editor.zoomToFit(['a']);
      expect(editor.getViewport()).toEqual({ x: 350, y: 250, zoom: 1 });
      editor.setViewport({ x: 0, y: 0, zoom: 1 });
      // Already on screen: no pan.
      expect(editor.scrollIntoView(['a'])).toBe(true);
      expect(editor.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 });
      editor.scrollIntoView(['b']);
      expect(editor.getViewport()).toEqual({ x: 400 - 1550, y: 300 - 50, zoom: 1 });
      expect(editor.scrollIntoView(['nope'])).toBe(false);
      editor.destroy();
    } finally {
      delete proto.getBoundingClientRect;
      delete proto.isConnected;
    }
  });
});
