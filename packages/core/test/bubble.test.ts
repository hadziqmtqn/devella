import { describe, expect, test } from 'vitest';
import {
  createEditor,
  createTranslator,
  type Document,
  type EditorActivity,
  type Element,
  type StrokeElement,
  type TapeElement,
} from '../src';
import { keepAnchor } from '../src/ui/bubble/anchor';
import { bubbleEntries, bubbleKind, sharedKind } from '../src/ui/bubble/contents';
import { type BarEntry, joinGroups } from '../src/ui/bubble/model';
import { ARROW_INSET, BUBBLE_GAP, placeBubble, placeSub, SUB_GAP } from '../src/ui/bubble/place';
import { type FakeElement, fakeContainer } from './fake-dom';
import { line, note, rect, style, table, textBox, todo } from './fixtures';

const t = createTranslator();

function docWith(elements: Element[]): Document {
  return {
    schemaVersion: 2,
    id: 'doc_bubble',
    title: 'Bubble',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
  };
}

const common = { parentId: null, rotation: 0, z: 0, locked: false };
const pen = (id: string): StrokeElement => ({
  ...common,
  id,
  type: 'stroke',
  x: 0,
  y: 0,
  tool: 'pen',
  color: '#e5484d',
  size: 3.5,
  points: [
    [0, 0, 0.5],
    [40, 20, 0.5],
  ],
});
const tape = (id: string): TapeElement => ({
  ...common,
  id,
  type: 'tape',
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

function editorWith(elements: Element[], options: Record<string, unknown> = { toolbar: false }) {
  const { container, root } = fakeContainer();
  const editor = createEditor(container, { document: docWith(elements), ...options });
  return { editor, root };
}

// The ids of what the bubble shows for `ids`, `|` for a separator.
function ids(elements: Element[], selected: string[]): string[] {
  const { editor } = editorWith(elements);
  editor.setSelection(selected);
  const doc = editor.getDocument();
  const els = doc.elements.filter((el) => selected.includes(el.id));
  return bubbleEntries({ editor, t, ids: selected, elements: els }, () => {}).map((e) =>
    e === 'sep' ? '|' : e.id,
  );
}

describe('which bubble a selection gets (the spec table)', () => {
  test('kinds: lines apart from shapes; mixed selections share none', () => {
    expect(bubbleKind(rect('r', 0, 0))).toBe('shape');
    expect(bubbleKind(line('l', 0, 0, 10, 10))).toBe('line');
    expect(sharedKind([rect('a', 0, 0), rect('b', 0, 0)])).toBe('shape');
    expect(sharedKind([rect('a', 0, 0), line('l', 0, 0, 1, 1)])).toBeNull();
    expect(sharedKind([])).toBeNull();
  });

  test('text: font, size, ink; bold, underline, link; list; delete and ⋯', () => {
    expect(ids([textBox('t', 0, 0, 'hi')], ['t'])).toEqual([
      'font',
      'size',
      'ink',
      '|',
      'bold',
      'underline',
      'link',
      '|',
      'list',
      '|',
      'delete',
      '|',
      'more',
    ]);
  });

  test('sticky note: colour and pin first, no ink', () => {
    expect(ids([note('n', 0, 0, 'hi')], ['n'])).toEqual([
      'note-color',
      'pin',
      '|',
      'font',
      'size',
      '|',
      'bold',
      'underline',
      'link',
      '|',
      'list',
      '|',
      'delete',
      '|',
      'more',
    ]);
  });

  test('shape: kinds, stroke, fill, and fill style only when filled', () => {
    const filled = { ...rect('r', 0, 0), fill: '#fde4ec' };
    expect(ids([filled], ['r'])).toEqual([
      'shape-rect',
      'shape-ellipse',
      'shape-diamond',
      '|',
      'stroke',
      'fill',
      'fill-style',
      '|',
      'delete',
      '|',
      'more',
    ]);
    expect(ids([rect('r', 0, 0)], ['r'])).not.toContain('fill-style');
  });

  test('line: line or arrow, line shape, colour, and a label for one line', () => {
    expect(ids([line('l', 0, 0, 100, 0)], ['l'])).toEqual([
      'line-line',
      'line-arrow',
      '|',
      'route',
      'stroke',
      '|',
      'label',
      '|',
      'delete',
      '|',
      'more',
    ]);
  });

  test('to-do: card colour and add task; table: add row, add column, header colour', () => {
    expect(ids([todo('d', 0, 0, 'Plan', [])], ['d'])).toEqual([
      'card-color',
      'add-task',
      '|',
      'delete',
      '|',
      'more',
    ]);
    expect(ids([table('b', 0, 0)], ['b'])).toEqual([
      'add-row',
      'add-column',
      '|',
      'header-color',
      '|',
      'delete',
      '|',
      'more',
    ]);
  });

  test('pen strokes: colour and thickness; tape: colour, pattern, cover', () => {
    expect(ids([pen('p')], ['p'])).toEqual(['ink', 'thickness', '|', 'delete', '|', 'more']);
    expect(ids([tape('w')], ['w'])).toEqual([
      'tape-color',
      'pattern',
      'cover',
      '|',
      'delete',
      '|',
      'more',
    ]);
  });

  test('several blocks: align and group; mixed kinds get no kind settings', () => {
    expect(ids([rect('a', 0, 0), line('l', 0, 0, 9, 9)], ['a', 'l'])).toEqual([
      'align',
      'group',
      '|',
      'delete',
      '|',
      'more',
    ]);
    const grouped = [
      { ...rect('a', 0, 0), groupId: 'g' },
      { ...rect('b', 200, 0), groupId: 'g' },
    ];
    expect(ids(grouped, ['a', 'b'])).toContain('ungroup');
  });

  test('no delete button when every selected block is locked', () => {
    const locked = { ...rect('r', 0, 0), locked: true };
    const entries = ids([locked], ['r']);
    expect(entries).not.toContain('delete');
    expect(entries.at(-1)).toBe('more');
  });

  test('joinGroups puts separators only between groups', () => {
    const b = (id: string): BarEntry => ({
      kind: 'button',
      id,
      label: id,
      face: { text: id },
      run() {},
    });
    const out = joinGroups([[], [b('a')], [], [b('b'), b('c')], []]);
    expect(out.map((e) => (e === 'sep' ? '|' : e.id))).toEqual(['a', '|', 'b', 'c']);
  });
});

describe('what the bubble changes: one undo step each', () => {
  const run = (entries: BarEntry[], chip: string, choice?: string) => {
    const entry = entries.find((e) => e !== 'sep' && e.id === chip);
    if (!entry || entry === 'sep') throw new Error(`no ${chip}`);
    if (entry.kind === 'button') entry.run();
    else if (entry.kind === 'size') entry.apply(Number(choice));
    else if (entry.kind === 'chip') {
      const c = entry.choices.find((x) => x.id === `${chip}-${choice}`);
      if (!c) throw new Error(`no ${choice} in ${chip}`);
      c.run();
    }
  };
  const bubbleOf = (editor: ReturnType<typeof createEditor>, selected: string[]) => {
    editor.setSelection(selected);
    const els = editor.getDocument().elements.filter((el) => selected.includes(el.id));
    return bubbleEntries({ editor, t, ids: selected, elements: els }, () => {});
  };

  test('text size and font, note colour and pin', () => {
    const { editor } = editorWith([textBox('t', 0, 0, 'hi'), note('n', 0, 200, 'yo')]);
    run(bubbleOf(editor, ['t']), 'size', '44');
    expect(editor.getDocument().elements[0]).toMatchObject({ style: { fontSize: 44 } });
    run(bubbleOf(editor, ['t']), 'font', 'Caveat');
    expect(editor.getDocument().elements[0]).toMatchObject({ style: { font: 'Caveat' } });
    run(bubbleOf(editor, ['n']), 'note-color', '#dcecfb');
    run(bubbleOf(editor, ['n']), 'pin');
    expect(editor.getDocument().elements[1]).toMatchObject({ color: '#dcecfb', pinned: true });
    editor.undo();
    expect(editor.getDocument().elements[1]).toMatchObject({ color: '#dcecfb' });
    expect(editor.getDocument().elements[1]).not.toHaveProperty('pinned', true);
  });

  const sizeOf = (entries: BarEntry[]) => {
    const entry = entries.find((e) => e !== 'sep' && e.id === 'size');
    if (!entry || entry === 'sep' || entry.kind !== 'size') throw new Error('no size chip');
    return entry;
  };

  test('the size chip always shows the size in px, never a preset name', () => {
    const { editor } = editorWith([
      { ...textBox('a', 0, 0, 'hi'), style: { ...textBox('a', 0, 0, 'hi').style, fontSize: 32 } },
      {
        ...textBox('b', 0, 200, 'yo'),
        style: { ...textBox('b', 0, 0, 'yo').style, fontSize: 27.5 },
      },
    ]);
    expect(sizeOf(bubbleOf(editor, ['a']))).toMatchObject({ face: { text: '32' }, value: 32 });
    expect(sizeOf(bubbleOf(editor, ['b']))).toMatchObject({
      face: { text: '27.5' },
      value: 27.5,
    });
    expect(sizeOf(bubbleOf(editor, ['a', 'b']))).toMatchObject({
      face: { text: '–' },
      value: undefined,
    });
  });

  test('a slider drag (one gesture) is one undo step; the next drag is another', () => {
    const { editor } = editorWith([textBox('t', 0, 0, 'hi')]);
    const before = editor.getDocument().elements[0];
    const size = sizeOf(bubbleOf(editor, ['t']));
    for (const px of [30, 40, 52]) size.apply(px, 'drag-1');
    expect(editor.getDocument().elements[0]).toMatchObject({ style: { fontSize: 52 } });
    sizeOf(bubbleOf(editor, ['t'])).apply(60, 'drag-2');
    editor.undo();
    expect(editor.getDocument().elements[0]).toMatchObject({ style: { fontSize: 52 } });
    editor.undo();
    expect(editor.getDocument().elements[0]).toEqual(before);
  });

  test('a labelled line gets the label size next to its label button', () => {
    const plain = line('l', 0, 0, 100, 0);
    expect(ids([plain], ['l'])).not.toContain('size');
    const labelled = {
      ...plain,
      label: { text: 'yes', style: { ...style }, verticalAlign: 'middle' as const },
    };
    expect(ids([labelled], ['l'])).toEqual(expect.arrayContaining(['label', 'size']));
    const { editor } = editorWith([labelled]);
    sizeOf(bubbleOf(editor, ['l'])).apply(36);
    expect(editor.getDocument().elements[0]).toMatchObject({ label: { style: { fontSize: 36 } } });
  });

  test('table with an active cell: the inserts beside it instead of Add row and Add column', () => {
    const { editor } = editorWith([table('b', 0, 0)]);
    editor.setActiveTableCell('b', 0, 1);
    const doc = editor.getDocument();
    const entries = bubbleEntries(
      { editor, t, ids: ['b'], elements: doc.elements.filter((el) => el.id === 'b') },
      () => {},
    ).filter((e) => e !== 'sep');
    expect(entries.map((e) => e.id).slice(0, 5)).toEqual([
      'insert-row-above',
      'insert-row-below',
      'insert-column-left',
      'insert-column-right',
      'header-color',
    ]);
    const above = entries[0];
    // Nothing goes above the header row.
    expect(above?.kind === 'button' && above.disabled).toBe(true);
    const left = entries[2];
    if (left?.kind !== 'button') throw new Error('no button');
    expect(left.label).toBe('Insert a column left of the active cell');
    left.run();
    expect(editor.getActiveTableCell()).toEqual({ id: 'b', row: 0, col: 2 });
    const el = editor.getDocument().elements.find((e) => e.id === 'b');
    expect(el?.type === 'table' && el.cells[0]).toEqual(['Name', '', 'Type']);
  });

  test('table header colour: none turns the header row off', () => {
    const { editor } = editorWith([table('b', 0, 0)]);
    run(bubbleOf(editor, ['b']), 'header-color', 'none');
    expect(editor.getDocument().elements[0]).toMatchObject({ header: false });
    run(bubbleOf(editor, ['b']), 'header-color', '#fde4ec');
    expect(editor.getDocument().elements[0]).toMatchObject({ header: true, headerFill: '#fde4ec' });
  });

  test('pen thickness and tape cover', () => {
    const { editor } = editorWith([pen('p'), tape('w')]);
    run(bubbleOf(editor, ['p']), 'thickness', '10');
    run(bubbleOf(editor, ['w']), 'cover');
    const [p, w] = editor.getDocument().elements;
    expect(p).toMatchObject({ size: 10 });
    expect(w).toMatchObject({ cover: true });
  });
});

describe('setTextStyle and setNoteStyle', () => {
  test('text boxes, notes, to-do lists and tables; bad values ignored; one undo step', () => {
    const { editor } = editorWith([
      textBox('t', 0, 0, 'a'),
      todo('d', 0, 100, 'Plan', []),
      table('b', 0, 300),
      rect('r', 400, 0),
    ]);
    const changed = editor.setTextStyle({ font: 'Kalam', fontSize: 32, color: '' }, [
      't',
      'd',
      'b',
      'r',
    ]);
    expect(changed).toEqual(['t', 'd', 'b']);
    for (const el of editor.getDocument().elements.slice(0, 3)) {
      expect(el).toMatchObject({ style: { font: 'Kalam', fontSize: 32, color: 'auto' } });
    }
    expect(editor.setTextStyle({ fontSize: Number.NaN }, ['t'])).toEqual([]);
    editor.undo();
    expect(editor.getDocument().elements[0]).toMatchObject({ style: { font: 'Patrick Hand' } });
    expect(editor.setNoteStyle({ color: '#fff' }, ['t'])).toEqual([]);
  });
});

describe('placing the bubble', () => {
  const host = { width: 1000, height: 700 };
  const size = { width: 200, height: 40 };

  test('centred above the selection, clear of its handles', () => {
    const at = placeBubble({
      box: { x: 400, y: 300, width: 100, height: 80 },
      size,
      host,
      top: 70,
    });
    expect(at).toEqual({ x: 350, y: 300 - 40 - BUBBLE_GAP });
  });

  test('below it when there is no room above; kept inside the editor', () => {
    const at = placeBubble({ box: { x: -50, y: 60, width: 100, height: 80 }, size, host, top: 70 });
    expect(at).toEqual({ x: 8, y: 140 + BUBBLE_GAP });
  });

  test('inside its top when it fills the screen; null off screen', () => {
    const at = placeBubble({ box: { x: 0, y: 50, width: 1000, height: 640 }, size, host, top: 70 });
    expect(at?.y).toBe(70);
    expect(placeBubble({ box: { x: 1200, y: 0, width: 10, height: 10 }, size, host, top: 0 })).toBe(
      null,
    );
  });
});

describe('keeping the bubble still while its block changes', () => {
  const size = { width: 200, height: 38 };
  const box = { x: 300, y: 300, width: 100, height: 40 };
  const anchor = { key: 'a', box, at: { x: 250, y: 224 } };

  test('same context, block grew in place: the bubble stays', () => {
    const grown = { ...box, width: 260, height: 120 };
    expect(keepAnchor(anchor, 'a', grown, size, { width: 1000 }, 8)).toEqual({ x: 250, y: 224 });
  });

  test('a new selection, pan, zoom or resize (another key), or no anchor: placed afresh', () => {
    expect(keepAnchor(anchor, 'b', box, size, { width: 1000 }, 8)).toBeNull();
    expect(keepAnchor(null, 'a', box, size, { width: 1000 }, 8)).toBeNull();
  });

  test('the block left where it was: placed afresh', () => {
    expect(keepAnchor(anchor, 'a', { ...box, x: 700 }, size, { width: 1000 }, 8)).toBeNull();
  });

  test('a bubble that grew stays inside the editor', () => {
    const wide = { width: 900, height: 38 };
    expect(keepAnchor(anchor, 'a', box, wide, { width: 1000 }, 8)).toEqual({ x: 92, y: 224 });
  });
});

describe("placing a chip's sub-bubble", () => {
  const host = { width: 1000, height: 700 };
  const parent = { x: 300, y: 200, width: 240, height: 38 };
  const size = { width: 120, height: 50 };

  test('under the parent, centred on the chip, the arrow at the chip', () => {
    const at = placeSub({ parent, chip: { x: 400, width: 30 }, size, host });
    expect(at).toEqual({ x: 355, y: 200 + 38 + SUB_GAP, up: false, arrow: 60 });
  });

  test('above the parent when there is no room below; the arrow flips', () => {
    const low = { ...parent, y: 640 };
    const at = placeSub({ parent: low, chip: { x: 400, width: 30 }, size, host });
    expect(at).toEqual({ x: 355, y: 640 - 50 - SUB_GAP, up: true, arrow: 60 });
  });

  test('kept within the editor; the arrow still points at the chip', () => {
    const left = placeSub({ parent, chip: { x: 2, width: 30 }, size, host });
    expect(left.x).toBe(8);
    expect(left.arrow).toBe(ARROW_INSET);
    const right = placeSub({ parent, chip: { x: 960, width: 30 }, size, host });
    expect(right.x).toBe(1000 - 120 - 8);
    expect(right.arrow).toBe(975 - 872);
    const far = placeSub({ parent, chip: { x: 990, width: 10 }, size, host });
    expect(far.arrow).toBe(120 - ARROW_INSET);
  });

  test('it never moves the parent: the parent is placed from its main row only', () => {
    const box = { x: 400, y: 300, width: 100, height: 80 };
    const before = placeBubble({ box, size: { width: 200, height: 38 }, host, top: 70 });
    placeSub({ parent, chip: { x: 400, width: 30 }, size, host });
    expect(placeBubble({ box, size: { width: 200, height: 38 }, host, top: 70 })).toEqual(before);
  });
});

describe('placing the bubble beside the Pages panel', () => {
  test('moves right of an open panel it would cover', () => {
    const host = { width: 1000, height: 700 };
    const size = { width: 200, height: 40 };
    const panel = { x: 12, y: 70, width: 236, height: 500 };
    const box = { x: 40, y: 300, width: 100, height: 80 };
    expect(placeBubble({ box, size, host, top: 70, panel })?.x).toBe(256);
    expect(placeBubble({ box, size, host, top: 70, panel: null })?.x).toBe(8);
  });

  test('moves left of the settings panel at the right', () => {
    const host = { width: 1000, height: 700 };
    const size = { width: 200, height: 40 };
    const rightPanel = { x: 736, y: 64, width: 252, height: 500 };
    const box = { x: 760, y: 300, width: 100, height: 80 };
    expect(placeBubble({ box, size, host, top: 70, rightPanel })?.x).toBe(528);
    expect(placeBubble({ box, size, host, top: 70, rightPanel: null })?.x).toBe(710);
  });
});

describe('the API the bubble places and hides itself by', () => {
  test('getScreenBounds follows the pan and zoom', () => {
    const { editor } = editorWith([rect('r', 100, 50, 100, 60)]);
    expect(editor.getScreenBounds(['r'])).toEqual({ x: 100, y: 50, width: 100, height: 60 });
    editor.setViewport({ x: 10, y: 20, zoom: 2 });
    expect(editor.getScreenBounds(['r'])).toEqual({ x: 210, y: 120, width: 200, height: 120 });
    expect(editor.getScreenBounds(['nope'])).toBeNull();
  });

  test('activity: typing starts and ends', () => {
    const { editor } = editorWith([textBox('t', 0, 0, 'hi')]);
    const heard: EditorActivity[] = [];
    editor.on('activity', (a) => heard.push({ ...a }));
    expect(editor.getActivity()).toEqual({
      ...{ typing: null, placing: null, dragging: false, opening: null },
    });
    editor.editText('t');
    expect(editor.getActivity().typing).toBe('t');
    editor.load(docWith([]));
    expect(editor.getActivity().typing).toBeNull();
    expect(heard).toEqual([
      // A block already there: no tool shows as placing it.
      { typing: 't', placing: null, dragging: false, opening: null },
      { typing: null, placing: null, dragging: false, opening: null },
    ]);
  });
});

describe('the bubble in the built-in UI', () => {
  const bubbleIn = (root: FakeElement) =>
    root.descendants().find((el) => el.getAttribute('aria-label') === 'Quick settings') as
      | (FakeElement & { hidden: boolean })
      | undefined;

  test('shows for a selection, hides without one, and can be turned off', () => {
    const { editor, root } = editorWith([rect('r', 0, 0)], {});
    const el = bubbleIn(root);
    expect(el?.hidden).toBe(true);
    editor.setSelection(['r']);
    expect(el?.hidden).toBe(false);
    expect(el?.find('data-id', 'delete')).toHaveLength(1);
    editor.setSelection([]);
    expect(el?.hidden).toBe(true);
    expect(bubbleIn(editorWith([], { ui: { bubble: false } }).root)).toBeUndefined();
    expect(bubbleIn(editorWith([], { toolbar: false }).root)).toBeUndefined();
  });

  test('hides while typing', () => {
    const { editor, root } = editorWith([textBox('t', 0, 0, 'hi')], {});
    editor.setSelection(['t']);
    const el = bubbleIn(root);
    expect(el?.hidden).toBe(false);
    editor.editText('t');
    expect(el?.hidden).toBe(true);
  });
});

const filled = (id: string): Element => ({ ...rect(id, 0, 0), fill: '#fde4ec' });

describe('sub-bubbles: what they hold', () => {
  const chipOf = (elements: Element[], selected: string[], id: string) => {
    const { editor } = editorWith(elements);
    const els = editor.getDocument().elements.filter((el) => selected.includes(el.id));
    const entry = bubbleEntries({ editor, t, ids: selected, elements: els }, () => {}).find(
      (e) => e !== 'sep' && e.id === id,
    );
    if (!entry || entry === 'sep' || entry.kind !== 'chip') throw new Error(`no chip ${id}`);
    return entry;
  };

  test('the font menu is a list, each name in its own font, the one in use checked', () => {
    const font = chipOf([textBox('t', 0, 0, 'hi')], ['t'], 'font');
    expect(font.list).toBe(true);
    expect(font.choices.map((c) => c.face)).toContainEqual({ text: 'Caveat', font: 'Caveat' });
    expect(font.choices.filter((c) => c.checked).map((c) => c.label)).toEqual(['Patrick Hand']);
  });

  test('fill style, tape pattern and align show icons, named for assistive technology', () => {
    const fill = chipOf([filled('r')], ['r'], 'fill-style');
    expect(fill.choices.map((c) => c.face)).toEqual([
      { icon: 'fill-solid' },
      { icon: 'fill-hachure' },
      { icon: 'fill-cross' },
      { icon: 'fill-dots' },
    ]);
    expect(fill.choices.map((c) => c.label)).toEqual(['Solid', 'Hachure', 'Cross-hatch', 'Dots']);
    const pattern = chipOf([tape('w')], ['w'], 'pattern');
    expect(pattern.choices.map((c) => c.face)).toEqual([
      { icon: 'pattern-plain' },
      { icon: 'pattern-stripes' },
      { icon: 'pattern-dots' },
      { icon: 'pattern-grid' },
    ]);
    const align = chipOf([rect('a', 0, 0), rect('b', 300, 0)], ['a', 'b'], 'align');
    expect(align.face).toEqual({ icon: 'align-left' });
    expect(align.choices.every((c) => 'icon' in c.face)).toBe(true);
    expect(align.choices.map((c) => c.label)).toContain('Top');
  });
});

describe('sub-bubbles in the built-in UI', () => {
  const bubbleIn = (root: FakeElement) =>
    root.descendants().find((el) => el.getAttribute('aria-label') === 'Quick settings') as
      | (FakeElement & { hidden: boolean })
      | undefined;

  test('a chip opens its choices in a sub-bubble, not in the bar; a choice closes it', () => {
    const { editor, root } = editorWith([filled('r')], {});
    editor.setSelection(['r']);
    const bar = bubbleIn(root);
    if (!bar) throw new Error('no bubble');
    const main = bar.children[0] as FakeElement;
    const sub = bar.children[1] as FakeElement & { hidden: boolean; id: string };
    const chip = bar.find('data-id', 'fill-style')[0] as FakeElement;
    expect(sub.hidden).toBe(true);
    expect(chip.getAttribute('aria-controls')).toBe(sub.id);
    const before = [...main.childNodes];
    chip.dispatch({ type: 'click', detail: 1 });
    expect(sub.hidden).toBe(false);
    expect(chip.getAttribute('aria-expanded')).toBe('true');
    expect(sub.getAttribute('data-row')).toBe('fill-style');
    // The main row is not drawn again: the bar keeps its size and its place.
    expect(main.childNodes).toEqual(before);
    expect(main.find('data-id', 'fill-style-hachure')).toHaveLength(0);
    const hachure = sub.find('data-id', 'fill-style-hachure')[0] as FakeElement;
    expect(hachure.getAttribute('aria-label')).toBe('Hachure');
    expect(hachure.find('data-icon', 'fill-hachure')).toHaveLength(1);
    // Switching to another chip.
    (bar.find('data-id', 'stroke')[0] as FakeElement).dispatch({ type: 'click', detail: 1 });
    expect(sub.getAttribute('data-row')).toBe('stroke');
    expect(chip.getAttribute('aria-expanded')).toBe('false');
    (bar.find('data-id', 'fill-style')[0] as FakeElement).dispatch({ type: 'click', detail: 1 });
    (sub.find('data-id', 'fill-style-hachure')[0] as FakeElement).dispatch({ type: 'click' });
    expect(editor.getDocument().elements[0]).toMatchObject({ fillStyle: 'hachure' });
    expect(sub.hidden).toBe(true);
  });
});
