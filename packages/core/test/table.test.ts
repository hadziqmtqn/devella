// Tables: layout from wrapped cell text, drawing, the row and column commands (with the lines
// attached to rows), and making and typing into tables through the editor.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createEditor,
  type Document,
  type Element,
  elementBoxes,
  loadDocument,
  localBox,
  measureBlock,
  renderScene,
  type ShapeElement,
  type TableElement,
  toSvgString,
  validateDocument,
} from '../src';
import { createDocumentStore, type Draft } from '../src/store';
import {
  deleteColumn,
  deleteRow,
  equalizeColumns,
  insertColumn,
  insertRow,
  nextCell,
  setCell,
  setColumnWidth,
  setHeader,
} from '../src/table/commands';
import { columnBorderAt, tableCellAt, tableRowAt } from '../src/table/hit';
import { cellBox, rowBox, tableBox, tableLayout } from '../src/table/layout';
import { cellInk, renderTable } from '../src/table/render';
import { type FakeElement, fakeContainer } from './fake-dom';
import { line, table, v1Doc } from './fixtures';

// The estimate measurer (Node): half an em per character. The fixture's 20 px text on 1.3 lines
// is 26 px a line, so a one-line row is 26 + 2 × 8 = 42 px; its columns hold 96 and 56 px of text.
const LINE = 26;
const ROW = LINE + 16;

function docWith(elements: Element[], extra: Partial<Document> = {}): Document {
  return {
    schemaVersion: 2,
    id: 'doc_table',
    title: 'Tables',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
    ...extra,
  };
}

const frozen = (el: TableElement) => Object.freeze(el) as TableElement;

/** A line from the left of `t`'s row `startRow` to the right of row `endRow`. */
function tied(id: string, tableId: string, startRow?: number, endRow?: number): ShapeElement {
  return {
    ...line(id, 0, 0, 10, 10),
    startBinding: { elementId: tableId, ...(startRow === undefined ? {} : { row: startRow }) },
    endBinding: { elementId: tableId, ...(endRow === undefined ? {} : { row: endRow }) },
  };
}

// Runs `command` on a store holding `elements`; returns its result and the document after.
function apply<T>(elements: Element[], command: (draft: Draft) => T) {
  const store = createDocumentStore(docWith(elements));
  let result: T | undefined;
  const changed = store.change((draft) => {
    result = command(draft);
  });
  const doc = store.document;
  const byId = (id: string) => doc.elements.find((el) => el.id === id) as Element;
  return { result: result as T, changed, doc, byId };
}

describe('layout', () => {
  test('rows are as tall as their wrapped text; columns as wide as colWidths', () => {
    const t = table('t', 100, 50, 2);
    t.cells[1] = ['a fairly long cell that wraps', 'int'];
    const layout = tableLayout(frozen(t));
    expect(layout.colX).toEqual([0, 120, 200]);
    // "a fairly long cell that wraps" at 96 px of 10 px characters: four lines.
    expect(layout.cells[1]?.[0]?.lines.map((l) => l.text)).toEqual([
      'a fairly',
      'long cell',
      'that',
      'wraps',
    ]);
    expect(layout.rowH).toEqual([ROW, 4 * LINE + 16, ROW]);
    expect(layout.rowY).toEqual([0, ROW, ROW + 4 * LINE + 16, 2 * ROW + 4 * LINE + 16]);
    expect(layout.width).toBe(200);
    expect(layout.height).toBe(2 * ROW + 4 * LINE + 16);
  });

  test('an empty cell is one line high', () => {
    const t = table('t', 0, 0, 1);
    t.cells = [
      ['', ''],
      ['', ''],
    ];
    expect(tableLayout(frozen(t)).rowH).toEqual([ROW, ROW]);
  });

  test('the measured box feeds localBox, so selection, hit tests and culling see it', () => {
    const t = frozen(table('t', 100, 50, 2));
    expect(elementBoxes.table).toBe(tableBox);
    expect(localBox(t)).toEqual({ x: 100, y: 50, width: 200, height: 3 * ROW });
    expect(measureBlock(t)).toEqual({ width: 200, height: 3 * ROW });
  });

  test('cell and row boxes', () => {
    const t = frozen(table('t', 100, 50, 2));
    expect(cellBox(t, { row: 1, col: 1 })).toEqual({ x: 220, y: 50 + ROW, width: 80, height: ROW });
    expect(cellBox(t, { row: 3, col: 0 })).toBeNull();
    expect(cellBox(t, { row: 0, col: 2 })).toBeNull();
    expect(rowBox(t, 2)).toEqual({ x: 100, y: 50 + 2 * ROW, width: 200, height: ROW });
    expect(rowBox(t, 3)).toBeNull();
  });

  test('tableRowAt finds body rows only, a little beside the table too; not on a turned table', () => {
    const t = frozen(table('t', 100, 50, 2));
    expect(tableRowAt(t, undefined, { x: 150, y: 50 + 10 })).toBeNull(); // the header
    expect(tableRowAt(t, undefined, { x: 150, y: 50 + ROW + 10 })).toBe(1);
    expect(tableRowAt(t, undefined, { x: 80, y: 50 + 2 * ROW + 10 })).toBe(2); // 20 px left
    expect(tableRowAt(t, undefined, { x: 60, y: 50 + 2 * ROW + 10 })).toBeNull(); // 40 px left
    expect(tableRowAt(t, undefined, { x: 150, y: 50 + 3 * ROW + 1 })).toBeNull(); // below
    // On a sheet drawn at (1000, 0): world points are offset by its origin.
    expect(tableRowAt(t, { x: 1000, y: 0 }, { x: 1150, y: 50 + ROW + 10 })).toBe(1);
    const headless = frozen({ ...table('h', 100, 50, 2), header: false });
    expect(tableRowAt(headless, undefined, { x: 150, y: 60 })).toBe(0);
    const turned = frozen({ ...table('r', 100, 50, 2), rotation: 30 });
    expect(tableRowAt(turned, undefined, { x: 200, y: 50 + 1.5 * ROW })).toBeNull();
  });

  test('tableCellAt and columnBorderAt', () => {
    const t = frozen(table('t', 100, 50, 2));
    expect(tableCellAt(t, undefined, { x: 110, y: 55 })).toEqual({ row: 0, col: 0 });
    expect(tableCellAt(t, undefined, { x: 290, y: 50 + 2 * ROW + 5 })).toEqual({ row: 2, col: 1 });
    expect(tableCellAt(t, undefined, { x: 90, y: 55 })).toBeNull();
    // The border between the columns, at x 220, within 5 px; not the outer edges.
    expect(columnBorderAt(t, undefined, { x: 223, y: 60 }, 5)).toBe(1);
    expect(columnBorderAt(t, undefined, { x: 230, y: 60 }, 5)).toBeNull();
    expect(columnBorderAt(t, undefined, { x: 100, y: 60 }, 5)).toBeNull();
    expect(columnBorderAt(t, undefined, { x: 220, y: 50 + 3 * ROW + 20 }, 5)).toBeNull();
    const turned = frozen({ ...table('r', 100, 50, 2), rotation: 10 });
    expect(columnBorderAt(turned, undefined, { x: 220, y: 60 }, 5)).toBeNull();
  });
});

describe('drawing', () => {
  test('header fill, grid, outline and each cell’s text in its padding', () => {
    const svg = toSvgString(renderTable(frozen(table('t', 100, 50, 2))));
    expect(svg).toContain('data-header="" d="M100 60Q100 50 110 50');
    expect(svg).toContain('fill="#e8f3ff"');
    expect(svg).toContain('data-grid');
    expect(svg).toContain('data-outline');
    // Cell (1, 0): x = 100 + 12, baseline = 50 + 42 + 8 + (26 − 21) / 2 + 16.
    expect(svg).toContain('<text data-part="1:0"');
    expect(svg).toContain('<tspan x="112" y="118.5">col0</tspan>');
    // Automatic ink and grid colour come from the surface.
    expect(svg).toContain('fill:var(--devella-ink,#2b2840)');
    expect(svg).toContain('stroke:var(--devella-ink,#2b2840)');
  });

  test('no header: no fill, and row 0 is drawn like the others', () => {
    const t = frozen({ ...table('t', 0, 0, 1), header: false });
    const svg = toSvgString(renderTable(t));
    expect(svg).not.toContain('data-header');
    expect(cellInk(t, 0)).toBeNull();
  });

  test('automatic text on the header is dark or light by its fill; set colours are kept', () => {
    expect(cellInk(frozen(table('t', 0, 0)), 0)).toBe('#2b2840');
    expect(cellInk(frozen({ ...table('t', 0, 0), headerFill: '#3a2f6b' }), 0)).toBe('#ecebf3');
    expect(cellInk(frozen(table('t', 0, 0)), 1)).toBeNull();
    const red = frozen({
      ...table('t', 0, 0),
      style: { ...table('t', 0, 0).style, color: '#c00' },
    });
    expect(cellInk(red, 0)).toBe('#c00');
  });

  test('hand-drawn lines follow the seed: the same seed draws the same table', () => {
    const hand = (seed: number) =>
      toSvgString(renderTable(frozen({ ...table('t', 0, 0, 2), strokeStyle: 'hand', seed })));
    expect(hand(7)).toBe(hand(7));
    expect(hand(7)).not.toBe(hand(8));
    // Neat tables have straight lines and a rounded outline.
    const neat = toSvgString(renderTable(frozen(table('t', 0, 0, 2))));
    expect(neat).toContain('M120 0L120 126');
    expect(hand(7)).not.toContain('M120 0L120 126');
  });

  test('a turned table turns around its centre; the scene draws it, not a placeholder', () => {
    const t = { ...table('t', 0, 0, 2), rotation: 30 };
    expect(toSvgString(renderTable(frozen(t)))).toContain(`rotate(30 100 ${(3 * ROW) / 2})`);
    const scene = toSvgString(renderScene(docWith([t]), { idPrefix: 'x' }));
    expect(scene).toContain('data-table');
    expect(scene).not.toContain('data-placeholder');
  });
});

describe('rows, columns and the lines on rows', () => {
  test('inserting a row moves the lines on rows at and after it down', () => {
    const { result, doc, byId } = apply([table('t', 0, 0, 3), tied('a', 't', 1, 3)], (d) =>
      insertRow(d, 't', 2),
    );
    expect(result).toBe(true);
    const t = byId('t') as TableElement;
    expect(t.cells.map((r) => r[0])).toEqual(['Name', 'col0', '', 'col1', 'col2']);
    expect(t.cells[2]).toEqual(['', '']);
    expect(byId('a')).toMatchObject({
      startBinding: { elementId: 't', row: 1 },
      endBinding: { elementId: 't', row: 4 },
    });
    expect(() => validateDocument(structuredClone(doc))).not.toThrow();
  });

  test('a row goes at the end by default, and only into a range that exists', () => {
    expect(
      (apply([table('t', 0, 0, 1)], (d) => insertRow(d, 't')).byId('t') as TableElement).cells,
    ).toHaveLength(3);
    expect(apply([table('t', 0, 0, 1)], (d) => insertRow(d, 't', 5)).result).toBe(false);
    expect(apply([table('t', 0, 0, 1)], (d) => insertRow(d, 't', 1.5)).result).toBe(false);
    expect(apply([table('t', 0, 0, 1)], (d) => insertRow(d, 'nope')).result).toBe(false);
  });

  test('deleting a row lets go of its lines (they stay on the table) and moves lines below up', () => {
    const { doc, byId } = apply(
      [table('t', 0, 0, 3), tied('a', 't', 2, 3), tied('b', 't', 1)],
      (d) => deleteRow(d, 't', 2),
    );
    expect((byId('t') as TableElement).cells.map((r) => r[0])).toEqual(['Name', 'col0', 'col2']);
    expect(byId('a')).toMatchObject({ endBinding: { elementId: 't', row: 2 } });
    expect((byId('a') as ShapeElement).startBinding).toEqual({ elementId: 't' });
    expect(byId('b')).toMatchObject({ startBinding: { elementId: 't', row: 1 } });
    expect(() => validateDocument(structuredClone(doc))).not.toThrow();
  });

  test('deleting the header row: a line that would land on the new header lets go', () => {
    const { doc, byId } = apply([table('t', 0, 0, 2), tied('a', 't', 1, 2)], (d) =>
      deleteRow(d, 't', 0),
    );
    expect((byId('a') as ShapeElement).startBinding).toEqual({ elementId: 't' });
    expect(byId('a')).toMatchObject({ endBinding: { row: 1 } });
    expect(() => validateDocument(structuredClone(doc))).not.toThrow();
  });

  test('a table keeps one row and one column', () => {
    const one = { ...table('t', 0, 0, 0), cells: [['only']], colWidths: [100] };
    expect(apply([one], (d) => deleteRow(d, 't', 0)).result).toBe(false);
    expect(apply([one], (d) => deleteColumn(d, 't', 0)).result).toBe(false);
  });

  test('columns: insert (140 px by default) and delete keep every row in step', () => {
    const added = apply([table('t', 0, 0, 1)], (d) => insertColumn(d, 't', 1)).byId(
      't',
    ) as TableElement;
    expect(added.colWidths).toEqual([120, 140, 80]);
    expect(added.cells).toEqual([
      ['Name', '', 'Type'],
      ['col0', '', 'int'],
    ]);
    const wide = apply([table('t', 0, 0, 1)], (d) => insertColumn(d, 't', undefined, 200)).byId(
      't',
    ) as TableElement;
    expect(wide.colWidths).toEqual([120, 80, 200]);
    const removed = apply([table('t', 0, 0, 1)], (d) => deleteColumn(d, 't', 0)).byId(
      't',
    ) as TableElement;
    expect(removed.colWidths).toEqual([80]);
    expect(removed.cells).toEqual([['Type'], ['int']]);
  });

  test('column widths: at least 40 px; equal widths keep the table’s width', () => {
    const set = (w: number) =>
      (apply([table('t', 0, 0, 1)], (d) => setColumnWidth(d, 't', 0, w)).byId('t') as TableElement)
        .colWidths;
    expect(set(200)).toEqual([200, 80]);
    expect(set(10)).toEqual([40, 80]);
    expect(apply([table('t', 0, 0, 1)], (d) => setColumnWidth(d, 't', 2, 90)).result).toBe(false);
    expect(apply([table('t', 0, 0, 1)], (d) => setColumnWidth(d, 't', 0, Number.NaN)).result).toBe(
      false,
    );
    const even = apply([table('t', 0, 0, 1)], (d) => equalizeColumns(d, 't')).byId('t');
    expect((even as TableElement).colWidths).toEqual([100, 100]);
  });

  test('header on lets go of lines on row 0; off keeps them; the colour can change', () => {
    const headless = { ...table('t', 0, 0, 2), header: false };
    const off = apply([headless, tied('a', 't', 0, 1)], (d) => setHeader(d, 't', { header: true }));
    expect((off.byId('a') as ShapeElement).startBinding).toEqual({ elementId: 't' });
    expect(off.byId('a')).toMatchObject({ endBinding: { row: 1 } });
    expect(() => validateDocument(structuredClone(off.doc))).not.toThrow();

    const colour = apply([table('t', 0, 0)], (d) => setHeader(d, 't', { fill: '#dcecfb' }));
    expect(colour.byId('t')).toMatchObject({ header: true, headerFill: '#dcecfb' });
    expect(apply([table('t', 0, 0)], (d) => setHeader(d, 't', { fill: '' })).result).toBe(false);
  });

  test('cells hold plain text; locked tables are left alone', () => {
    const typed = apply([table('t', 0, 0)], (d) => setCell(d, 't', { row: 1, col: 1 }, '**x**'));
    expect((typed.byId('t') as TableElement).cells[1]?.[1]).toBe('**x**');
    expect(apply([table('t', 0, 0)], (d) => setCell(d, 't', { row: 9, col: 0 }, 'x')).result).toBe(
      false,
    );
    const locked = { ...table('t', 0, 0), locked: true };
    expect(apply([locked], (d) => insertRow(d, 't')).result).toBe(false);
    expect(apply([locked], (d) => setCell(d, 't', { row: 0, col: 0 }, 'x')).result).toBe(false);
  });

  test('Tab order: along the row, then the next; past the last cell a new row', () => {
    const t = frozen(table('t', 0, 0, 1)); // 2 × 2
    expect(nextCell(t, { row: 0, col: 0 }, 1)).toEqual({ cell: { row: 0, col: 1 }, addRow: false });
    expect(nextCell(t, { row: 0, col: 1 }, 1)).toEqual({ cell: { row: 1, col: 0 }, addRow: false });
    expect(nextCell(t, { row: 1, col: 1 }, 1)).toEqual({ cell: { row: 2, col: 0 }, addRow: true });
    expect(nextCell(t, { row: 1, col: 0 }, -1)).toEqual({
      cell: { row: 0, col: 1 },
      addRow: false,
    });
    expect(nextCell(t, { row: 0, col: 0 }, -1)).toEqual({
      cell: { row: 0, col: 0 },
      addRow: false,
    });
  });
});

test('loading a v1 document attaches lines to tables by their measured size', () => {
  const doc = loadDocument(v1Doc([table('t', 100, 100, 2), line('l', 0, 0, 98, 120)]), {
    measure: measureBlock,
  });
  expect(doc.elements[1]).toMatchObject({ endBinding: { elementId: 't' } });
});

// An editor whose canvas sits at the page's top-left corner, so screen = world at zoom 1.
function mount(elements: Element[] = []) {
  const { container, root } = fakeContainer();
  const editor = createEditor(container, { document: docWith(elements) });
  const svg = root.children[0] as FakeElement & Record<string, unknown>;
  const captured = new Set<number>();
  Object.assign(svg, {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    setPointerCapture: (id: number) => captured.add(id),
    releasePointerCapture: (id: number) => captured.delete(id),
    hasPointerCapture: (id: number) => captured.has(id),
  });
  const mods = { button: 0, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
  const pointer = (type: string, x: number, y: number) =>
    svg.dispatch({ type, clientX: x, clientY: y, pointerId: 1, ...mods, preventDefault() {} });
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
    pointer('pointermove', (from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
    pointer('pointermove', ...to);
    pointer('pointerup', ...to);
  };
  const area = () =>
    root.children.find((el) => el.tagName === 'textarea') as
      | (FakeElement & { value: string; hidden: boolean })
      | undefined;
  const type = (value: string) => {
    const a = area() as FakeElement & { value: string };
    a.value = value;
    a.dispatch({ type: 'input' });
  };
  const areaKey = (k: string, extra: Record<string, unknown> = {}) =>
    (area() as FakeElement).dispatch({
      type: 'keydown',
      key: k,
      ...mods,
      isComposing: false,
      defaultPrevented: false,
      stopPropagation() {},
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...extra,
    });
  const tableOf = (id?: string) =>
    editor
      .getDocument()
      .elements.find((el) => el.type === 'table' && (id === undefined || el.id === id)) as
      | TableElement
      | undefined;
  return { editor, root, svg, pointer, click, doubleClick, drag, area, type, areaKey, tableOf };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the table tool and typing in cells', () => {
  test('setTool("table") and a click make a 3 × 3 table; typing starts in its first cell', () => {
    const { editor, click, area, tableOf } = mount();
    const tools: string[] = [];
    editor.on('toolchange', ({ tool }) => tools.push(tool));
    editor.setTool('table');
    click(200, 100);
    const t = tableOf() as TableElement;
    expect(t).toMatchObject({
      x: 180,
      y: 80,
      header: true,
      headerFill: '#e8e2ff',
      stroke: 'auto',
      strokeStyle: 'hand',
      colWidths: [150, 150, 150],
    });
    expect(t.cells).toEqual([
      ['', '', ''],
      ['', '', ''],
      ['', '', ''],
    ]);
    expect(tools).toEqual(['table', 'select']);
    expect(editor.getSelection()).toEqual([t.id]);
    expect(area()?.hidden).toBe(false);
    expect(area()?.getAttribute('aria-label')).toBe('Table cell, row 1, column 1');
  });

  test('a drag sets the width; options set the look and are kept', () => {
    const { editor, drag, tableOf } = mount();
    editor.setTool('table', {
      columns: 2,
      rows: 4,
      header: false,
      headerFill: '#dcecfb',
      strokeStyle: 'neat',
      font: 'Caveat',
      fontSize: 20,
    });
    drag([100, 100], [400, 300]);
    expect(tableOf()).toMatchObject({
      x: 100,
      y: 100,
      colWidths: [150, 150],
      header: false,
      headerFill: '#dcecfb',
      strokeStyle: 'neat',
      style: { font: 'Caveat', fontSize: 20 },
    });
    expect(tableOf()?.cells).toHaveLength(4);
  });

  test('Tab and Shift + Tab move between cells; each cell’s typing is one undo step', () => {
    const { editor, click, type, areaKey, area, tableOf } = mount();
    editor.setTool('table', { rows: 2, columns: 2 });
    click(200, 100);
    type('Name');
    expect(areaKey('Tab').defaultPrevented).toBe(true);
    expect(area()?.value).toBe('');
    expect(area()?.getAttribute('aria-label')).toBe('Table cell, row 1, column 2');
    type('Type');
    areaKey('Tab');
    type('id');
    areaKey('Tab', { shiftKey: true });
    expect(area()?.value).toBe('Type');
    type('Kind');
    areaKey('Escape');
    expect(area()?.hidden).toBe(true);
    expect(tableOf()?.cells).toEqual([
      ['Name', 'Kind'],
      ['id', ''],
    ]);

    editor.undo(); // "Kind" back to "Type"
    expect(tableOf()?.cells[0]).toEqual(['Name', 'Type']);
    editor.undo(); // "id"
    editor.undo(); // "Type"
    expect(tableOf()?.cells).toEqual([
      ['Name', ''],
      ['', ''],
    ]);
    editor.undo(); // making the table and typing "Name"
    expect(tableOf()).toBeUndefined();
  });

  test('Tab on the last cell adds a row; Shift + Tab on the first stays', () => {
    const { editor, click, type, areaKey, tableOf } = mount();
    editor.setTool('table', { rows: 1, columns: 2 });
    click(200, 100);
    areaKey('Tab', { shiftKey: true });
    type('a');
    areaKey('Tab');
    type('b');
    areaKey('Tab');
    expect(tableOf()?.cells).toEqual([
      ['a', 'b'],
      ['', ''],
    ]);
    type('c');
    areaKey('Escape');
    expect(tableOf()?.cells[1]).toEqual(['c', '']);
    // The new row and what was typed in it are one step.
    editor.undo();
    expect(tableOf()?.cells).toEqual([['a', 'b']]);
  });

  test('double-click types into the cell under the pointer; Enter into the first cell', () => {
    const t = table('t', 100, 100, 2);
    const { editor, doubleClick, area, type, areaKey, svg, tableOf } = mount([t]);
    // Cell (2, 1): x 220..300, y 100 + 2 × 42 ..
    doubleClick(250, 100 + 2 * ROW + 10);
    expect(area()?.value).toBe('int');
    // Only that cell's text is hidden while it is typed in.
    const node = svg.find('data-id', 't')[0] as FakeElement;
    expect(node.getAttribute('data-editing')).toBe('2:1');
    expect(node.find('data-part', '2:1')[0]?.getAttribute('visibility')).toBe('hidden');
    expect(node.find('data-part', '1:1')[0]?.getAttribute('visibility')).toBeNull();
    type('bigint');
    areaKey('Escape');
    expect(tableOf('t')?.cells[2]).toEqual(['col1', 'bigint']);
    expect(editor.getSelection()).toEqual(['t']);
    expect(editor.editText('t')).toBe(false); // not a text box
    expect(editor.editTableCell('t', 1, 0)).toBe(true);
    expect(area()?.value).toBe('col0');
  });

  test('a selected table’s column border drags its width, as one undo step; Esc puts it back', () => {
    const t = table('t', 100, 100, 2);
    const { editor, click, drag, pointer, tableOf } = mount([t]);
    click(150, 120); // select
    expect(editor.getSelection()).toEqual(['t']);
    drag([220, 130], [260, 130]);
    expect(tableOf('t')).toMatchObject({ x: 100, colWidths: [160, 80] });
    editor.undo();
    expect(tableOf('t')?.colWidths).toEqual([120, 80]);

    pointer('pointerdown', 220, 130);
    pointer('pointermove', 150, 130);
    expect(tableOf('t')?.colWidths).toEqual([50, 80]);
    pointer('pointercancel', 150, 130);
    expect(tableOf('t')?.colWidths).toEqual([120, 80]);
    expect(editor.undo()).toBe(false);
  });

  test('the border is not taken when the table is not selected: the press selects and moves', () => {
    const { editor, drag, tableOf } = mount([table('t', 100, 100, 2)]);
    drag([220, 130], [260, 130]);
    expect(editor.getSelection()).toEqual(['t']);
    expect(tableOf('t')).toMatchObject({ x: 140, colWidths: [120, 80] });
  });
});

describe('the editor’s table commands', () => {
  test('each is one undo step and reports whether the table changed', () => {
    const { editor, tableOf } = mount([table('t', 0, 0, 1), tied('a', 't', 1)]);
    expect(editor.insertTableRow('t', 1)).toBe(true);
    expect(editor.insertTableColumn('t')).toBe(true);
    expect(editor.setTableColumnWidth('t', 0, 200)).toBe(true);
    expect(editor.setTableColumnWidth('t', 0, 200)).toBe(false); // already
    expect(editor.setTableHeader('t', { header: false })).toBe(true);
    expect(editor.setTableCell('t', 0, 2, 'Notes')).toBe(true);
    expect(editor.deleteTableColumn('t', 1)).toBe(true);
    expect(editor.equalizeTableColumns('t')).toBe(true);
    expect(editor.deleteTableRow('t', 0)).toBe(true);
    expect(editor.deleteTableRow('missing', 0)).toBe(false);
    const line = editor.getDocument().elements.find((el) => el.id === 'a') as ShapeElement;
    expect(line.startBinding).toEqual({ elementId: 't', row: 1 });

    for (let i = 0; i < 8; i++) expect(editor.undo()).toBe(true);
    expect(editor.undo()).toBe(false);
    expect(tableOf('t')).toEqual(table('t', 0, 0, 1));
  });

  test('a command on the table being typed in ends the typing first', () => {
    const { editor, area, type, tableOf } = mount([table('t', 0, 0, 1)]);
    editor.editTableCell('t', 1, 0);
    type('first');
    expect(editor.insertTableRow('t', 0)).toBe(true);
    expect(area()?.hidden).toBe(true);
    expect(tableOf('t')?.cells.map((r) => r[0])).toEqual(['', 'Name', 'first']);
  });

  test('a locked table can’t be typed in or changed', () => {
    const { editor } = mount([{ ...table('t', 0, 0, 1), locked: true }]);
    expect(editor.editTableCell('t', 0, 0)).toBe(false);
    expect(editor.insertTableRow('t')).toBe(false);
  });
});
