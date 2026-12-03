import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createEditor,
  type Document,
  type Editor,
  FREE_LAYOUT_GAP,
  paperSize,
  type Sheet,
  sheetOrigins,
  sheetSize,
  validateDocument,
} from '../src';
import { fakeContainer } from './fake-dom';
import { rect } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function editor(document?: unknown): Editor {
  return createEditor(fakeContainer().container, { document });
}

const sheets = (ed: Editor) => ed.getDocument().sheets;
const byId = (ed: Editor, id: string) => sheets(ed).find((s) => s.id === id) as Sheet;
const names = (ed: Editor) => sheets(ed).map((s) => s.name);
const valid = (ed: Editor) => validateDocument(structuredClone(ed.getDocument()));

describe('paper sizes', () => {
  test('match the spec table at 96 px per inch', () => {
    const table = {
      a3: [1123, 1587],
      a4: [794, 1123],
      a5: [559, 794],
      b5: [665, 945],
      letter: [816, 1056],
      legal: [816, 1344],
      folio: [813, 1247],
      square: [794, 794],
    } as const;
    for (const [size, [width, height]] of Object.entries(table)) {
      expect(paperSize(size as keyof typeof table)).toEqual({ width, height });
      expect(paperSize(size as keyof typeof table, 'landscape')).toEqual({
        width: height,
        height: width,
      });
    }
  });

  test('take names as people write them and refuse unknown ones', () => {
    expect(paperSize('A4')).toEqual(paperSize('a4'));
    expect(paperSize('Letter', 'landscape')).toEqual({ width: 1056, height: 816 });
    expect(() => paperSize('A9' as 'a4')).toThrow(RangeError);
  });

  test('a sheet without size fields gets them from its width and height', () => {
    const base = { width: 1123, height: 794 } as Sheet;
    expect(sheetSize(base)).toEqual({ size: 'a4', orientation: 'landscape' });
    expect(sheetSize({ ...base, width: 1124 })).toEqual({ size: 'a4', orientation: 'landscape' });
    expect(sheetSize({ ...base, width: 500, height: 600 })).toEqual({
      size: 'custom',
      orientation: 'portrait',
    });
    expect(sheetSize({ ...base, size: 'legal', orientation: 'portrait' })).toEqual({
      size: 'legal',
      orientation: 'portrait',
    });
  });
});

describe('adding pages', () => {
  test('the first page is a blank A4 at the origin, named Page 1', () => {
    const ed = editor();
    const id = ed.addSheet();
    expect(ed.getDocument().sheets).toEqual([
      {
        id,
        name: 'Page 1',
        x: 0,
        y: 0,
        width: 794,
        height: 1123,
        size: 'a4',
        orientation: 'portrait',
        paper: { color: '#fffdf9', template: 'blank', spacing: 24, lineColor: '#e2e5ee' },
        order: 0,
      },
    ]);
    expect(id).toMatch(/^sh_/);
  });

  test('the spec example: a grid A4 page', () => {
    const ed = editor();
    const id = ed.addSheet({ template: 'grid', size: 'A4' });
    expect(byId(ed, id)).toMatchObject({
      size: 'a4',
      paper: { template: 'grid', spacing: 24, lineColor: '#e2e5ee' },
    });
    const lined = ed.addSheet({ template: 'lined' });
    expect(byId(ed, lined).paper).toMatchObject({ spacing: 32, lineColor: '#d6e0ef' });
  });

  test('a new page goes last, right of the row, and copies the last page', () => {
    const ed = editor();
    const a = ed.addSheet({ template: 'dot', size: 'a5', orientation: 'landscape' });
    ed.setSheetPaper(a, { color: '#fdf6e7', spacing: 20 });
    const b = ed.addSheet();
    expect(byId(ed, b)).toMatchObject({
      name: 'Page 2',
      x: 794 + FREE_LAYOUT_GAP,
      y: 0,
      width: 794,
      height: 559,
      size: 'a5',
      orientation: 'landscape',
      paper: { color: '#fdf6e7', template: 'dot', spacing: 20 },
      order: 1,
    });
    const c = ed.addSheet({ like: a, template: 'grid', size: 'square', orientation: 'landscape' });
    expect(byId(ed, c)).toMatchObject({
      x: 2 * (794 + FREE_LAYOUT_GAP),
      size: 'square',
      orientation: 'portrait',
      paper: { color: '#fdf6e7', template: 'grid', spacing: 24 },
      order: 2,
    });
    expect(names(ed)).toEqual(['Page 1', 'Page 2', 'Page 3']);
    valid(ed);
  });

  test('a page can be placed, named, or start as a cover', () => {
    const ed = editor();
    ed.addSheet({ x: 0, y: 2000 });
    const id = ed.addSheet({ name: 'Front', template: 'cover', x: -900, y: 0 });
    expect(byId(ed, id)).toMatchObject({
      name: 'Front',
      x: -900,
      y: 0,
      cover: { pattern: 'linen' },
    });
    // A cover is not copied to the next page.
    expect(byId(ed, ed.addSheet()).paper.template).toBe('blank');
    valid(ed);
  });

  test('every add is one undo step', () => {
    const ed = editor();
    ed.addSheet();
    ed.addSheet();
    expect(ed.undo()).toBe(true);
    expect(names(ed)).toEqual(['Page 1']);
    expect(ed.redo()).toBe(true);
    expect(names(ed)).toEqual(['Page 1', 'Page 2']);
  });

  test('removing a page takes its blocks and renumbers the order', () => {
    const ed = editor();
    const [a, b, c] = [ed.addSheet(), ed.addSheet(), ed.addSheet()];
    const doc = structuredClone(ed.getDocument()) as Document;
    doc.elements = [{ ...rect('r', 10, 10), parentId: b }];
    ed.load(doc);
    expect(ed.removeSheet(b)).toBe(true);
    expect(ed.getDocument().elements).toEqual([]);
    expect(sheets(ed).map((s) => [s.id, s.order])).toEqual([
      [a, 0],
      [c, 1],
    ]);
    expect(ed.removeSheet('nope')).toBe(false);
  });
});

describe('reordering pages', () => {
  test('a single row is laid out again with a fixed gap', () => {
    const ed = editor();
    const a = ed.addSheet();
    const b = ed.addSheet({ size: 'a3' });
    const c = ed.addSheet({ size: 'a5' });
    expect(ed.reorderSheet(c, 0)).toBe(true);
    expect(sheets(ed).map((s) => [s.id, s.x, s.order])).toEqual([
      [c, 0, 0],
      [a, 559 + FREE_LAYOUT_GAP, 1],
      [b, 559 + 794 + 2 * FREE_LAYOUT_GAP, 2],
    ]);
    valid(ed);
  });

  test('scattered pages trade places', () => {
    const ed = editor();
    const a = ed.addSheet({ x: 0, y: 0 });
    const b = ed.addSheet({ x: 1000, y: 0 });
    const c = ed.addSheet({ x: 0, y: 1500 });
    ed.reorderSheet(a, 2);
    expect(sheets(ed).map((s) => [s.id, s.x, s.y])).toEqual([
      [b, 0, 0],
      [c, 1000, 0],
      [a, 0, 1500],
    ]);
  });

  test('in notebook layout only the order changes', () => {
    const ed = editor();
    const a = ed.addSheet();
    const b = ed.addSheet();
    ed.setLayoutMode('notebook');
    ed.reorderSheet(b, 0);
    expect(sheets(ed).map((s) => [s.id, s.x, s.order])).toEqual([
      [b, 794 + FREE_LAYOUT_GAP, 0],
      [a, 0, 1],
    ]);
  });

  test('an index past either end is clamped; staying put changes nothing', () => {
    const ed = editor();
    const a = ed.addSheet();
    const b = ed.addSheet();
    expect(ed.reorderSheet(a, 99)).toBe(true);
    expect(sheets(ed).map((s) => s.id)).toEqual([b, a]);
    expect(ed.reorderSheet(a, 1)).toBe(false);
    expect(ed.reorderSheet(a, -5)).toBe(true);
    expect(sheets(ed).map((s) => s.id)).toEqual([a, b]);
    expect(ed.reorderSheet('nope', 0)).toBe(false);
  });

  test('a reorder is one undo step', () => {
    const ed = editor();
    const a = ed.addSheet();
    const b = ed.addSheet();
    const before = ed.getDocument().sheets;
    ed.reorderSheet(b, 0);
    expect(sheets(ed).map((s) => s.id)).toEqual([b, a]);
    ed.undo();
    expect(ed.getDocument().sheets).toBe(before);
  });
});

describe('page size and paper', () => {
  test('turning a page moves the pages right of it in the same row only', () => {
    const ed = editor();
    const a = ed.addSheet();
    const b = ed.addSheet();
    const below = ed.addSheet({ x: 900, y: 2000 });
    expect(ed.setSheetSize(a, { orientation: 'landscape' })).toBe(true);
    expect(byId(ed, a)).toMatchObject({ width: 1123, height: 794, orientation: 'landscape' });
    expect(byId(ed, b).x).toBe(1123 + FREE_LAYOUT_GAP);
    expect(byId(ed, below).x).toBe(900);
    ed.undo();
    expect(byId(ed, a).width).toBe(794);
    expect(byId(ed, b).x).toBe(794 + FREE_LAYOUT_GAP);
  });

  test('a new size keeps the orientation; square is always portrait', () => {
    const ed = editor();
    const a = ed.addSheet({ orientation: 'landscape' });
    ed.setSheetSize(a, { size: 'Letter' });
    expect(byId(ed, a)).toMatchObject({ size: 'letter', width: 1056, height: 816 });
    ed.setSheetSize(a, { size: 'square' });
    expect(byId(ed, a)).toMatchObject({ size: 'square', orientation: 'portrait', width: 794 });
    expect(ed.setSheetSize(a, { size: 'square' })).toBe(false);
    expect(ed.setSheetSize('nope', { size: 'a4' })).toBe(false);
  });

  test('a custom page can only be turned', () => {
    const ed = editor();
    const id = ed.addSheet();
    const doc = structuredClone(ed.getDocument()) as Document;
    Object.assign(doc.sheets[0] as Sheet, { width: 500, height: 700, size: 'custom' });
    ed.load(doc);
    ed.setSheetSize(id, { orientation: 'landscape' });
    expect(byId(ed, id)).toMatchObject({ width: 700, height: 500, size: 'custom' });
  });

  test('a new template brings its spacing unless one is given', () => {
    const ed = editor();
    const id = ed.addSheet({ template: 'grid' });
    ed.setSheetPaper(id, { template: 'lined' });
    expect(byId(ed, id).paper).toEqual({
      color: '#fffdf9',
      template: 'lined',
      spacing: 32,
      lineColor: '#d6e0ef',
    });
    ed.setSheetPaper(id, { template: 'dot', spacing: 18 });
    expect(byId(ed, id).paper).toMatchObject({
      template: 'dot',
      spacing: 18,
      lineColor: '#e2e5ee',
    });
    ed.setSheetPaper(id, { lineColor: '#ff0000' });
    expect(byId(ed, id).paper).toMatchObject({
      template: 'dot',
      spacing: 18,
      lineColor: '#ff0000',
    });
    expect(ed.setSheetPaper(id, { lineColor: '#ff0000' })).toBe(false);
  });
});

describe('canvas and layout', () => {
  test('canvas template and colour; null follows the theme', () => {
    const ed = editor();
    expect(ed.getDocument().canvas).toEqual({ color: null, template: 'grid' });
    expect(ed.setCanvas({ template: 'dot', color: '#2a2738' })).toBe(true);
    expect(ed.getDocument().canvas).toEqual({ color: '#2a2738', template: 'dot' });
    expect(ed.setCanvas({ color: null })).toBe(true);
    expect(ed.getDocument().canvas).toEqual({ color: null, template: 'dot' });
    expect(ed.setCanvas({ template: 'dot' })).toBe(false);
    ed.undo();
    expect(ed.getDocument().canvas.color).toBe('#2a2738');
  });

  test('notebook layout stacks pages by order, centred, notebookGap apart', () => {
    const ed = editor();
    const a = ed.addSheet();
    const b = ed.addSheet({ size: 'a3', x: 5000, y: 5000 });
    const c = ed.addSheet({ size: 'a4', orientation: 'landscape' });
    expect(sheetOrigins(ed.getDocument()).get(b)).toEqual({ x: 5000, y: 5000 });
    expect(ed.setLayoutMode('notebook')).toBe(true);
    ed.reorderSheet(c, 0);
    const at = sheetOrigins(ed.getDocument());
    const gap = ed.getDocument().layout.notebookGap;
    expect(at.get(c)).toEqual({ x: 0, y: 0 });
    expect(at.get(a)).toEqual({ x: (1123 - 794) / 2, y: 794 + gap });
    expect(at.get(b)).toEqual({ x: 0, y: 794 + 1123 + 2 * gap });
    // Free positions are kept for going back.
    expect(byId(ed, b)).toMatchObject({ x: 5000, y: 5000 });
    expect(ed.setLayoutMode('notebook')).toBe(false);
    ed.undo();
    expect(ed.getDocument().layout.mode).toBe('notebook');
    ed.undo();
    expect(ed.getDocument().layout.mode).toBe('free');
  });
});
