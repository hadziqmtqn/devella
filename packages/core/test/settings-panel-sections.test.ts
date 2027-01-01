import { describe, expect, test } from 'vitest';
import {
  createEditor,
  createTranslator,
  type Document,
  type Editor,
  type Element,
  type Sheet,
  type TapeElement,
} from '../src';
import { nameButton } from '../src/ui/bubble/faces';
import type { BarButton, Face } from '../src/ui/bubble/model';
import type { PanelRow, PanelSection } from '../src/ui/settings-panel/model';
import { PaletteMemory } from '../src/ui/settings-panel/palette/memory';
import { panelSections } from '../src/ui/settings-panel/sections';
import { panelTarget } from '../src/ui/settings-panel/target';
import { fakeContainer } from './fake-dom';
import { line, marker, note, pen, rect, style, table, textBox, todo } from './fixtures';

/** Colour rows' memory without a browser, and no messages. */
const palette = () => ({ memory: new PaletteMemory(null), notify: () => {} });

const t = createTranslator();

const page: Sheet = {
  id: 'p1',
  name: 'Page 1',
  x: 0,
  y: 0,
  width: 794,
  height: 1123,
  paper: { color: '#fffdf9', template: 'blank', spacing: 28, lineColor: '#d8d4ea' },
  order: 0,
};

const tape = (id: string): TapeElement => ({
  id,
  type: 'tape',
  parentId: null,
  rotation: 0,
  z: 0,
  locked: false,
  x: 0,
  y: 0,
  color: '#f4b6c6',
  size: 26,
  pattern: 'plain',
  seed: 1,
  points: [
    [0, 0],
    [100, 0],
  ],
});

function docWith(elements: Element[], sheets: Sheet[] = []): Document {
  return {
    schemaVersion: 2,
    id: 'doc_panel',
    title: 'Panel',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets,
    elements,
    assets: {},
  };
}

function editorWith(elements: Element[], sheets: Sheet[] = []): Editor {
  const { container } = fakeContainer();
  return createEditor(container, { document: docWith(elements, sheets), toolbar: false });
}

// The sections the panel shows for the editor's state (`place`: a page or the canvas).
function sectionsOf(
  editor: Editor,
  place: { kind: 'canvas' } | { kind: 'page'; sheet: string } | null = null,
): PanelSection[] {
  const target = panelTarget({
    doc: editor.getDocument(),
    selection: editor.getSelection(),
    tool: editor.getTool(),
    place,
    pinned: false,
  });
  if (!target) throw new Error('no target');
  return panelSections(
    { editor, t, mac: false, chooseTheme: () => {}, changed: () => {}, ...palette() },
    target,
  );
}

function selected(elements: Element[], ids: string[], sheets: Sheet[] = []) {
  const editor = editorWith(elements, sheets);
  editor.setSelection(ids);
  return { editor, sections: sectionsOf(editor) };
}

// A tool's defaults; washi tape is not a toolbar tool id, so its target is given directly.
function withTool(tool: string) {
  const editor = editorWith([]);
  if (tool === 'washi') {
    const sections = panelSections(
      { editor, t, mac: false, chooseTheme: () => {}, changed: () => {}, ...palette() },
      { kind: 'tool', tool: 'washi' },
    );
    return { editor, sections };
  }
  editor.setTool(tool as never);
  return { editor, sections: sectionsOf(editor) };
}

const rowIds = (sections: PanelSection[]) => sections.flatMap((s) => s.rows.map((r) => r.id));
const rowOf = (sections: PanelSection[], id: string): PanelRow => {
  const row = sections.flatMap((s) => s.rows).find((r) => r.id === id);
  if (!row) throw new Error(`no row ${id}`);
  return row;
};
const entry = (sections: PanelSection[], id: string) => {
  for (const s of sections)
    for (const r of s.rows) for (const e of r.entries) if (e.id === id) return e;
  throw new Error(`no entry ${id}`);
};
const button = (sections: PanelSection[], id: string) => entry(sections, id) as BarButton;

const ids = (sections: PanelSection[], name: string) =>
  sections.find((s) => s.id === name)?.rows.map((r) => r.id) ?? [];
const get = (editor: Editor, id: string) => editor.getDocument().elements.find((e) => e.id === id);

describe('selection rows, in the prototype order', () => {
  test('a text box', () => {
    const { sections } = selected([textBox('t', 0, 0, 'hi')], ['t']);
    expect(ids(sections, 'block')).toEqual([
      'ink',
      'rotation',
      'font',
      'size',
      'handwriting',
      'align-text',
      'format',
      'list',
      'highlight',
    ]);
    expect(rowOf(sections, 'ink').label).toBe('Ink color');
    expect(rowOf(sections, 'ink').palette?.open).toBe(false);
    expect(ids(sections, 'arrange')).toEqual([]);
    expect(ids(sections, 'footer')).toEqual(['footer']);
  });

  test('a sticky note: Attached with and its colour', () => {
    const { editor, sections } = selected([note('n', 0, 0, 'hi')], ['n']);
    expect(ids(sections, 'block').slice(0, 3)).toEqual(['ink', 'attached', 'note-color']);
    button(sections, 'attached-true').run();
    expect(get(editor, 'n')).toMatchObject({ pinned: true });
  });

  test('a shape: Shape, Stroke, Background, Edges; Stroke style and Sloppiness', () => {
    const labelled = {
      ...rect('r', 0, 0),
      label: { text: 'Hi', style: { ...style }, verticalAlign: 'middle' as const },
    };
    const { editor, sections } = selected([labelled], ['r']);
    expect(ids(sections, 'block')).toEqual([
      'shape',
      'ink',
      'fill',
      'edges',
      'rotation',
      'font',
      'size',
      'handwriting',
      'align-text',
      'stroke-style',
      'sloppiness',
    ]);
    expect(rowOf(sections, 'ink').label).toBe('Stroke');
    button(sections, 'align-text-center').run();
    const el = get(editor, 'r');
    expect(el?.type === 'shape' && el.label?.style.align).toBe('center');
  });

  test('a shape without words shows the style its label will get, and keeps a change for it', () => {
    let redraws = 0;
    const editor = editorWith([rect('r', 0, 0)]);
    editor.setSelection(['r']);
    const target = panelTarget({
      doc: editor.getDocument(),
      selection: ['r'],
      tool: 'select',
      place: null,
      pinned: false,
    });
    if (!target) throw new Error('no target');
    const context = {
      editor,
      t,
      mac: false,
      chooseTheme: () => {},
      changed: () => redraws++,
      ...palette(),
    };
    const sections = panelSections(context, target);
    const label = editor.getToolOptions('rect').label;
    const pressed = (id: string) =>
      rowOf(sections, id)
        .entries.filter((e) => e.kind === 'button' && e.pressed)
        .map((e) => e.id);
    expect(pressed('font')).toEqual([`font-${label.font}`]);
    expect(pressed('handwriting')).toEqual([`handwriting-${label.natural === true}`]);
    expect(pressed('align-text')).toEqual([`align-text-${label.align}`]);
    const size = entry(sections, 'size');
    expect(size.kind === 'size' && size.value).toBe(label.fontSize);
    // No label to change yet: the tool keeps it for the label, and the panel draws again.
    button(sections, 'font-Caveat').run();
    expect(editor.getToolOptions('rect').label.font).toBe('Caveat');
    expect(redraws).toBe(1);
    const again = panelSections(context, target);
    const caveat = entry(again, 'font-Caveat');
    expect(caveat.kind === 'button' && caveat.pressed).toBe(true);
    button(again, 'handwriting-true').run();
    expect(editor.getToolOptions('rect').label.natural).toBe(true);
  });

  test('the font row is one line of “Aa” samples, each named by its font', () => {
    const { sections } = selected([textBox('t', 0, 0, 'hi')], ['t']);
    const row = rowOf(sections, 'font');
    expect(row.segmented).toBe(true);
    expect(row.label).toBe('Handwriting font');
    expect(row.entries.map((e) => e.label)).toEqual([
      'Patrick Hand',
      'Caveat',
      'Gochi Hand',
      'Kalam',
      'Playpen Sans',
      'Pacifico',
    ]);
    expect(row.entries.every((e) => e.kind === 'button' && 'font' in e.face)).toBe(true);
    expect(button(sections, 'font-Patrick Hand').face).toEqual({
      text: 'Aa',
      font: 'Patrick Hand',
    });
  });

  test('a line: no writing rows; its line shape with the curve hint', () => {
    const { sections } = selected([line('l', 0, 0, 100, 0)], ['l']);
    expect(ids(sections, 'block')).toEqual([
      'ink',
      'line-type',
      'start-head',
      'end-head',
      'route',
      'curve-hint',
      'stroke-style',
      'sloppiness',
    ]);
    expect(rowOf(sections, 'curve-hint').hint).toMatch(/blue dot/);
    expect(rowOf(sections, 'start-head').label).toBe('Line start');
    expect(rowOf(sections, 'end-head').label).toBe('Line end');
    expect(rowOf(sections, 'end-head').entries.map((e) => e.label)).toEqual([
      'No head',
      'Arrowhead',
      'Crow’s foot: one',
      'Crow’s foot: many',
      'Crow’s foot: one or many',
    ]);
  });

  test('a to-do list: card colour, check style, tasks', () => {
    const { editor, sections } = selected(
      [
        todo('d', 0, 0, 'T', [
          ['a', true],
          ['b', false],
        ]),
      ],
      ['d'],
    );
    expect(ids(sections, 'block')).toEqual([
      'ink',
      'card-color',
      'rotation',
      'font',
      'size',
      'handwriting',
      'check-style',
      'highlight',
      'tasks',
    ]);
    button(sections, 'clear-done').run();
    const el = get(editor, 'd');
    expect(el?.type === 'todo' && el.items.map((i) => i.text)).toEqual(['b']);
  });

  test('a table: Line and text color, header row, structure and hint', () => {
    const { editor, sections } = selected([table('b', 0, 0)], ['b']);
    expect(ids(sections, 'block')).toEqual([
      'ink',
      'header-color',
      'rotation',
      'font',
      'size',
      'handwriting',
      'align-text',
      'table-structure',
      'table-insert',
      'table-delete',
      'table-move',
      'header-row',
      'table-hint',
      'sloppiness',
    ]);
    expect(rowOf(sections, 'ink').label).toBe('Line and text color');
    const before = get(editor, 'b');
    const rows = before?.type === 'table' ? before.cells.length : 0;
    button(sections, 'add-row').run();
    const after = get(editor, 'b');
    expect(after?.type === 'table' && after.cells.length).toBe(rows + 1);
    button(sections, 'header-row-false').run();
    expect(get(editor, 'b')).toMatchObject({ header: false });
  });

  test('a table: move the active cell’s row and column, off without one and at the edges', () => {
    const { editor, sections } = selected([table('b', 0, 0)], ['b']);
    for (const id of ['move-row-up', 'move-row-down', 'move-column-left', 'move-column-right']) {
      expect(button(sections, id).disabled).toBe(true);
    }
    editor.setActiveTableCell('b', 1, 0);
    let now = sectionsOf(editor);
    // Row 1 is the first under the header; column 0 the first.
    expect(button(now, 'move-row-up').disabled).toBe(true);
    expect(button(now, 'move-column-left').disabled).toBe(true);
    button(now, 'move-row-down').run();
    now = sectionsOf(editor);
    button(now, 'move-column-right').run();
    const el = get(editor, 'b');
    expect(el?.type === 'table' && el.cells).toEqual([
      ['Type', 'Name'],
      ['int', 'col1'],
      ['int', 'col0'],
    ]);
    expect(editor.getActiveTableCell()).toMatchObject({ row: 2, col: 1 });
    now = sectionsOf(editor);
    expect(button(now, 'move-row-down').disabled).toBe(true);
    expect(button(now, 'move-column-right').disabled).toBe(true);
  });

  test('a table: Delete row and Delete column act on the active cell, off without one', () => {
    const { editor, sections } = selected([table('b', 0, 0)], ['b']);
    expect(button(sections, 'delete-row')).toMatchObject({ danger: true, disabled: true });
    expect(button(sections, 'delete-column')).toMatchObject({ danger: true, disabled: true });
    expect(editor.setActiveTableCell('b', 1, 1)).toBe(true);
    const now = sectionsOf(editor);
    expect(button(now, 'delete-row').disabled).toBe(false);
    button(now, 'delete-row').run();
    const el = get(editor, 'b');
    expect(el?.type === 'table' && el.cells).toEqual([
      ['Name', 'Type'],
      ['col1', 'int'],
    ]);
    button(sectionsOf(editor), 'delete-column').run();
    const after = get(editor, 'b');
    expect(after?.type === 'table' && after.colWidths).toEqual([120]);
    // The last column stays.
    expect(button(sectionsOf(editor), 'delete-column').disabled).toBe(true);
    expect(rowOf(sectionsOf(editor), 'table-hint').hint).toBe(
      'Click a cell to select it, double-click to type. Drag a column line to change its width.',
    );
  });

  test('a table: the inserts go beside the active cell, off without one, none above the header', () => {
    const { editor, sections } = selected([table('b', 0, 0)], ['b']);
    const inserts = [
      'insert-row-above',
      'insert-row-below',
      'insert-column-left',
      'insert-column-right',
    ];
    expect(rowOf(sections, 'table-insert').entries.map((e) => e.id)).toEqual(inserts);
    for (const id of inserts) expect(button(sections, id).disabled).toBe(true);
    expect(button(sections, 'insert-row-above').label).toBe('Insert a row above the active cell');
    // The header row's cell: nothing goes above it.
    editor.setActiveTableCell('b', 0, 0);
    expect(button(sectionsOf(editor), 'insert-row-above').disabled).toBe(true);
    expect(button(sectionsOf(editor), 'insert-row-below').disabled).toBe(false);
    editor.setActiveTableCell('b', 1, 1);
    button(sectionsOf(editor), 'insert-row-above').run();
    button(sectionsOf(editor), 'insert-column-right').run();
    const el = get(editor, 'b');
    expect(el?.type === 'table' && el.cells).toEqual([
      ['Name', 'Type', ''],
      ['', '', ''],
      ['col0', 'int', ''],
      ['col1', 'int', ''],
    ]);
    expect(editor.getActiveTableCell()).toEqual({ id: 'b', row: 2, col: 1 });
    // A locked table: all off.
    const locked = selected([{ ...table('c', 0, 0), locked: true }], ['c']);
    locked.editor.setActiveTableCell('c', 1, 1);
    for (const id of inserts) expect(button(sectionsOf(locked.editor), id).disabled).toBe(true);
  });

  test('washi tape: Recall cover first', () => {
    const { editor, sections } = selected([tape('w')], ['w']);
    expect(ids(sections, 'block')).toEqual(['cover', 'tape-color', 'pattern', 'tape-width']);
    button(sections, 'cover-true').run();
    expect(get(editor, 'w')).toMatchObject({ cover: true });
  });

  test('pen and highlighter: colour and thickness', () => {
    expect(ids(selected([pen('p')], ['p']).sections, 'block')).toEqual(['ink', 'thickness']);
    expect(ids(selected([marker('m')], ['m']).sections, 'block')).toEqual([
      'marker-color',
      'marker-thickness',
    ]);
  });

  test('a mixed selection shows every kind’s rows, then Align, Distribute, Group', () => {
    const els = [textBox('t', 0, 0, 'hi'), rect('r', 300, 0), rect('s', 600, 0)];
    const { sections } = selected(els, ['t', 'r', 's']);
    expect(ids(sections, 'block')).toContain('format');
    expect(ids(sections, 'block')).toContain('shape');
    expect(ids(sections, 'arrange')).toEqual(['align', 'align-y', 'distribute', 'group']);
    expect(rowOf(sections, 'align').label).toBe('Align blocks');
  });
});

describe('a single block', () => {
  test('on a page aligns to the page', () => {
    const r = { ...rect('r', 10, 10), parentId: 'p1' };
    const { editor, sections } = selected([r], ['r'], [page]);
    expect(ids(sections, 'arrange')).toEqual(['align', 'align-y']);
    expect(rowOf(sections, 'align').label).toBe('Align on the page');
    button(sections, 'align-right').run();
    const el = get(editor, 'r');
    expect(el && el.type === 'shape' && el.x + el.width).toBeCloseTo(page.width);
  });

  test('loose on the canvas has no Align', () => {
    expect(ids(selected([rect('r', 0, 0)], ['r']).sections, 'arrange')).toEqual([]);
  });

  test('turns by 15° and 90°, and stands upright', () => {
    const { editor, sections } = selected([rect('r', 0, 0)], ['r']);
    expect(rowOf(sections, 'rotation').label).toBe('Rotation · 0°');
    button(sections, 'rotate-right').run();
    expect(get(editor, 'r')?.rotation).toBe(15);
    const again = sectionsOf(editor);
    expect(rowOf(again, 'rotation').label).toBe('Rotation · 15°');
    button(again, 'rotate-reset').run();
    expect(get(editor, 'r')?.rotation).toBe(0);
  });
});

describe('footer', () => {
  test('front, back, duplicate and the red delete', () => {
    const { editor, sections } = selected([rect('r', 0, 0), rect('s', 0, 0)], ['r']);
    const footer = rowOf(sections, 'footer');
    expect(footer.entries.map((e) => e.id)).toEqual(['front', 'back', 'duplicate', 'delete']);
    expect(button(sections, 'delete').danger).toBe(true);
    button(sections, 'duplicate').run();
    expect(editor.getDocument().elements).toHaveLength(3);
    editor.setSelection(['r']);
    button(sectionsOf(editor), 'delete').run();
    expect(get(editor, 'r')).toBeUndefined();
  });

  test('locked blocks cannot be deleted from it', () => {
    const { sections } = selected([{ ...rect('r', 0, 0), locked: true }], ['r']);
    expect(rowOf(sections, 'footer').entries.map((e) => e.id)).not.toContain('delete');
  });
});

describe('a tool’s defaults', () => {
  test('each tool shows the rows it keeps, without arranging or the footer', () => {
    const cases: [string, string[]][] = [
      ['text', ['ink', 'font', 'size', 'handwriting', 'align-text']],
      ['note', ['ink', 'attached', 'note-color', 'font', 'size', 'handwriting', 'align-text']],
      ['todo', ['ink', 'card-color', 'font', 'size', 'handwriting', 'check-style']],
      ['table', ['ink', 'header-color', 'font', 'size', 'handwriting', 'align-text', 'sloppiness']],
      [
        'rect',
        [
          'ink',
          'fill',
          'edges',
          // No Fill style: new shapes have no fill (#144).
          'font',
          'size',
          'handwriting',
          'align-text',
          'stroke-style',
          'sloppiness',
        ],
      ],
      ['line', ['ink', 'route', 'stroke-style', 'sloppiness']],
      ['pen', ['ink', 'thickness']],
      ['highlighter', ['marker-color', 'marker-thickness']],
      ['washi', ['cover', 'tape-color', 'pattern', 'tape-width']],
    ];
    for (const [tool, rows] of cases) {
      const { sections } = withTool(tool);
      expect(rowIds(sections), tool).toEqual(rows);
    }
  });

  test('a choice is kept for the next block the tool places', () => {
    const { editor, sections } = withTool('note');
    button(sections, 'attached-true').run();
    expect(editor.getToolOptions('note')).toMatchObject({ pinned: true });
    const text = withTool('text');
    button(text.sections, 'handwriting-true').run();
    expect(text.editor.getToolOptions('text')).toMatchObject({ style: { natural: true } });
  });
});

describe('places', () => {
  test('the canvas ends with its hint', () => {
    const editor = editorWith([]);
    const rows = rowIds(sectionsOf(editor, { kind: 'canvas' }));
    expect(rows.at(-1)).toBe('canvas-hint');
  });

  test('a page: short paper names with the size in the tooltip, and its hint', () => {
    const editor = editorWith([], [page]);
    const sections = sectionsOf(editor, { kind: 'page', sheet: 'p1' });
    const rows = rowIds(sections);
    expect(rows.at(-1)).toBe('page-hint');
    const sizes = sections.flatMap((s) => s.rows).flatMap((r) => r.entries);
    expect(sizes.some((e) => /^A4 · 210 × 297 mm$/.test(e.label))).toBe(true);
    // Many choices sit four to a line; every other segmented row keeps one line.
    expect(rowOf(sections, 'paper-template').grid).toBe(true);
    expect(rowOf(sections, 'paper-size').grid).toBe(true);
    expect(rowOf(sections, 'paper-texture').grid).toBeUndefined();
  });
});

describe('button names', () => {
  const named = (label: string, face: Face) => {
    const attrs = new Map<string, string>();
    nameButton({ setAttribute: (k: string, v: string) => attrs.set(k, v) } as never, label, face);
    return Object.fromEntries(attrs);
  };

  test('a word face whose tip does not contain it is named by the word', () => {
    expect(named('Letters tilt like real handwriting', { text: 'Natural' })).toEqual({
      'data-tip': 'Letters tilt like real handwriting',
      'aria-label': 'Natural',
      'aria-description': 'Letters tilt like real handwriting',
    });
  });

  test('a sample in a font is named by its label, the font', () => {
    expect(named('Caveat', { text: 'Aa', font: 'Caveat' })['aria-label']).toBe('Caveat');
  });

  test('otherwise, and with an icon, the label is the name', () => {
    expect(named('Hide the header row', { text: 'Hide' })['aria-label']).toBe(
      'Hide the header row',
    );
    expect(named('Rotate 15° left', { icon: 'rotate-left', text: '15°' })['aria-label']).toBe(
      'Rotate 15° left',
    );
  });
});
