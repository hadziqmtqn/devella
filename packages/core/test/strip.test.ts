import { describe, expect, test } from 'vitest';
import {
  createEditor,
  createTranslator,
  DEFAULT_DRAWING,
  type Document,
  HIGHLIGHTS,
  INK_SWATCHES,
  TAPE_SWATCHES,
} from '../src';
import type { BarEntry } from '../src/ui/bubble/model';
import { isStripTool, type StripTool, stripEntries } from '../src/ui/strip/model';
import {
  type ColorStorage,
  MAX_RECENT,
  RECENT_KEY,
  RecentColors,
  withRecent,
} from '../src/ui/strip/recent';
import { type FakeElement, fakeContainer } from './fake-dom';

const t = createTranslator();

const emptyDoc: Document = {
  schemaVersion: 2,
  id: 'doc_strip',
  title: 'Strip',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [],
  assets: {},
};

function memoryStorage(): ColorStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe('recent custom colours', () => {
  test('newest first, once each, at most three, never a swatch of the list', () => {
    expect(MAX_RECENT).toBe(3);
    let list: string[] = [];
    for (const c of ['#111111', '#222222', '#111111', '#f0666b', '#333333', '#444444']) {
      list = withRecent(list, c, INK_SWATCHES);
    }
    expect(list).toEqual(['#444444', '#333333', '#111111']);
  });

  test('kept per list in storage, and read back by a new strip', () => {
    const storage = memoryStorage();
    const recent = new RecentColors(storage);
    recent.add('pen', '#123456', INK_SWATCHES);
    recent.add('highlighter', '#abcdef', Object.values(HIGHLIGHTS));
    expect(JSON.parse(storage.data.get(RECENT_KEY) ?? '{}')).toEqual({
      pen: ['#123456'],
      highlighter: ['#abcdef'],
    });
    const again = new RecentColors(storage);
    expect(again.get('pen')).toEqual(['#123456']);
    expect(again.get('washi')).toEqual([]);
  });

  test('bad or missing storage is no error', () => {
    const broken: ColorStorage = {
      getItem: () => '{"pen": ["#123456", 5, "red"], "x": 3',
      setItem: () => {
        throw new Error('full');
      },
    };
    const recent = new RecentColors(broken);
    expect(recent.get('pen')).toEqual([]);
    expect(recent.add('pen', '#654321')).toEqual(['#654321']);
    expect(new RecentColors(null).add('pen', '#000001')).toEqual(['#000001']);
  });
});

describe('what each tool strip holds', () => {
  const make = (tool: StripTool, recent = new RecentColors(memoryStorage())) => {
    const { container } = fakeContainer();
    const editor = createEditor(container, { document: emptyDoc, toolbar: false });
    editor.setTool(tool as 'text');
    let changed = 0;
    const entries = () =>
      stripEntries({ editor, t, tool, recent, changed: () => changed++, more: () => {} });
    return { editor, entries, recent, changes: () => changed };
  };
  const idsOf = (entries: BarEntry[]) => entries.map((e) => (e === 'sep' ? '|' : e.id));
  const find = (entries: BarEntry[], id: string) => {
    const e = entries.find((x) => x !== 'sep' && x.id === id);
    if (!e || e === 'sep') throw new Error(`no ${id}`);
    return e;
  };

  test('text, sticky note, to-do and table tools: their quick settings, kept for the next block', () => {
    const text = make('text');
    expect(idsOf(text.entries())).toEqual(['font', 'size', 'ink', '|', 'more']);
    const ink = find(text.entries(), 'ink');
    if (ink.kind !== 'chip') throw new Error('ink is a chip');
    ink.choices.find((c) => c.id === 'ink-#f0666b')?.run();
    expect((text.editor.getToolOptions('text') as { style: { color: string } }).style.color).toBe(
      '#f0666b',
    );
    expect(text.changes()).toBe(1);
    expect(idsOf(make('note').entries())).toEqual([
      'note-color',
      'pin',
      '|',
      'font',
      'size',
      '|',
      'more',
    ]);
    const note = make('note');
    const pin = find(note.entries(), 'pin');
    if (pin.kind === 'button') pin.run();
    expect((note.editor.getToolOptions('note') as { pinned: boolean }).pinned).toBe(true);
    expect(idsOf(make('todo').entries())).toEqual(['card-color', '|', 'more']);
    const table = make('table');
    expect(idsOf(table.entries())).toEqual(['header-color', '|', 'more']);
    const header = find(table.entries(), 'header-color');
    if (header.kind === 'chip') header.choices[1]?.run();
    expect((table.editor.getToolOptions('table') as { headerFill: string }).headerFill).toBe(
      header.kind === 'chip'
        ? header.choices[1]?.face && (header.choices[1].face as { color: string }).color
        : '',
    );
  });

  test('the tools with a strip', () => {
    for (const tool of [
      'pen',
      'highlighter',
      'washi',
      'rect',
      'ellipse',
      'diamond',
      'line',
      'arrow',
      'text',
      'note',
      'table',
      'todo',
    ]) {
      expect(isStripTool(tool)).toBe(true);
    }
    for (const tool of ['select', 'lasso', 'eraser']) {
      expect(isStripTool(tool)).toBe(false);
    }
  });

  test('pen: every colour, the picker, thickness, ⋯', () => {
    const { entries } = make('pen');
    expect(idsOf(entries())).toEqual([
      ...INK_SWATCHES.map((c) => `color-${c}`),
      '|',
      'picker',
      '|',
      'thickness',
      '|',
      'more',
    ]);
    expect(find(entries(), 'color-auto')).toMatchObject({ pressed: true });
    // The thickness is a number chip that opens the px slider (1–24, step 0.5).
    expect(find(entries(), 'thickness')).toMatchObject({
      kind: 'size',
      face: { text: '3.5' },
      value: 3.5,
      range: { min: 1, max: 24, sliderStep: 0.5 },
    });
  });

  test('a tap sets what the pen draws with next, through the public API', () => {
    const { editor, entries, changes } = make('pen');
    const red = find(entries(), 'color-#f0666b');
    if (red.kind !== 'button') throw new Error('not a button');
    red.run();
    const thick = find(entries(), 'thickness');
    if (thick.kind !== 'size') throw new Error('not a size');
    thick.apply(10);
    expect(editor.getDrawingDefaults('pen')).toEqual({ color: '#f0666b', size: 10 });
    expect(find(entries(), 'thickness')).toMatchObject({ face: { text: '10' } });
    expect(changes()).toBe(2);
    expect(find(entries(), 'color-#f0666b')).toMatchObject({ pressed: true });
  });

  test('a picked colour is set and joins the recent colours of its tool only', () => {
    const { editor, entries, recent } = make('highlighter');
    const picker = find(entries(), 'picker');
    if (picker.kind !== 'picker') throw new Error('not a picker');
    expect(picker.value).toBe('#ffe27a');
    picker.pick('#00ff88');
    expect(editor.getDrawingDefaults('highlighter').color).toBe('#00ff88');
    expect(idsOf(entries())).toContain('recent-#00ff88');
    expect(find(entries(), 'recent-#00ff88')).toMatchObject({ pressed: true });
    expect(recent.get('pen')).toEqual([]);
  });

  test('washi tape: its colours, its width as a px slider, pattern and recall cover', () => {
    const { editor, entries } = make('washi');
    const ids = idsOf(entries());
    expect(ids.slice(0, TAPE_SWATCHES.length)).toEqual(TAPE_SWATCHES.map((c) => `color-${c}`));
    expect(ids).toEqual(expect.arrayContaining(['thickness', 'pattern', 'cover']));
    expect(find(entries(), 'thickness')).toMatchObject({
      kind: 'size',
      label: 'Width',
      value: 26,
      range: { min: 10, max: 60, sliderStep: 1 },
    });
    const pattern = find(entries(), 'pattern');
    if (pattern.kind !== 'chip') throw new Error('not a chip');
    pattern.choices.find((c) => c.id === 'pattern-dots')?.run();
    const cover = find(entries(), 'cover');
    if (cover.kind !== 'button') throw new Error('not a button');
    cover.run();
    expect(editor.getDrawingDefaults('washi')).toMatchObject({ pattern: 'dots', cover: true });
  });

  test('shapes: outline colours kept as the tool option; no thickness', () => {
    const { editor, entries } = make('ellipse');
    expect(idsOf(entries())).not.toContain('thickness');
    const blue = find(entries(), 'color-#5a9de6');
    if (blue.kind !== 'button') throw new Error('not a button');
    blue.run();
    expect(editor.getToolOptions('ellipse').stroke).toBe('#5a9de6');
    expect(editor.getToolOptions('rect').stroke).toBe('#5a9de6');
  });

  test('a setting that comes in after the tool changed does not bring the tool back', () => {
    const text = make('text');
    const size = find(text.entries(), 'size');
    if (size.kind !== 'size') throw new Error('size is a px control');
    text.editor.setTool('select');
    size.apply(40);
    expect(text.editor.getTool()).toBe('select');
    const kept = text.editor.getToolOptions('text') as { style: { fontSize: number } };
    expect(kept.style.fontSize).not.toBe(40);

    const shape = make('ellipse');
    const blue = find(shape.entries(), 'color-#5a9de6');
    if (blue.kind !== 'button') throw new Error('not a button');
    shape.editor.setTool('hand');
    blue.run();
    const picker = find(shape.entries(), 'picker');
    if (picker.kind !== 'picker') throw new Error('not a picker');
    picker.pick('#123456');
    expect(shape.editor.getTool()).toBe('hand');
    expect(shape.editor.getToolOptions('ellipse').stroke).toBe('auto');
    // Not among the recent colours either.
    expect(shape.recent.get('stroke')).toEqual([]);

    // The pen's settings are kept without picking it.
    const pen = make('pen');
    const thickness = find(pen.entries(), 'thickness');
    if (thickness.kind !== 'size') throw new Error('thickness is a px control');
    pen.editor.setTool('select');
    thickness.apply(9);
    expect(pen.editor.getTool()).toBe('select');
    expect(pen.editor.getDrawingDefaults('pen').size).toBe(9);
  });
});

describe('drawing settings in the API', () => {
  test('defaults, and bad values ignored', () => {
    const { container } = fakeContainer();
    const editor = createEditor(container, { document: emptyDoc, toolbar: false });
    expect(editor.getDrawingDefaults('highlighter')).toEqual(DEFAULT_DRAWING.highlighter);
    editor.setDrawingDefaults('pen', { color: '', size: -2, pattern: 'dots' } as never);
    expect(editor.getDrawingDefaults('pen')).toEqual(DEFAULT_DRAWING.pen);
    expect(editor.setDrawingDefaults('pen', { size: 6 })).toEqual({ color: 'auto', size: 6 });
  });
});

describe('the strip in the built-in UI', () => {
  const stripIn = (root: FakeElement) =>
    root.descendants().find((el) => el.getAttribute('aria-label') === 'Tool settings') as
      | (FakeElement & { hidden: boolean })
      | undefined;

  test('shows for a drawing tool with nothing selected; hides for select', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container, { document: emptyDoc });
    const el = stripIn(root);
    expect(el?.hidden).toBe(true);
    editor.setTool('ellipse');
    expect(el?.hidden).toBe(false);
    expect(el?.find('data-id', 'color-#f0666b')).toHaveLength(1);
    editor.setTool('select');
    expect(el?.hidden).toBe(true);
  });

  test('can be turned off', () => {
    const { container, root } = fakeContainer();
    createEditor(container, { document: emptyDoc, ui: { strip: false } });
    expect(stripIn(root)).toBeUndefined();
  });
});
