import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createEditor,
  createEmptyDocument,
  type Document,
  type Editor,
  type Element,
  findInDocument,
  queryPattern,
  type Sheet,
  searchableParts,
} from '../src';
import { FakeElement, fakeContainer } from './fake-dom';
import { note, rect, table, textBox, todo } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function sheet(id: string, name: string, order: number, x = order * 900): Sheet {
  return {
    id,
    name,
    x,
    y: 0,
    width: 794,
    height: 1123,
    paper: { color: '#fffdf9', template: 'blank', spacing: 24, lineColor: '#e2e5ee' },
    order,
  };
}

function doc(sheets: Sheet[], elements: Element[]): Document {
  return { ...createEmptyDocument('Find'), sheets, elements };
}

const on = <T extends Element>(el: T, parentId: string | null): T => ({ ...el, parentId });

describe('searchable parts', () => {
  test('text and notes give their words per line, Markdown markers dropped', () => {
    const el = textBox(
      't',
      0,
      0,
      '# **Big** title\n• a <u>list</u> item\n==marked== [link](#Page%202)',
    );
    expect(searchableParts(el).map((p) => p.text)).toEqual([
      'Big title',
      'a list item',
      'marked link',
    ]);
    expect(searchableParts(note('n', 0, 0, '\\# not a heading')).map((p) => p.text)).toEqual([
      '# not a heading',
    ]);
  });

  test('to-do lists give their title and items; tables their cells; shapes their label', () => {
    const list = todo('d', 0, 0, 'Errands', [
      ['milk', false],
      ['bread', true],
    ]);
    expect(searchableParts(list)).toEqual([
      { part: { kind: 'title' }, text: 'Errands' },
      { part: { kind: 'item', index: 0 }, text: 'milk' },
      { part: { kind: 'item', index: 1 }, text: 'bread' },
    ]);
    const cells = searchableParts(table('tb', 0, 0, 1)).map((p) => [p.part, p.text]);
    expect(cells).toEqual([
      [{ kind: 'cell', row: 0, col: 0 }, 'Name'],
      [{ kind: 'cell', row: 0, col: 1 }, 'Type'],
      [{ kind: 'cell', row: 1, col: 0 }, 'col0'],
      [{ kind: 'cell', row: 1, col: 1 }, 'int'],
    ]);
    const shape = rect('r', 0, 0);
    expect(searchableParts(shape)).toEqual([]);
    const labelled = {
      ...shape,
      label: { text: 'Start', style: list.style, verticalAlign: 'middle' as const },
    };
    expect(searchableParts(labelled)).toEqual([{ part: { kind: 'label' }, text: 'Start' }]);
  });
});

describe('findInDocument', () => {
  const pages = [sheet('p2', 'Second', 1), sheet('p1', 'First', 0)];
  const elements: Element[] = [
    on(textBox('low', 0, 500, 'An apple a day'), 'p1'),
    on(textBox('high', 0, 100, '**Apple** pie and APPLE juice'), 'p1'),
    on(note('n', 0, 0, 'no fruit here'), 'p1'),
    on(todo('d', 0, 0, 'Apple errands', [['buy apples', false]]), 'p2'),
    on(table('tb', 0, 400, 1), 'p2'),
    textBox('loose', -500, -500, 'pineapple'),
  ];
  const document = doc(pages, elements);

  test('finds every occurrence in every block type, any case, in reading order', () => {
    const hits = findInDocument(document, 'apple');
    expect(hits.map((h) => [h.elementId, h.sheetId, h.start, h.length])).toEqual([
      ['high', 'p1', 0, 5],
      ['high', 'p1', 14, 5],
      ['low', 'p1', 3, 5],
      ['d', 'p2', 0, 5],
      ['d', 'p2', 4, 5],
      ['loose', null, 4, 5],
    ]);
    expect(hits[4]?.part).toEqual({ kind: 'item', index: 0 });
  });

  test('table cells and labels', () => {
    expect(findInDocument(document, 'INT').map((h) => h.part)).toEqual([
      { kind: 'cell', row: 1, col: 1 },
    ]);
  });

  test('`**bold**` is found by its words, not by its markers', () => {
    expect(findInDocument(document, '**')).toEqual([]);
    expect(findInDocument(document, 'apple pie')).toHaveLength(1);
  });

  test('an empty query, or one of only spaces, finds nothing; special characters are literal', () => {
    expect(findInDocument(document, '')).toEqual([]);
    expect(findInDocument(document, '   ')).toEqual([]);
    expect(queryPattern('a.b')?.test('axb')).toBe(false);
    expect(findInDocument(doc([], [textBox('x', 0, 0, 'cost (1+1)?')]), '(1+1)?')).toHaveLength(1);
  });
});

describe('editor find commands', () => {
  // A laid-out 800 × 600 canvas, so the editor knows its size.
  const proto = FakeElement.prototype as unknown as Record<string, unknown>;
  beforeEach(() => {
    proto.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600 });
    Object.defineProperty(proto, 'isConnected', { configurable: true, get: () => true });
  });
  afterEach(() => {
    delete proto.getBoundingClientRect;
    delete proto.isConnected;
  });

  function editor(document: Document): { ed: Editor; root: FakeElement } {
    const { container, root } = fakeContainer();
    return { ed: createEditor(container, { document, toolbar: false }), root };
  }

  const document = doc(
    [sheet('p1', 'Page 1', 0)],
    [
      on(textBox('a', 100, 100, 'one word\nanother word'), 'p1'),
      on(table('tb', 100, 600, 2), 'p1'),
    ],
  );

  test('find highlights every hit; showFindHit makes one active and centres it', () => {
    const { ed, root } = editor(document);
    const hits = ed.find('WORD');
    expect(hits).toHaveLength(2);
    // Each hit's box is its own line of the text box.
    const [first, second] = hits;
    expect(first?.box.y).toBeLessThan(second?.box.y ?? 0);
    vi.advanceTimersByTime(50);
    const shown = root.find('data-find-hit');
    expect(shown).toHaveLength(2);

    const zoom = ed.getViewport().zoom;
    expect(ed.showFindHit(1)).toBe(second);
    vi.advanceTimersByTime(50);
    const active = root.find('data-find', 'active')[0];
    expect(active?.children.map((r) => r.getAttribute('data-find-hit'))).toEqual(['1']);
    const v = ed.getViewport();
    expect(v.zoom).toBe(zoom);
    // The hit's middle is in the middle of the 800 × 600 canvas.
    const box = second?.box ?? { x: 0, y: 0, width: 0, height: 0 };
    expect(v.x + (box.x + box.width / 2) * v.zoom).toBeCloseTo(400);
    expect(v.y + (box.y + box.height / 2) * v.zoom).toBeCloseTo(300);
    expect(ed.showFindHit(5)).toBeNull();

    ed.clearFind();
    vi.advanceTimersByTime(50);
    expect(root.find('data-find-hit')).toHaveLength(0);
  });

  test('table hits point at their cell; an edit searches again', () => {
    const { ed, root } = editor(document);
    const [hit] = ed.find('col1');
    expect(hit?.part).toEqual({ kind: 'cell', row: 2, col: 0 });
    expect(hit?.box.y).toBeGreaterThan(600 + 20);
    ed.showFindHit(0);
    ed.setTableCell('tb', 1, 1, 'col1 too');
    vi.advanceTimersByTime(50);
    expect(root.find('data-find-hit')).toHaveLength(2);
    // The same query again keeps the active hit and has the new one.
    expect(ed.find('col1')).toHaveLength(2);
  });

  test('centerOn centres blocks at the same zoom; zoomToSheet fits a page', () => {
    const { ed } = editor(document);
    ed.setViewport({ x: 0, y: 0, zoom: 0.5 });
    expect(ed.centerOn(['tb'])).toBe(true);
    const v = ed.getViewport();
    expect(v.zoom).toBe(0.5);
    expect(v.x + (100 + 100) * 0.5).toBeCloseTo(400);
    expect(ed.centerOn(['nope'])).toBe(false);
    expect(ed.zoomToSheet('p1')).toBe(true);
    expect(ed.getViewport().zoom).toBeCloseTo((600 - 2 * 48) / 1123);
    expect(ed.zoomToSheet('nope')).toBe(false);
  });

  test('zoomToSheet keeps clear px at the left: the page is centred in the rest (#188)', () => {
    const { ed } = editor(document);
    ed.zoomToSheet('p1');
    const plain = ed.getViewport();
    ed.zoomToSheet('p1', { clear: { left: 300 } });
    const beside = ed.getViewport();
    // The page's centre moves right by half the room kept clear; never wider than the rest fits.
    expect(beside.zoom).toBeLessThanOrEqual(plain.zoom);
    const centre = (v: { x: number; zoom: number }) => {
      const sheet = ed.getDocument().sheets.find((s) => s.id === 'p1');
      return v.x + ((sheet?.x ?? 0) + (sheet?.width ?? 0) / 2) * v.zoom;
    };
    expect(centre(beside)).toBeCloseTo(300 + (800 - 300) / 2);
    expect(centre(plain)).toBeCloseTo(400);
  });
});
