// Moving table rows and columns (#216): the commands (cells, widths, the header rule, the lines on
// rows, locked tables), the editor API (one undo step, the active cell follows) and Alt + arrow.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  canMoveTableColumn,
  canMoveTableRow,
  createEditor,
  type Document,
  type Element,
  type ShapeElement,
  type TableElement,
} from '../src';
import { createDocumentStore, type Draft } from '../src/store';
import { moveColumn, movedIndex, moveRow } from '../src/table/move';
import { type FakeElement, fakeContainer } from './fake-dom';
import { line, table } from './fixtures';

function docWith(elements: Element[]): Document {
  return {
    schemaVersion: 2,
    id: 'doc_move',
    title: 'Move',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
  };
}

// A table with a header and body rows a, b, c; columns 120, 80 and 60 px wide.
function abc(): TableElement {
  return {
    ...table('t', 0, 0),
    cells: [
      ['Name', 'Type', 'Note'],
      ['a', 'int', 'x'],
      ['b', 'text', 'y'],
      ['c', 'bool', 'z'],
    ],
    colWidths: [120, 80, 60],
  };
}

/** A line from row `startRow` of `t` to row `endRow`. */
function tied(id: string, startRow: number, endRow: number): ShapeElement {
  return {
    ...line(id, 0, 0, 10, 10),
    startBinding: { elementId: 't', row: startRow },
    endBinding: { elementId: 't', row: endRow },
  };
}

function apply(elements: Element[], command: (draft: Draft) => boolean) {
  const store = createDocumentStore(docWith(elements));
  let result = false;
  store.change((draft) => {
    result = command(draft);
  });
  const doc = store.document;
  const byId = (id: string) => doc.elements.find((el) => el.id === id) as Element;
  return { result, t: byId('t') as TableElement, byId };
}

describe('movedIndex', () => {
  test('the moved item lands at `to`; the ones between close up', () => {
    expect([0, 1, 2, 3, 4].map((i) => movedIndex(i, 1, 3))).toEqual([0, 3, 1, 2, 4]);
    expect([0, 1, 2, 3, 4].map((i) => movedIndex(i, 3, 1))).toEqual([0, 2, 3, 1, 4]);
  });
});

describe('moveRow and moveColumn', () => {
  test('a row moves with its cells; the rows between close up', () => {
    const { result, t } = apply([abc()], (d) => moveRow(d, 't', 3, 1));
    expect(result).toBe(true);
    expect(t.cells.map((r) => r[0])).toEqual(['Name', 'c', 'a', 'b']);
    expect(t.cells[1]).toEqual(['c', 'bool', 'z']);
  });

  test('the header row never moves, and nothing moves above it', () => {
    const t = abc();
    expect(canMoveTableRow(t, 0, 1)).toBe(false);
    expect(canMoveTableRow(t, 1, 0)).toBe(false);
    expect(canMoveTableRow(t, 1, 2)).toBe(true);
    expect(apply([t], (d) => moveRow(d, 't', 1, 0)).result).toBe(false);
    // Without a header, row 0 is a row like the others.
    const plain = { ...abc(), header: false };
    expect(canMoveTableRow(plain, 0, 1)).toBe(true);
    expect(apply([plain], (d) => moveRow(d, 't', 1, 0)).t.cells.map((r) => r[0])).toEqual([
      'a',
      'Name',
      'b',
      'c',
    ]);
  });

  test('only moves inside the table, to another place', () => {
    const t = abc();
    expect(canMoveTableRow(t, 3, 4)).toBe(false);
    expect(canMoveTableRow(t, 2, 2)).toBe(false);
    expect(canMoveTableColumn(t, 0, -1)).toBe(false);
    expect(canMoveTableColumn(t, 2, 3)).toBe(false);
    expect(canMoveTableColumn(t, 0, 2)).toBe(true);
  });

  test('lines on rows stay on their rows', () => {
    const { byId } = apply([abc(), tied('a', 1, 3), tied('b', 2, 2)], (d) => moveRow(d, 't', 1, 3));
    // Row a (1) is now row 3; c (3) moved up to 2; b (2) up to 1.
    expect(byId('a')).toMatchObject({
      startBinding: { elementId: 't', row: 3 },
      endBinding: { elementId: 't', row: 2 },
    });
    expect(byId('b')).toMatchObject({ startBinding: { row: 1 }, endBinding: { row: 1 } });
  });

  test('a column moves with its cells and width', () => {
    const { result, t } = apply([abc()], (d) => moveColumn(d, 't', 0, 2));
    expect(result).toBe(true);
    expect(t.colWidths).toEqual([80, 60, 120]);
    expect(t.cells[0]).toEqual(['Type', 'Note', 'Name']);
    expect(t.cells[3]).toEqual(['bool', 'z', 'c']);
  });

  test('a short row is filled out before its column moves', () => {
    const t = abc();
    t.cells[2] = ['b'];
    expect(apply([t], (d) => moveColumn(d, 't', 0, 1)).t.cells[2]).toEqual(['', 'b', '']);
  });

  test('a locked table is left alone', () => {
    const locked = { ...abc(), locked: true };
    expect(apply([locked], (d) => moveRow(d, 't', 1, 2)).result).toBe(false);
    expect(apply([locked], (d) => moveColumn(d, 't', 0, 1)).result).toBe(false);
  });
});

describe('through the editor', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function mount(elements: Element[]) {
    const { container, root } = fakeContainer();
    const editor = createEditor(container, { document: docWith(elements) });
    const svg = root.children[0] as FakeElement;
    const key = (k: string, extra: Record<string, unknown> = {}) => {
      const event = {
        type: 'keydown',
        key: k,
        shiftKey: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        repeat: false,
        defaultPrevented: false,
        composedPath: () => [svg],
        preventDefault() {
          this.defaultPrevented = true;
        },
        ...extra,
      };
      root.dispatch(event);
      return event;
    };
    const tableOf = () => editor.getDocument().elements.find((el) => el.id === 't') as TableElement;
    return { editor, key, tableOf };
  }

  test('one undo step; the active cell moves with its row or column', () => {
    const { editor, tableOf } = mount([abc()]);
    editor.setActiveTableCell('t', 1, 0);
    expect(editor.moveTableRow('t', 1, 2)).toBe(true);
    expect(tableOf().cells.map((r) => r[0])).toEqual(['Name', 'b', 'a', 'c']);
    expect(editor.getActiveTableCell()).toMatchObject({ row: 2, col: 0 });
    expect(editor.moveTableColumn('t', 0, 1)).toBe(true);
    expect(tableOf().cells[2]).toEqual(['int', 'a', 'x']);
    expect(editor.getActiveTableCell()).toMatchObject({ row: 2, col: 1 });
    editor.undo();
    editor.undo();
    expect(tableOf().cells).toEqual(abc().cells);
    // Another row moving past it shifts the active cell too.
    editor.setActiveTableCell('t', 2, 0);
    editor.moveTableRow('t', 1, 3);
    expect(editor.getActiveTableCell()).toMatchObject({ row: 1, col: 0 });
    expect(editor.moveTableRow('t', 0, 1)).toBe(false);
  });

  test('Alt + arrow moves the active cell’s row or column; without one it does nothing', () => {
    const { editor, key, tableOf } = mount([abc()]);
    editor.setSelection(['t']);
    expect(key('ArrowDown', { altKey: true }).defaultPrevented).toBe(false);
    expect(tableOf().cells).toEqual(abc().cells);
    editor.setActiveTableCell('t', 1, 0);
    key('ArrowDown', { altKey: true });
    expect(tableOf().cells.map((r) => r[0])).toEqual(['Name', 'b', 'a', 'c']);
    key('ArrowRight', { altKey: true });
    expect(tableOf().cells[0]).toEqual(['Type', 'Name', 'Note']);
    expect(editor.getActiveTableCell()).toMatchObject({ row: 2, col: 1 });
    // At the top of the body (under the header) the key is still taken, so it never goes back a
    // page, but nothing moves.
    editor.setActiveTableCell('t', 1, 0);
    const before = structuredClone(tableOf().cells);
    expect(key('ArrowUp', { altKey: true }).defaultPrevented).toBe(true);
    expect(tableOf().cells).toEqual(before);
  });
});
