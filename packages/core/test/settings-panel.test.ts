import { describe, expect, test } from 'vitest';
import { createEditor, createTranslator, type Document, type Element, type Sheet } from '../src';
import { NAV_SHORTCUTS, navAction } from '../src/shortcuts/navigation';
import type { BarButton } from '../src/ui/bubble/model';
import type { PanelSection } from '../src/ui/settings-panel/model';
import { chipRow, groupRows } from '../src/ui/settings-panel/model';
import { panelSections } from '../src/ui/settings-panel/sections';
import { PanelState, PIN_KEY, type PinStorage } from '../src/ui/settings-panel/state';
import { panelShown, panelTarget, targetTitle } from '../src/ui/settings-panel/target';
import { RecentColors } from '../src/ui/strip/recent';
import { type FakeElement, fakeContainer } from './fake-dom';
import { line, marker, note, pen, rect, table, textBox, todo } from './fixtures';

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

function memory(): PinStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

function editorWith(elements: Element[], sheets: Sheet[] = []) {
  const { container } = fakeContainer();
  return createEditor(container, { document: docWith(elements, sheets), toolbar: false });
}

// The rows of the sections for `ids`, by id.
function sectionsFor(elements: Element[], ids: string[], sheets: Sheet[] = []) {
  const editor = editorWith(elements, sheets);
  editor.setSelection(ids);
  const doc = editor.getDocument();
  const target = panelTarget({
    doc,
    selection: ids,
    tool: editor.getTool(),
    place: null,
    pinned: false,
  });
  if (!target) throw new Error('no target');
  const sections = panelSections(
    { editor, t, recent: new RecentColors(null), chooseTheme: () => {}, changed: () => {} },
    target,
  );
  return { editor, sections };
}

const sizeOfLabel = (el: Element) => (el.type === 'shape' ? el.label?.style.fontSize : undefined);
const rowIds = (sections: PanelSection[]) => sections.flatMap((s) => s.rows.map((r) => r.id));
const button = (sections: PanelSection[], id: string) => {
  for (const s of sections)
    for (const r of s.rows)
      for (const e of r.entries) if (e.id === id && e.kind === 'button') return e as BarButton;
  throw new Error(`no button ${id}`);
};

describe('panel state', () => {
  test('⋯ opens it; with nothing to show it closes', () => {
    const state = new PanelState(null);
    expect(state.open).toBe(false);
    state.request();
    expect(state.open).toBe(true);
    state.nothingToShow();
    expect(state.open).toBe(false);
  });

  test('the pin is kept in storage and read back', () => {
    const storage = memory();
    const state = new PanelState(storage);
    expect(state.pinned).toBe(false);
    state.setPinned(true);
    expect(storage.data.get(PIN_KEY)).toBe('1');
    expect(state.open).toBe(true);
    expect(new PanelState(storage).pinned).toBe(true);
    state.setPinned(false);
    expect(storage.data.get(PIN_KEY)).toBe('0');
    // Unpinning leaves it open until there is nothing to show.
    expect(state.open).toBe(true);
    expect(new PanelState(storage).pinned).toBe(false);
  });

  test('close unpins, as the prototype', () => {
    const storage = memory();
    const state = new PanelState(storage);
    state.setPinned(true);
    state.close();
    expect(state.pinned).toBe(false);
    expect(state.open).toBe(false);
    expect(storage.data.get(PIN_KEY)).toBe('0');
  });

  test('works without storage, or with storage that throws', () => {
    const broken: PinStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('full');
      },
    };
    const state = new PanelState(broken);
    expect(state.pinned).toBe(false);
    state.setPinned(true);
    expect(state.pinned).toBe(true);
    const none = new PanelState(null);
    none.setPinned(true);
    expect(none.pinned).toBe(true);
  });

  test('a page or the canvas is shown until left; listeners hear every change', () => {
    const state = new PanelState(null);
    let heard = 0;
    state.on(() => heard++);
    state.show({ kind: 'page', sheet: 'p1' });
    expect(state.place).toEqual({ kind: 'page', sheet: 'p1' });
    state.leavePlace();
    expect(state.place).toBeNull();
    state.leavePlace(); // nothing to leave: no change
    expect(heard).toBe(2);
  });
});

describe('panel target', () => {
  const doc = docWith([rect('a', 0, 0)], [page]);
  const input = { doc, selection: [] as string[], tool: 'select', place: null, pinned: false };

  test('a page or the canvas first, then the selection, then a drawing tool', () => {
    expect(panelTarget(input)).toBeNull();
    expect(panelTarget({ ...input, tool: 'ellipse' })).toEqual({ kind: 'tool', tool: 'ellipse' });
    expect(panelTarget({ ...input, tool: 'ellipse', selection: ['a'] })?.kind).toBe('selection');
    expect(
      panelTarget({ ...input, selection: ['a'], place: { kind: 'page', sheet: 'p1' } })?.kind,
    ).toBe('page');
    expect(panelTarget({ ...input, place: { kind: 'canvas' } })).toEqual({ kind: 'canvas' });
    // A page that is gone gives way.
    expect(panelTarget({ ...input, place: { kind: 'page', sheet: 'gone' } })).toBeNull();
  });

  test('pinned with nothing else, the canvas', () => {
    expect(panelTarget({ ...input, pinned: true })).toEqual({ kind: 'canvas' });
  });

  test('shown when asked for or pinned; a page or the canvas always', () => {
    const sel = panelTarget({ ...input, selection: ['a'] });
    expect(panelShown(sel, { open: false, pinned: false })).toBe(false);
    expect(panelShown(sel, { open: true, pinned: false })).toBe(true);
    expect(panelShown(sel, { open: false, pinned: true })).toBe(true);
    expect(panelShown({ kind: 'canvas' }, { open: false, pinned: false })).toBe(true);
    expect(panelShown(null, { open: true, pinned: true })).toBe(false);
  });

  test('titles', () => {
    const els = [textBox('t', 0, 0, 'x'), rect('r', 0, 0)];
    const d = docWith(els, [page]);
    const one = panelTarget({ ...input, doc: d, selection: ['r'] });
    const two = panelTarget({ ...input, doc: d, selection: ['t', 'r'] });
    if (!one || !two) throw new Error('no target');
    expect(targetTitle(t, one)).toBe('Rectangle');
    expect(targetTitle(t, two)).toBe('2 elements selected');
    expect(targetTitle(t, { kind: 'canvas' })).toBe('Canvas');
    expect(targetTitle(t, { kind: 'tool', tool: 'ellipse' })).toBe('Ellipse');
    expect(targetTitle(t, { kind: 'page', sheet: page })).toBe('Page 1');
  });
});

describe('panel rows', () => {
  test('a chip becomes a labelled row of its choices; buttons share a row', () => {
    const run = () => {};
    const rows = groupRows([
      [
        {
          kind: 'chip',
          id: 'size',
          label: 'Size',
          face: { text: 'M' },
          choices: [
            { id: 's', label: 'S', face: { text: 'S' }, checked: false, run },
            { id: 'm', label: 'M', face: { text: 'M' }, checked: true, run },
          ],
        },
        'sep',
        { kind: 'button', id: 'bold', label: 'Bold', face: { icon: 'bold' }, run },
        { kind: 'button', id: 'underline', label: 'Underline', face: { icon: 'underline' }, run },
      ],
    ]);
    expect(rows.map((r) => r.id)).toEqual(['size', 'bold+underline']);
    expect(rows[0]).toMatchObject({ label: 'Size', segmented: true });
    expect(rows[0]?.entries.map((e) => (e as BarButton).pressed)).toEqual([false, true]);
    const colors = chipRow({
      kind: 'chip',
      id: 'ink',
      label: 'Ink',
      face: { color: '#000000' },
      choices: [{ id: 'red', label: 'red', face: { color: '#ff0000' }, checked: false, run }],
    });
    expect(colors.segmented).toBe(false);
  });
});

describe('panel sections', () => {
  test('text: the bubble in full, plus Handwriting feel and Text highlight', () => {
    const { editor, sections } = sectionsFor([textBox('t', 0, 0, 'Hello')], ['t']);
    expect(rowIds(sections)).toEqual([
      'font',
      'size',
      'ink',
      'bold+underline',
      'link',
      'list',
      'handwriting',
      'highlight',
    ]);
    expect(sections[0]?.rows.find((r) => r.id === 'bold+underline')?.label).toBe('Format');
    button(sections, 'handwriting-true').run();
    const el = editor.getDocument().elements[0];
    expect(el?.type === 'text' && el.style.natural).toBe(true);
    button(sections, 'highlight-#ffc2d4').run();
    expect(editor.getTextFormat(['t'])?.highlight).toBe('#ffc2d4');
  });

  test('labels follow the prototype (#134)', () => {
    const labels = (sections: PanelSection[]) =>
      Object.fromEntries(sections.flatMap((s) => s.rows.map((r) => [r.id, r.label])));
    expect(labels(sectionsFor([textBox('t', 0, 0, 'Hi')], ['t']).sections)).toMatchObject({
      font: 'Handwriting font',
      size: 'Text size',
      ink: 'Ink color',
    });
    expect(labels(sectionsFor([note('n', 0, 0, 'Hi')], ['n']).sections)).toMatchObject({
      'note-color': 'Sticky note color',
      ink: 'Ink color',
    });
    expect(labels(sectionsFor([rect('r', 0, 0)], ['r']).sections)).toMatchObject({
      stroke: 'Stroke',
    });
    expect(labels(sectionsFor([pen('p')], ['p']).sections)).toMatchObject({
      ink: 'Ink color',
      thickness: 'Pen thickness',
    });
    expect(labels(sectionsFor([marker('h')], ['h']).sections)).toMatchObject({
      ink: 'Highlighter color',
      thickness: 'Highlighter thickness',
    });
  });

  test('sticky note: its colour and pin, and its ink only in the panel', () => {
    const { sections } = sectionsFor([note('n', 0, 0, 'Hi')], ['n']);
    const ids = rowIds(sections);
    expect(ids.slice(0, 5)).toEqual(['note-color', 'pin', 'font', 'size', 'ink']);
    expect(ids).toContain('handwriting');
  });

  test('shape: Edges for rectangles, Stroke style, Sloppiness, label font and size', () => {
    const { editor, sections } = sectionsFor([rect('r', 0, 0)], ['r']);
    expect(rowIds(sections)).toEqual(
      expect.arrayContaining(['edges', 'stroke-style', 'sloppiness', 'font', 'size']),
    );
    button(sections, 'stroke-style-dashed').run();
    button(sections, 'edges-round').run();
    expect(editor.getDocument().elements[0]).toMatchObject({
      strokeDash: 'dashed',
      edges: 'round',
    });
  });

  test('line: no Edges; Stroke style through the line command', () => {
    const { editor, sections } = sectionsFor([line('l', 0, 0, 100, 0)], ['l']);
    expect(rowIds(sections)).not.toContain('edges');
    button(sections, 'sloppiness-hand').run();
    expect(editor.getDocument().elements[0]).toMatchObject({ strokeStyle: 'hand' });
  });

  test('to-do: check style, font and size', () => {
    const { editor, sections } = sectionsFor([todo('d', 0, 0, 'Plan', [['draft', false]])], ['d']);
    expect(rowIds(sections)).toEqual(expect.arrayContaining(['check-style', 'font', 'size']));
    button(sections, 'check-style-box').run();
    expect(editor.getDocument().elements[0]).toMatchObject({ checkStyle: 'box' });
  });

  test('table: rows and columns, header colour, font and size', () => {
    const { sections } = sectionsFor([table('b', 0, 0)], ['b']);
    expect(rowIds(sections)).toEqual(['add-row+add-column', 'header-color', 'font', 'size']);
  });

  test('Text size is the free size control for every block with text, no S–XL buttons', () => {
    const labelled = {
      ...line('l', 0, 0, 100, 0),
      label: {
        text: 'yes',
        style: { ...textBox('x', 0, 0, '').style },
        verticalAlign: 'middle' as const,
      },
    };
    const blocks: [Element, (el: Element) => number | undefined][] = [
      [textBox('t', 0, 0, 'Hi'), (el) => ('style' in el ? el.style.fontSize : undefined)],
      [note('n', 0, 0, 'Hi'), (el) => ('style' in el ? el.style.fontSize : undefined)],
      [{ ...rect('r', 0, 0), label: labelled.label }, (el) => sizeOfLabel(el)],
      [labelled, (el) => sizeOfLabel(el)],
      [
        todo('d', 0, 0, 'Plan', [['draft', false]]),
        (el) => ('style' in el ? el.style.fontSize : undefined),
      ],
      [table('b', 0, 0), (el) => ('style' in el ? el.style.fontSize : undefined)],
    ];
    for (const [block, size] of blocks) {
      const { editor, sections } = sectionsFor([block], [block.id]);
      const rows = sections.flatMap((s) => s.rows).filter((r) => r.id === 'size');
      expect(rows).toHaveLength(1);
      expect(rows[0]?.label).toBe('Text size');
      const entry = rows[0]?.entries[0];
      if (entry?.kind !== 'size') throw new Error(`no size control for ${block.type}`);
      expect(rows[0]?.entries).toHaveLength(1);
      entry.apply(37.5, `panel-${block.id}`);
      entry.apply(38.5, `panel-${block.id}`);
      expect(size(editor.getDocument().elements[0] as Element)).toBe(38.5);
      editor.undo();
      expect(size(editor.getDocument().elements[0] as Element)).toBe(size(block));
    }
  });

  test('several blocks: Align, Distribute from three, Group', () => {
    const els = [rect('a', 0, 0), rect('b', 200, 50), rect('c', 400, 90)];
    const two = sectionsFor(els, ['a', 'b']).sections;
    expect(rowIds(two)).toContain('align');
    expect(rowIds(two)).not.toContain('distribute');
    const { editor, sections } = sectionsFor(els, ['a', 'b', 'c']);
    expect(rowIds(sections)).toEqual(expect.arrayContaining(['align', 'align-y', 'distribute']));
    button(sections, 'align-top').run();
    expect(editor.getDocument().elements.map((el) => el.y)).toEqual([0, 0, 0]);
    button(sections, 'group').run();
    expect(new Set(editor.getDocument().elements.map((el) => el.groupId)).size).toBe(1);
  });

  test('page: template, colour, size and orientation', () => {
    const editor = editorWith([], [page]);
    const sections = panelSections(
      { editor, t, recent: new RecentColors(null), chooseTheme: () => {}, changed: () => {} },
      { kind: 'page', sheet: page },
    );
    expect(rowIds(sections)).toEqual([
      'paper-template',
      'paper-color',
      'paper-texture',
      'paper-size',
      'orientation',
    ]);
    expect(button(sections, 'paper-size-a4').pressed).toBe(true);
    button(sections, 'paper-template-grid').run();
    button(sections, 'orientation-landscape').run();
    const after = editor.getDocument().sheets[0];
    expect(after?.paper.template).toBe('grid');
    expect(after?.orientation).toBe('landscape');
  });

  test('page: notebook templates and paper texture', () => {
    const editor = editorWith([], [page]);
    const sections = () =>
      panelSections(
        { editor, t, recent: new RecentColors(null), chooseTheme: () => {}, changed: () => {} },
        { kind: 'page', sheet: editor.getDocument().sheets[0] as Sheet },
      );
    for (const template of ['cornell', 'daily', 'weekly'] as const) {
      button(sections(), `paper-template-${template}`).run();
      expect(editor.getDocument().sheets[0]?.paper.template).toBe(template);
      expect(button(sections(), `paper-template-${template}`).pressed).toBe(true);
    }
    expect(button(sections(), 'paper-texture-smooth').pressed).toBe(true);
    button(sections(), 'paper-texture-grain').run();
    expect(editor.getDocument().sheets[0]?.paper.texture).toBe('grain');
    button(sections(), 'paper-texture-smooth').run();
    expect(editor.getDocument().sheets[0]?.paper).not.toHaveProperty('texture');
  });

  test('a cover: colour and pattern instead of the paper template and colour', () => {
    const editor = editorWith([], [page]);
    const id = editor.addCover() as string;
    const sections = () =>
      panelSections(
        { editor, t, recent: new RecentColors(null), chooseTheme: () => {}, changed: () => {} },
        { kind: 'page', sheet: editor.getDocument().sheets.find((s) => s.id === id) as Sheet },
      );
    expect(rowIds(sections())).toEqual([
      'cover-color',
      'cover-pattern',
      'paper-texture',
      'paper-size',
      'orientation',
    ]);
    expect(sections()[0]?.rows[0]?.entries).toHaveLength(6);
    expect(sections()[0]?.rows[1]?.entries).toHaveLength(4);
    button(sections(), 'cover-color-#b5563b').run();
    button(sections(), 'cover-pattern-stripes').run();
    const cover = editor.getDocument().sheets.find((s) => s.id === id);
    expect(cover?.cover).toEqual({ color: '#b5563b', pattern: 'stripes' });
    expect(button(sections(), 'cover-pattern-stripes').pressed).toBe(true);
  });

  test('canvas: template, colour and theme', () => {
    const editor = editorWith([]);
    const chosen: string[] = [];
    const sections = panelSections(
      {
        editor,
        t,
        recent: new RecentColors(null),
        chooseTheme: (theme) => chosen.push(theme),
        changed: () => {},
      },
      { kind: 'canvas' },
    );
    expect(rowIds(sections)).toEqual(['canvas-template', 'canvas-color', 'theme']);
    expect(button(sections, 'canvas-color-default').pressed).toBe(true);
    button(sections, 'canvas-color-#2a2738').run();
    expect(editor.getDocument().canvas.color).toBe('#2a2738');
    // System, Light, Dark; the editor's setting is the one pressed.
    expect(button(sections, 'theme-system').pressed).toBe(true);
    expect(button(sections, 'theme-dark').label).toBe('Dark');
    button(sections, 'theme-dark').run();
    expect(chosen).toEqual(['dark']);
  });

  test.each([
    ['pen', 'Ink color', 'Pen thickness'],
    ['highlighter', 'Highlighter color', 'Highlighter thickness'],
    ['washi', 'Tape color', 'Tape width'],
  ] as const)('the %s tool names its rows as the prototype does', (tool, color, thickness) => {
    const sections = panelSections(
      {
        editor: editorWith([]),
        t,
        recent: new RecentColors(null),
        chooseTheme: () => {},
        changed: () => {},
      },
      { kind: 'tool', tool },
    );
    const rows = sections.flatMap((s) => s.rows);
    expect(rows.find((r) => r.id === 'color')?.label).toBe(color);
    expect(rows.find((r) => r.id === 'thickness')?.label).toBe(thickness);
    expect(button(sections, 'size-M').label).toBe('Thickness M');
  });

  test('a tool: its strip as rows, without ⋯', () => {
    const editor = editorWith([]);
    let changed = 0;
    const sections = panelSections(
      {
        editor,
        t,
        recent: new RecentColors(null),
        chooseTheme: () => {},
        changed: () => changed++,
      },
      { kind: 'tool', tool: 'ellipse' },
    );
    expect(rowIds(sections)).toEqual(['color']);
    expect(sections[0]?.rows[0]?.label).toBe('Stroke');
    button(sections, 'color-#e5484d').run();
    expect(editor.getToolOptions('ellipse').stroke).toBe('#e5484d');
    expect(changed).toBe(1);
  });
});

describe('mounted', () => {
  const panelIn = (root: FakeElement) =>
    root.descendants().find((el) => el.getAttribute('aria-label') === 'Settings') as
      | (FakeElement & { hidden: boolean })
      | undefined;

  test('⋯ opens it for the selection; clearing the selection closes it', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container, { document: docWith([rect('r', 0, 0)]) });
    const panel = panelIn(root);
    expect(panel?.hidden).toBe(true);
    editor.setSelection(['r']);
    expect(panel?.hidden).toBe(true);
    root.dispatch({ type: 'devella-settings', detail: { from: 'bubble' } });
    expect(panel?.hidden).toBe(false);
    expect(panel?.find('data-row', 'edges')).toHaveLength(1);
    editor.setSelection([]);
    expect(panel?.hidden).toBe(true);
    editor.setSelection(['r']);
    expect(panel?.hidden).toBe(true);
  });

  test('Page settings shows the page directly; a selection replaces it', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container, { document: docWith([rect('r', 0, 0)], [page]) });
    const panel = panelIn(root);
    root.dispatch({ type: 'devella-settings', detail: { from: 'page', sheet: 'p1' } });
    expect(panel?.hidden).toBe(false);
    expect(panel?.find('data-row', 'paper-template')).toHaveLength(1);
    editor.setSelection(['r']);
    // Not asked for with ⋯: the selection doesn't keep it open.
    expect(panel?.hidden).toBe(true);
  });

  test('Ctrl/Cmd + \\ is the settings key', () => {
    expect(NAV_SHORTCUTS.settings).toEqual({ key: '\\', mod: true });
    const key = (k: string, ctrl: boolean, meta = false) =>
      ({ key: k, ctrlKey: ctrl, metaKey: meta, shiftKey: false, altKey: false }) as KeyboardEvent;
    expect(navAction(key('\\', true))).toBe('settings');
    expect(navAction(key('\\', false, true))).toBe('settings');
    expect(navAction(key('\\', false))).toBeUndefined();
  });

  test('can be turned off', () => {
    const { container, root } = fakeContainer();
    createEditor(container, { document: docWith([]), ui: { settings: false } });
    expect(panelIn(root)).toBeUndefined();
  });
});
