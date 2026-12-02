import { describe, expect, test } from 'vitest';
import {
  type Document,
  DocumentError,
  type Element,
  loadDocument,
  SCHEMA_VERSION,
  type ShapeElement,
  type Sheet,
  validateDocument,
} from '../src/model';
import { example, line, rect, style, table, v1Doc } from './fixtures';

function errorOf(fn: () => unknown): DocumentError {
  try {
    fn();
  } catch (error) {
    if (error instanceof DocumentError) return error;
    throw error;
  }
  throw new Error('expected a DocumentError');
}

const shapes = (doc: Document) => doc.elements as ShapeElement[];

describe('the example document from the spec', () => {
  test('loads, validates and saves back unchanged', () => {
    const before = JSON.stringify(example);
    const doc = loadDocument(example);
    expect(JSON.stringify(doc)).toBe(before);
    expect(doc).not.toBe(example);
    expect(JSON.stringify(example)).toBe(before);
    expect(doc.schemaVersion).toBe(SCHEMA_VERSION);
  });

  test('keeps properties the schema does not know about', () => {
    const doc = loadDocument({ ...example, futureField: { a: 1 } });
    expect(doc).toHaveProperty('futureField', { a: 1 });
  });
});

describe('types', () => {
  test('sheet size and orientation are optional and validated when present', () => {
    const sheet: Sheet = { ...example.sheets[0], size: 'a4', orientation: 'portrait' } as Sheet;
    expect(() => loadDocument({ ...example, sheets: [sheet] })).not.toThrow();

    const bad = { ...sheet, size: 'a6' };
    expect(errorOf(() => loadDocument({ ...example, sheets: [bad] })).issues).toEqual([
      {
        path: 'sheets[0].size',
        message:
          'expected one of "a3", "a4", "a5", "b5", "letter", "legal", "folio", "square", "custom", got "a6"',
      },
    ]);
  });

  test('every element type validates', () => {
    const base = { parentId: null, rotation: 0, z: 0, locked: false, x: 0, y: 0 };
    const elements: Element[] = [
      { ...base, id: 'a', type: 'text', text: 'hi', style, width: 100, autoWidth: true },
      {
        ...base,
        id: 'b',
        type: 'note',
        text: '',
        style,
        width: 160,
        minHeight: 120,
        color: '#fff2b8',
        padding: 14,
        pinned: true,
      },
      {
        ...base,
        id: 'c',
        type: 'todo',
        title: 'Today',
        items: [{ text: 'tea', done: true }],
        width: 220,
        color: '#fff',
        style,
        checkStyle: 'bullet',
      },
      {
        ...base,
        id: 'd',
        type: 'table',
        cells: [['a', 'b']],
        colWidths: [80, 80],
        header: true,
        headerFill: '#eee',
        stroke: 'auto',
        strokeStyle: 'neat',
        seed: 3,
        style,
      },
      {
        ...base,
        id: 'e',
        type: 'highlight',
        color: '#ffe27a',
        size: 18,
        opacity: 0.5,
        points: [
          [0, 0],
          [10, 2],
        ],
      },
      {
        ...base,
        id: 'f',
        type: 'tape',
        color: '#f4b6c6',
        size: 26,
        pattern: 'dots',
        seed: 4,
        cover: true,
        points: [
          [0, 0],
          [140, 10],
        ],
      },
      { ...base, id: 'g', type: 'sticker', name: 'star', width: 64, height: 64 },
      {
        ...base,
        id: 'h',
        type: 'stroke',
        tool: 'pen',
        color: '#333',
        size: 3,
        points: [
          [0, 0, 0.5],
          [4, 4, 0.6],
        ],
      },
      {
        ...base,
        id: 'i',
        type: 'image',
        assetId: 'img-1',
        width: 200,
        height: 120,
        caption: { text: 'Logo', style },
        tint: null,
      },
      {
        ...line('j', 0, 0, 100, 0),
        route: 'curve',
        bend: 12,
        startBinding: { elementId: 'k' },
        axis: 'x',
      },
      {
        ...rect('k', 120, -20),
        fillStyle: 'hachure',
        edges: 'round',
        strokeDash: 'dashed',
        rotation: 15,
      },
    ];
    const doc = loadDocument({ ...example, sheets: [], elements });
    expect(doc.elements.map((el) => el.type)).toEqual([
      'text',
      'note',
      'todo',
      'table',
      'highlight',
      'tape',
      'sticker',
      'stroke',
      'image',
      'shape',
      'shape',
    ]);
  });
});

describe('line ends tied to table rows', () => {
  test('row-to-row lines load and save back unchanged, also on a rotated table', () => {
    const users = table('users', 0, 0, 3);
    const posts = { ...table('posts', 400, 0, 2), rotation: 30 };
    const relation: ShapeElement = {
      ...line('rel', 200, 40, 400, 40),
      route: 'smooth',
      startBinding: { elementId: 'users', row: 1 },
      endBinding: { elementId: 'posts', row: 2 },
    };
    const toTable: ShapeElement = {
      ...line('plain', 0, 200, 0, 120),
      endBinding: { elementId: 'users' },
    };
    const input = { ...example, elements: [users, posts, relation, toTable] };
    const before = JSON.stringify(input);
    expect(JSON.stringify(loadDocument(input))).toBe(before);
  });

  test('without a header, row 0 is a body row', () => {
    const t = { ...table('t', 0, 0, 1), header: false };
    const tie = { ...line('l', 0, 0, 10, 10), startBinding: { elementId: 't', row: 0 } };
    expect(() => loadDocument({ ...example, elements: [t, tie] })).not.toThrow();
  });
});

describe('v1 migration', () => {
  test('a v1 document becomes schema 2 and the input is not changed', () => {
    const input = v1Doc([rect('box', 0, 0)]);
    const before = JSON.stringify(input);
    const doc = loadDocument(input);
    expect(doc.schemaVersion).toBe(2);
    expect(JSON.stringify(input)).toBe(before);
  });

  test('a document without schemaVersion is read as v1', () => {
    const { schemaVersion: _, ...input } = v1Doc([rect('a', 0, 0), line('l', 100, 30, 300, 30)]);
    const doc = loadDocument(input);
    expect(doc.schemaVersion).toBe(2);
    expect(shapes(doc)[1]?.startBinding).toEqual({ elementId: 'a' });
  });

  test('line ends within 12 px of a block get startBinding and endBinding', () => {
    // a: 0..100 × 0..60, b: 300..400 × 0..60. The line runs from 10 px right of a to 12 px left of b.
    const doc = loadDocument(
      v1Doc([rect('a', 0, 0), rect('b', 300, 0), line('l', 110, 30, 288, 30)]),
    );
    const l = shapes(doc)[2];
    expect(l?.startBinding).toEqual({ elementId: 'a' });
    expect(l?.endBinding).toEqual({ elementId: 'b' });
  });

  test('ends further than 12 px stay free, and line geometry is untouched', () => {
    const doc = loadDocument(
      v1Doc([rect('a', 0, 0), rect('b', 300, 0), line('l', 113, 30, 287, 30)]),
    );
    const l = shapes(doc)[2];
    expect(l?.startBinding).toBeUndefined();
    expect(l?.endBinding).toBeUndefined();
    expect([l?.x, l?.y, l?.width, l?.height]).toEqual([113, 30, 174, 0]);
  });

  test('an end inside a block wins over a nearer block it only touches; both ends on one block bind once', () => {
    const doc = loadDocument(
      v1Doc([
        rect('big', 0, 0, 200, 200),
        rect('small', 205, 50, 20, 20),
        line('l', 198, 60, 20, 20),
      ]),
    );
    expect(shapes(doc)[2]?.startBinding).toEqual({ elementId: 'big' });
    expect(shapes(doc)[2]?.endBinding).toBeUndefined();
  });

  test('when only touching, the smallest nearby block is chosen', () => {
    const doc = loadDocument(
      v1Doc([
        rect('big', 0, 0, 300, 300),
        rect('small', 305, 0, 20, 20),
        line('l', 302, 10, 500, 10),
      ]),
    );
    expect(shapes(doc)[2]?.startBinding).toEqual({ elementId: 'small' });
  });

  test('uses world coordinates: sheet offsets and rotated blocks', () => {
    const sheet = { ...example.sheets[0], id: 's', x: 1000, y: 500 } as Sheet;
    const onSheet = (el: Element): Element => ({ ...el, parentId: 's' });
    // A 100 × 20 bar turned 90° stands 20 × 100 around its centre (50, 10) → spans y -40..60.
    const bar = { ...rect('bar', 0, 0, 100, 20), rotation: 90 };
    const doc = loadDocument(
      v1Doc([onSheet(bar), onSheet(line('l', 50, -45, 50, -200))], { sheets: [sheet] }),
    );
    expect(shapes(doc)[1]?.startBinding).toEqual({ elementId: 'bar' });
  });

  test('text-sized blocks bind only when the editor can measure them', () => {
    const text: Element = {
      id: 't',
      parentId: null,
      rotation: 0,
      z: 0,
      locked: false,
      type: 'text',
      x: 0,
      y: 0,
      text: 'Hello',
      style,
      width: 100,
      autoWidth: false,
    };
    const input = v1Doc([text, line('l', 105, 10, 300, 10)]);
    expect(shapes(loadDocument(input))[1]?.startBinding).toBeUndefined();

    const measured = loadDocument(input, { measure: () => ({ width: 100, height: 26 }) });
    expect((measured.elements[1] as ShapeElement).startBinding).toEqual({ elementId: 't' });
  });

  test('sticky notes use minHeight when not measured', () => {
    const note: Element = {
      id: 'n',
      parentId: null,
      rotation: 0,
      z: 0,
      locked: false,
      type: 'note',
      x: 0,
      y: 0,
      text: '',
      style,
      width: 160,
      minHeight: 120,
      color: '#fff2b8',
      padding: 14,
    };
    const doc = loadDocument(v1Doc([note, line('l', 80, 128, 80, 300)]));
    expect(shapes(doc)[1]?.startBinding).toEqual({ elementId: 'n' });
  });

  test('lines never bind to other lines, strokes or stickers', () => {
    const sticker: Element = {
      id: 's',
      parentId: null,
      rotation: 0,
      z: 0,
      locked: false,
      type: 'sticker',
      name: 'star',
      x: 0,
      y: 0,
      width: 50,
      height: 50,
    };
    const doc = loadDocument(
      v1Doc([sticker, line('other', 0, 100, 0, 200), line('l', 25, 25, 2, 150)]),
    );
    expect(shapes(doc)[2]?.startBinding).toBeUndefined();
    expect(shapes(doc)[2]?.endBinding).toBeUndefined();
  });
});

describe('invalid documents fail with a clear error', () => {
  test('not an object', () => {
    for (const input of [null, 'doc', 42, []]) {
      expect(errorOf(() => loadDocument(input)).issues).toEqual([
        { path: '(document)', message: 'expected a JSON object' },
      ]);
    }
  });

  test('wrong and missing fields are reported with their path', () => {
    const el = { ...example.elements[0], style: { ...example.elements[0]?.style, fontSize: '28' } };
    const { title: _, ...noTitle } = example;
    const error = errorOf(() => loadDocument({ ...noTitle, elements: [el] }));
    expect(error.issues).toEqual([
      { path: 'title', message: 'is missing' },
      { path: 'elements[0].style.fontSize', message: 'expected a number, got "28"' },
    ]);
    expect(error.message).toBe(
      'Invalid Devella document:\n  title: is missing\n  elements[0].style.fontSize: expected a number, got "28"',
    );
  });

  test('unknown element types are named', () => {
    const error = errorOf(() =>
      loadDocument({ ...example, elements: [{ ...example.elements[0], type: 'blob' }] }),
    );
    expect(error.issues[0]?.path).toBe('elements[0].type');
    expect(error.issues[0]?.message).toMatch(/^expected one of "text", "note", .*got "blob"$/);
  });

  test('duplicate ids and broken references', () => {
    const doc = {
      ...example,
      sheets: [...example.sheets, ...example.sheets],
      elements: [
        rect('a', 0, 0),
        rect('a', 10, 10),
        { ...rect('b', 0, 0), parentId: 'nope' },
        { ...line('l', 0, 0, 10, 10), endBinding: { elementId: 'gone' } },
      ],
      assets: {
        x: {
          id: 'y',
          kind: 'raster',
          mime: 'image/webp',
          width: 1,
          height: 1,
          bytes: 1,
          name: 'a',
          store: 'local',
          ref: 'x',
        },
      },
    };
    expect(errorOf(() => loadDocument(doc)).issues).toEqual([
      { path: 'sheets[1].id', message: 'duplicate id "sh_1"' },
      { path: 'elements[1].id', message: 'duplicate id "a"' },
      { path: 'elements[2].parentId', message: 'no sheet with id "nope"' },
      { path: 'elements[3].endBinding.elementId', message: 'no element with id "gone"' },
      { path: 'assets.x.id', message: 'does not match its key "x"' },
    ]);
  });

  test('a line end tied to a table row needs a body row of a table', () => {
    const tie = (row: unknown, to = 't') => ({
      ...line(`l${String(row)}${to}`, 0, 0, 10, 10),
      startBinding: { elementId: to, row },
    });
    const doc = {
      ...example,
      elements: [table('t', 0, 0, 2), rect('r', 300, 0), tie(-1), tie(1.5), tie('1')],
    };
    expect(errorOf(() => loadDocument(doc)).issues).toEqual([
      {
        path: 'elements[2].startBinding.row',
        message: 'expected a whole number 0 or more, got -1',
      },
      {
        path: 'elements[3].startBinding.row',
        message: 'expected a whole number 0 or more, got 1.5',
      },
      {
        path: 'elements[4].startBinding.row',
        message: 'expected a whole number 0 or more, got "1"',
      },
    ]);

    const refs = {
      ...example,
      elements: [table('t', 0, 0, 2), rect('r', 300, 0), tie(0), tie(3), tie(1, 'r')],
    };
    expect(errorOf(() => loadDocument(refs)).issues).toEqual([
      { path: 'elements[2].startBinding.row', message: 'row 0 of table "t" is its header' },
      { path: 'elements[3].startBinding.row', message: 'table "t" has no row 3 (rows 0 to 2)' },
      { path: 'elements[4].startBinding.row', message: '"r" is a shape, not a table' },
    ]);
  });

  test('NaN and Infinity are not numbers here', () => {
    const error = errorOf(() =>
      loadDocument({ ...example, viewport: { x: Number.NaN, y: 0, zoom: Infinity } }),
    );
    expect(error.issues.map((i) => i.path)).toEqual(['viewport.x', 'viewport.zoom']);
  });

  test('a newer schema version is refused with an explanation', () => {
    expect(errorOf(() => loadDocument({ ...example, schemaVersion: 3 })).issues).toEqual([
      {
        path: 'schemaVersion',
        message:
          "is 3: saved by a newer version of Devella, which this version (schema 2) can't read",
      },
    ]);
    expect(errorOf(() => loadDocument({ ...example, schemaVersion: '2' })).issues[0]?.message).toBe(
      'expected 1 or 2, got "2"',
    );
  });

  test('long lists of problems are summarised in the message but all kept in issues', () => {
    const elements = Array.from({ length: 7 }, (_, i) => ({
      ...rect(`e${i}`, 0, 0),
      width: 'wide',
    }));
    const error = errorOf(() => loadDocument({ ...example, elements }));
    expect(error.issues).toHaveLength(7);
    expect(error.message.split('\n')).toHaveLength(7);
    expect(error.message).toMatch(/…and 2 more$/);
  });

  test('validateDocument checks schema-2 documents without migrating', () => {
    expect(() => validateDocument(v1Doc([]))).toThrow(DocumentError);
    expect(validateDocument(structuredClone(example))).toEqual(example);
  });
});
