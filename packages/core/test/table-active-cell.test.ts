// The active table cell (#143): a click picks it, arrows move it, Enter types into it, it is view
// state (no undo step), and deleting its row or column keeps it in the table.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createEditor,
  type Document,
  type Element,
  type ShapeElement,
  type TableCell,
  type TableElement,
} from '../src';
import { createDocumentStore } from '../src/store';
import { ActiveCell } from '../src/table/active-cell';
import { type FakeElement, fakeContainer } from './fake-dom';
import { line, rect, table } from './fixtures';

// The fixture's rows are 42 px high (see table.test.ts); its columns 120 and 80 px wide.
const ROW = 42;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function docWith(elements: Element[]): Document {
  return {
    schemaVersion: 2,
    id: 'doc_cell',
    title: 'Cells',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
  };
}

// Screen = world at zoom 1.
function mount(elements: Element[]) {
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
  const pointer = (type: string, x: number, y: number, extra: Record<string, unknown> = {}) =>
    svg.dispatch({
      type,
      clientX: x,
      clientY: y,
      pointerId: 1,
      ...mods,
      preventDefault() {},
      ...extra,
    });
  const click = (x: number, y: number, extra: Record<string, unknown> = {}) => {
    pointer('pointerdown', x, y, extra);
    pointer('pointerup', x, y, extra);
  };
  const key = (k: string, extra: Record<string, unknown> = {}) =>
    root.dispatch({
      type: 'keydown',
      key: k,
      ...mods,
      repeat: false,
      defaultPrevented: false,
      composedPath: () => [svg],
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...extra,
    });
  const area = () =>
    root.children.find((el) => el.tagName === 'textarea') as
      | (FakeElement & { value: string; hidden: boolean })
      | undefined;
  const tableOf = (id: string) =>
    editor.getDocument().elements.find((el) => el.id === id) as TableElement | undefined;
  const frame = () => vi.advanceTimersByTime(20);
  const highlight = () => {
    frame();
    const layer = svg.find('data-layer', 'overlay')[0] as FakeElement;
    return layer.find('data-active-cell')[0]?.getAttribute('data-active-cell') ?? undefined;
  };
  return { editor, svg, pointer, click, key, area, tableOf, highlight };
}

// Inside cell `row`, `col` of the fixture table at 100, 100.
const at = (row: number, col: number): [number, number] => [
  100 + (col === 0 ? 60 : 160),
  100 + row * ROW + ROW / 2,
];

describe('ActiveCell', () => {
  const store = createDocumentStore(docWith([table('t', 0, 0), rect('r', 300, 0)]));
  const doc = store.document;

  test('set checks the table and the cell; events fire on a change only', () => {
    const cell = new ActiveCell();
    const seen: (TableCell | null)[] = [];
    cell.on((c) => seen.push(c));
    expect(cell.set(doc, 't', { row: 2, col: 1 })).toBe(true);
    expect(cell.set(doc, 't', { row: 2, col: 1 })).toBe(false);
    expect(cell.set(doc, 't', { row: 3, col: 0 })).toBe(true); // past the end: cleared
    expect(cell.cell).toBeNull();
    cell.set(doc, 'r', { row: 0, col: 0 }); // not a table
    expect(seen).toEqual([{ id: 't', row: 2, col: 1 }, null]);
  });

  test('move stops at the edges; without a cell it does nothing', () => {
    const cell = new ActiveCell();
    expect(cell.move(doc, 1, 0)).toBe(false);
    cell.set(doc, 't', { row: 0, col: 0 });
    cell.move(doc, -1, -1);
    expect(cell.cell).toEqual({ id: 't', row: 0, col: 0 });
    cell.move(doc, 5, 5);
    expect(cell.cell).toEqual({ id: 't', row: 2, col: 1 });
  });

  test('prune: another selection clears it, a smaller table moves it in', () => {
    const cell = new ActiveCell();
    cell.set(doc, 't', { row: 2, col: 1 });
    const smaller = createDocumentStore(docWith([{ ...table('t', 0, 0, 1), colWidths: [120] }]));
    cell.prune(smaller.document, ['t']);
    expect(cell.cell).toEqual({ id: 't', row: 1, col: 0 });
    cell.prune(doc, ['t', 'r']);
    expect(cell.cell).toBeNull();
  });

  test('inserted: a row or column before the cell moves it along, one after leaves it', () => {
    const cell = new ActiveCell();
    cell.set(doc, 't', { row: 1, col: 0 });
    // The insert itself changed the table first: a row and a column more.
    const grown = createDocumentStore(
      docWith([{ ...table('t', 0, 0, 3), colWidths: [120, 80, 140] }]),
    ).document;
    cell.inserted(grown, 't', 'row', 1); // above the cell
    expect(cell.cell).toEqual({ id: 't', row: 2, col: 0 });
    cell.inserted(grown, 't', 'row', 3); // below it
    expect(cell.cell).toEqual({ id: 't', row: 2, col: 0 });
    cell.inserted(grown, 't', 'col', 0); // left of it
    expect(cell.cell).toEqual({ id: 't', row: 2, col: 1 });
    cell.inserted(grown, 't', 'col', 2); // right of it
    expect(cell.cell).toEqual({ id: 't', row: 2, col: 1 });
    cell.inserted(grown, 'other', 'row', 0); // another table
    expect(cell.cell).toEqual({ id: 't', row: 2, col: 1 });
  });

  test('typing in a cell part makes it active; other parts leave it', () => {
    const cell = new ActiveCell();
    cell.typing(doc, 't', '1:1');
    expect(cell.cell).toEqual({ id: 't', row: 1, col: 1 });
    cell.typing(doc, 't', undefined);
    cell.typing(doc, 'r', '0:0');
    expect(cell.cell).toEqual({ id: 't', row: 1, col: 1 });
  });
});

describe('the active cell in the editor', () => {
  test('a click on a cell selects the table and makes that cell active, drawn in the overlay', () => {
    const { editor, click, highlight } = mount([table('t', 100, 100)]);
    const events: (TableCell | null)[] = [];
    editor.on('tablecellchange', (c) => events.push(c));
    click(...at(1, 1));
    expect(editor.getSelection()).toEqual(['t']);
    expect(editor.getActiveTableCell()).toEqual({ id: 't', row: 1, col: 1 });
    expect(highlight()).toBe('1:1');
    click(...at(2, 0));
    expect(editor.getActiveTableCell()).toEqual({ id: 't', row: 2, col: 0 });
    // Empty canvas: the selection and the cell go.
    click(600, 500);
    expect(editor.getActiveTableCell()).toBeNull();
    expect(highlight()).toBeUndefined();
    expect(events).toEqual([{ id: 't', row: 1, col: 1 }, { id: 't', row: 2, col: 0 }, null]);
    // View state: nothing to undo.
    expect(editor.canUndo()).toBe(false);
  });

  test('Shift + click adds to the selection and the cell goes', () => {
    const { editor, click } = mount([table('t', 100, 100), rect('r', 500, 100)]);
    click(...at(1, 0));
    click(520, 120, { shiftKey: true });
    expect(editor.getSelection()).toEqual(['t', 'r']);
    expect(editor.getActiveTableCell()).toBeNull();
  });

  test('arrows move the cell, Shift + arrow still nudges, Esc lets go of the cell first', () => {
    const { editor, click, key, tableOf } = mount([table('t', 100, 100)]);
    click(...at(0, 0));
    key('ArrowDown');
    key('ArrowRight');
    key('ArrowRight'); // the last column: stays
    expect(editor.getActiveTableCell()).toEqual({ id: 't', row: 1, col: 1 });
    expect(tableOf('t')).toMatchObject({ x: 100, y: 100 });
    key('ArrowLeft', { shiftKey: true });
    expect(tableOf('t')).toMatchObject({ x: 90, y: 100 });
    key('Escape');
    expect(editor.getActiveTableCell()).toBeNull();
    expect(editor.getSelection()).toEqual(['t']);
    key('ArrowLeft'); // no cell: a nudge
    expect(tableOf('t')).toMatchObject({ x: 89 });
    key('Escape');
    expect(editor.getSelection()).toEqual([]);
  });

  test('Enter types into the active cell; Tab moves the cell along; the highlight hides meanwhile', () => {
    const { editor, click, key, area, highlight } = mount([table('t', 100, 100)]);
    click(...at(2, 1));
    key('Enter');
    expect(area()?.value).toBe('int');
    expect(highlight()).toBeUndefined();
    (area() as FakeElement).dispatch({
      type: 'keydown',
      key: 'Tab',
      shiftKey: true,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      isComposing: false,
      defaultPrevented: false,
      stopPropagation() {},
      preventDefault() {
        this.defaultPrevented = true;
      },
    });
    expect(editor.getActiveTableCell()).toEqual({ id: 't', row: 2, col: 0 });
    editor.focus();
    (area() as FakeElement).dispatch({
      type: 'keydown',
      key: 'Escape',
      shiftKey: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      isComposing: false,
      defaultPrevented: false,
      stopPropagation() {},
      preventDefault() {},
    });
    expect(area()?.hidden).toBe(true);
    expect(editor.getActiveTableCell()).toEqual({ id: 't', row: 2, col: 0 });
    expect(highlight()).toBe('2:0');
  });

  test('deleting the active row or column is one undo step; the cell stays in the table', () => {
    const tied: ShapeElement = {
      ...line('a', 0, 0, 10, 10),
      startBinding: { elementId: 't', row: 2 },
      endBinding: { elementId: 't', row: 1 },
    };
    const { editor, tableOf } = mount([table('t', 100, 100), tied]);
    expect(editor.setActiveTableCell('t', 2, 1)).toBe(true);
    expect(editor.getSelection()).toEqual(['t']);
    expect(editor.deleteTableRow('t', 2)).toBe(true);
    // The last row went: the cell moves up to the row now last.
    expect(editor.getActiveTableCell()).toEqual({ id: 't', row: 1, col: 1 });
    const a = editor.getDocument().elements.find((el) => el.id === 'a') as ShapeElement;
    expect(a.startBinding).toEqual({ elementId: 't' }); // let go of its row, still on the table
    expect(a.endBinding).toEqual({ elementId: 't', row: 1 });
    expect(editor.deleteTableColumn('t', 1)).toBe(true);
    expect(editor.getActiveTableCell()).toEqual({ id: 't', row: 1, col: 0 });
    expect(tableOf('t')?.colWidths).toEqual([120]);
    expect(editor.undo()).toBe(true);
    expect(editor.undo()).toBe(true);
    expect(editor.undo()).toBe(false);
    expect(tableOf('t')).toEqual(table('t', 100, 100));
  });

  test('inserting beside the active cell keeps it on its cell; each insert one undo step', () => {
    const tied: ShapeElement = {
      ...line('a', 0, 0, 10, 10),
      startBinding: { elementId: 't', row: 1 },
    };
    const { editor, tableOf } = mount([table('t', 100, 100), tied]);
    editor.setActiveTableCell('t', 1, 1);
    expect(editor.insertTableRow('t', 1)).toBe(true); // above
    expect(editor.getActiveTableCell()).toEqual({ id: 't', row: 2, col: 1 });
    expect(tableOf('t')?.cells[2]).toEqual(['col0', 'int']);
    const a = editor.getDocument().elements.find((el) => el.id === 'a') as ShapeElement;
    expect(a.startBinding).toEqual({ elementId: 't', row: 2 }); // the line kept its row
    expect(editor.insertTableRow('t', 3)).toBe(true); // below
    expect(editor.getActiveTableCell()).toEqual({ id: 't', row: 2, col: 1 });
    expect(editor.insertTableColumn('t', 1)).toBe(true); // left
    expect(editor.getActiveTableCell()).toEqual({ id: 't', row: 2, col: 2 });
    expect(tableOf('t')?.cells[2]).toEqual(['col0', '', 'int']);
    expect(editor.insertTableColumn('t', 3)).toBe(true); // right
    expect(editor.getActiveTableCell()).toEqual({ id: 't', row: 2, col: 2 });
    // Add row / Add column at the end leave the cell where it is.
    expect(editor.insertTableRow('t')).toBe(true);
    expect(editor.getActiveTableCell()).toEqual({ id: 't', row: 2, col: 2 });
    for (let i = 0; i < 5; i++) expect(editor.undo()).toBe(true);
    expect(editor.undo()).toBe(false);
    expect(tableOf('t')).toEqual(table('t', 100, 100));
  });

  test('setActiveTableCell refuses what is not there; null clears', () => {
    const { editor } = mount([table('t', 100, 100), rect('r', 500, 100)]);
    expect(editor.setActiveTableCell('r')).toBe(false);
    expect(editor.setActiveTableCell('t', 9, 0)).toBe(false);
    expect(editor.setActiveTableCell('t')).toBe(true);
    expect(editor.getActiveTableCell()).toEqual({ id: 't', row: 0, col: 0 });
    expect(editor.setActiveTableCell(null)).toBe(true);
    expect(editor.getActiveTableCell()).toBeNull();
  });

  test('deleting the table clears the cell', () => {
    const { editor, click, key } = mount([table('t', 100, 100)]);
    click(...at(1, 0));
    key('Delete');
    expect(editor.getActiveTableCell()).toBeNull();
    editor.undo();
    expect(editor.getActiveTableCell()).toBeNull();
  });
});
