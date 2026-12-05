import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createEditor,
  createEmptyDocument,
  type Document,
  documentOutline,
  type Element,
  type Sheet,
  validateDocument,
} from '../src';
import { fakeContainer } from './fake-dom';
import { note, textBox, todo } from './fixtures';

function sheet(id: string, name: string, order: number): Sheet {
  return {
    id,
    name,
    x: order * 900,
    y: 0,
    width: 794,
    height: 1123,
    paper: { color: '#fffdf9', template: 'blank', spacing: 24, lineColor: '#e2e5ee' },
    order,
  };
}

const on = <T extends Element>(el: T, parentId: string | null): T => ({ ...el, parentId });

describe('documentOutline', () => {
  test('lists the headings of text and notes per page, in page order, top to bottom', () => {
    const doc: Document = {
      ...createEmptyDocument('Outline'),
      sheets: [sheet('b', 'Second', 1), sheet('a', 'First', 0), sheet('c', 'Empty', 2)],
      elements: [
        on(textBox('lower', 0, 400, '## Methods\nplain text\n#### **Detail**'), 'a'),
        on(textBox('upper', 0, 50, '# Introduction'), 'a'),
        on(note('n', 0, 0, '### On a note\n# '), 'b'),
        on(todo('d', 0, 0, 'Not a heading', [['# nor this', false]]), 'b'),
        textBox('loose', 0, 0, '## Loose heading'),
      ],
    };
    expect(documentOutline(doc)).toEqual([
      {
        sheetId: 'a',
        name: 'First',
        headings: [
          { elementId: 'upper', level: 1, text: 'Introduction', block: 0 },
          { elementId: 'lower', level: 2, text: 'Methods', block: 0 },
          { elementId: 'lower', level: 4, text: 'Detail', block: 2 },
        ],
      },
      {
        sheetId: 'b',
        name: 'Second',
        headings: [{ elementId: 'n', level: 3, text: 'On a note', block: 0 }],
      },
      { sheetId: 'c', name: 'Empty', headings: [] },
      {
        sheetId: null,
        name: '',
        headings: [{ elementId: 'loose', level: 2, text: 'Loose heading', block: 0 }],
      },
    ]);
  });

  test('the canvas gets no entry without headings', () => {
    const doc: Document = {
      ...createEmptyDocument('Outline'),
      sheets: [sheet('a', 'Only', 0)],
      elements: [textBox('loose', 0, 0, 'just words')],
    };
    expect(documentOutline(doc)).toEqual([{ sheetId: 'a', name: 'Only', headings: [] }]);
  });
});

describe('cover', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('addCover adds a cover as the first page, once, in one undo step', () => {
    const ed = createEditor(fakeContainer().container);
    const a = ed.addSheet({ size: 'a5', orientation: 'landscape' });
    const b = ed.addSheet();
    const before = ed.getDocument();
    const cover = ed.addCover() as string;
    expect(cover).toBeTruthy();
    const doc = ed.getDocument();
    expect(doc.sheets.map((s) => s.id)).toEqual([cover, a, b]);
    expect(doc.sheets[0]).toMatchObject({
      name: 'Cover',
      size: 'a5',
      orientation: 'landscape',
      order: 0,
      paper: { template: 'cover' },
      cover: { color: '#2f4a6d', pattern: 'linen' },
    });
    expect(() => validateDocument(structuredClone(doc))).not.toThrow();
    expect(ed.addCover()).toBeNull();
    ed.undo();
    expect(ed.getDocument().sheets).toBe(before.sheets);
  });

  test('a cover stays the first page', () => {
    const ed = createEditor(fakeContainer().container);
    const a = ed.addSheet();
    const b = ed.addSheet();
    const cover = ed.addCover() as string;
    expect(ed.reorderSheet(cover, 2)).toBe(false);
    expect(ed.reorderSheet(b, 0)).toBe(true);
    expect(ed.getDocument().sheets.map((s) => s.id)).toEqual([cover, b, a]);
  });

  test('an empty document gets an A4 cover', () => {
    const ed = createEditor(fakeContainer().container);
    ed.addCover();
    expect(ed.getDocument().sheets[0]).toMatchObject({ size: 'a4', orientation: 'portrait' });
  });
});
