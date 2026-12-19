// The built-in context menu's model: the registry's bands and separators, which items each target
// and selection gets (and when they are disabled or ticked), what running them does through the
// editor API, and the pure parts: shortcuts, placement and keyboard navigation.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  type ContextMenuEvent,
  type ContextTarget,
  createEditor,
  createTranslator,
  type Document,
  type Editor,
  type Element,
  type ExportRequest,
  type ShapeElement,
  type TableElement,
  type TapeElement,
  type TextElement,
  type TodoElement,
} from '../src';
import { addBuiltInSections } from '../src/ui/context-menu/items';
import { menuKey } from '../src/ui/context-menu/keys';
import {
  isItem,
  type MenuContext,
  type MenuEntry,
  type MenuItem,
  SEPARATOR,
} from '../src/ui/context-menu/model';
import { first, last, step, typeahead } from '../src/ui/context-menu/navigation';
import { keepClear, placeMenu, placeSubmenu } from '../src/ui/context-menu/placement';
import { BANDS, MenuRegistry, tidy } from '../src/ui/context-menu/registry';
import { renderMenu } from '../src/ui/context-menu/render';
import { ariaShortcut, formatShortcut, isApple, SHORTCUTS } from '../src/ui/context-menu/shortcuts';
import { FakeDocument, fakeContainer } from './fake-dom';
import { line, note, rect, table, textBox, todo } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const t = createTranslator();

function docWith(elements: Element[], extra: Partial<Document> = {}): Document {
  return {
    schemaVersion: 2,
    id: 'doc_ctx',
    title: 'Menu',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
    ...extra,
  };
}

function mount(elements: Element[] = []): Editor {
  const { container } = fakeContainer();
  return createEditor(container, { document: docWith(elements), toolbar: false });
}

const registry = new MenuRegistry();
addBuiltInSections(registry);

/** The menu for `target`, opened at world (and screen) point `at`. */
function menuFor(
  editor: Editor,
  target: ContextTarget,
  at = { x: 500, y: 400 },
  renamed: string[] = [],
  settings?: MenuContext['settings'],
  exportDialog?: MenuContext['exportDialog'],
): MenuEntry[] {
  const doc = editor.getDocument();
  const ids = new Set(target.kind === 'selection' ? target.ids : []);
  const event: ContextMenuEvent = { screen: at, world: at, target, source: 'pointer' };
  const context: MenuContext = {
    editor,
    t,
    event,
    doc,
    elements: doc.elements.filter((el) => ids.has(el.id)),
    element:
      target.kind === 'selection'
        ? (doc.elements.find((el) => el.id === target.element) ?? null)
        : null,
    sheet: target.kind === 'page' ? (doc.sheets.find((s) => s.id === target.sheet) ?? null) : null,
    rename: (id) => renamed.push(id),
    ...(settings ? { settings } : {}),
    ...(exportDialog ? { exportDialog } : {}),
  };
  return registry.build(context);
}

const selection = (ids: string[], cell?: { row: number; col: number }): ContextTarget => ({
  kind: 'selection',
  ids,
  element: ids[0] as string,
  ...(cell ? { cell } : {}),
});

/** Item ids, separators as `|`, submenus not opened. */
const outline = (entries: readonly MenuEntry[]) =>
  entries.map((e) => (isItem(e) ? e.id : '|')).join(' ');

/** The item with id `id`, in submenus too. */
function find(entries: readonly MenuEntry[], id: string): MenuItem {
  for (const entry of entries) {
    if (!isItem(entry)) continue;
    if (entry.id === id) return entry;
    if (entry.submenu) {
      try {
        return find(entry.submenu, id);
      } catch {}
    }
  }
  throw new Error(`No item ${id}`);
}

const run = (entries: readonly MenuEntry[], id: string) => find(entries, id).run?.();

describe('MenuRegistry', () => {
  const ctx = (kind: ContextTarget['kind']) =>
    ({ event: { target: kind === 'selection' ? selection(['a']) : { kind } } }) as MenuContext;
  const item = (id: string): MenuItem => ({ id, label: id });

  test('orders sections by band, then order, then when added, with a separator between bands', () => {
    const r = new MenuRegistry();
    r.add({ id: 'del', target: 'canvas', band: 50, items: () => [item('delete')] });
    r.add({ id: 'b', target: 'canvas', band: 10, order: 2, items: () => [item('b')] });
    r.add({ id: 'a', target: 'canvas', band: 10, order: 1, items: () => [item('a')] });
    r.add({ id: 'a2', target: 'canvas', band: 10, order: 1, items: () => [item('a2')] });
    r.add({ id: 'other', target: 'page', band: 10, items: () => [item('page')] });
    r.add({ id: 'empty', target: 'canvas', band: 30, items: () => null });
    expect(outline(r.build(ctx('canvas')))).toBe('a a2 b | delete');
  });

  test('refuses a second section with the same id, and can take one out', () => {
    const r = new MenuRegistry();
    const off = r.add({ id: 'x', target: 'canvas', band: 1, items: () => [item('x')] });
    expect(() => r.add({ id: 'x', target: 'canvas', band: 1, items: () => [] })).toThrow();
    off();
    expect(r.build(ctx('canvas'))).toEqual([]);
  });

  test('tidy drops separators at the ends and doubled ones, in submenus too', () => {
    const entries: MenuEntry[] = [
      SEPARATOR,
      item('a'),
      SEPARATOR,
      SEPARATOR,
      { ...item('s'), submenu: [SEPARATOR, item('x'), SEPARATOR] },
      SEPARATOR,
    ];
    const out = tidy(entries);
    expect(outline(out)).toBe('a | s');
    expect(outline(find(out, 's').submenu ?? [])).toBe('x');
  });

  test('later issues can add to a band, between built-in items', () => {
    const r = new MenuRegistry();
    addBuiltInSections(r);
    r.add({
      id: 'later-item',
      target: 'selection',
      band: BANDS.selection.edit,
      order: 30,
      items: () => [item('sticker')],
    });
    const editor = mount([rect('a', 0, 0)]);
    const doc = editor.getDocument();
    const event: ContextMenuEvent = {
      screen: { x: 0, y: 0 },
      world: { x: 0, y: 0 },
      target: selection(['a']),
      source: 'pointer',
    };
    const entries = r.build({
      editor,
      t,
      event,
      doc,
      elements: doc.elements,
      element: doc.elements[0] ?? null,
      sheet: null,
      rename() {},
    });
    expect(outline(entries)).toContain('| cut copy paste sticker duplicate |');
  });
});

describe('selection menus', () => {
  test('a shape: its own items first, then the shared ones, Delete last', () => {
    const editor = mount([rect('a', 0, 0)]);
    expect(outline(menuFor(editor, selection(['a'])))).toBe(
      'edit-label change-shape stroke-style sloppiness edges fill-style | cut copy paste duplicate | copy-to move-to | style | arrange | lock | delete',
    );
    const del = find(menuFor(editor, selection(['a'])), 'delete');
    expect(del).toMatchObject({ danger: true, shortcut: SHORTCUTS.delete });
  });

  test('text boxes and notes: Edit text, Convert to and Handwriting feel', () => {
    const editor = mount([textBox('t', 0, 0, 'Hi'), note('n', 0, 200, 'Yo')]);
    expect(outline(menuFor(editor, selection(['t'])))).toMatch(
      /^edit-text list format highlight convert handwriting \| cut copy paste duplicate/,
    );
    const feel = find(menuFor(editor, selection(['t'])), 'handwriting');
    expect(feel.submenu?.map((e) => isItem(e) && [e.id, e.checked])).toEqual([
      ['handwriting-false', true],
      ['handwriting-true', false],
    ]);
    run(menuFor(editor, selection(['t'])), 'handwriting-true');
    expect((editor.getDocument().elements[0] as TextElement).style.natural).toBe(true);
    run(menuFor(editor, selection(['t'])), 'handwriting-false');
    expect((editor.getDocument().elements[0] as TextElement).style.natural).toBeUndefined();
    const convert = find(menuFor(editor, selection(['n'])), 'convert');
    expect(convert.submenu?.map((e) => isItem(e) && [e.id, e.checked])).toEqual([
      ['convert-text', false],
      ['convert-note', true],
      ['convert-todo', false],
    ]);
    run(menuFor(editor, selection(['n'])), 'convert-todo');
    expect(editor.getDocument().elements[1]?.type).toBe('todo');
  });

  test('text boxes and notes: List, Format and Highlight format the whole block', () => {
    const editor = mount([textBox('t', 0, 0, 'one\ntwo'), note('n', 0, 200, '• **Yo**')]);
    const text = (i: number) => (editor.getDocument().elements[i] as TextElement).text;
    const ticks = (entries: readonly MenuEntry[], id: string) =>
      find(entries, id)
        .submenu?.filter(isItem)
        .map((e) => [e.id, e.check, e.checked]);

    // The current format is ticked: plain text, and a bold bulleted note.
    expect(ticks(menuFor(editor, selection(['t'])), 'list')).toEqual([
      ['list-none', 'radio', true],
      ['list-bullet', 'radio', false],
      ['list-number', 'radio', false],
      ['list-check', 'radio', false],
    ]);
    expect(ticks(menuFor(editor, selection(['n'])), 'list')?.[1]).toEqual([
      'list-bullet',
      'radio',
      true,
    ]);
    expect(ticks(menuFor(editor, selection(['n'])), 'format')).toEqual([
      ['format-bold', 'checkbox', true],
      ['format-underline', 'checkbox', false],
    ]);
    const highlight = find(menuFor(editor, selection(['t'])), 'highlight').submenu ?? [];
    expect(outline(highlight)).toBe(
      'highlight-yellow highlight-pink highlight-green highlight-purple highlight-orange | highlight-none',
    );
    expect(find(highlight, 'highlight-yellow').swatch).toBe('#ffe27a');
    expect(find(highlight, 'highlight-none').checked).toBe(true);

    // Bold and underline show the text shortcuts.
    const format = menuFor(editor, selection(['t']));
    expect(find(format, 'format-bold').shortcut).toEqual({ key: 'B', mod: true });
    expect(find(format, 'format-underline').shortcut).toEqual({ key: 'U', mod: true });
    expect(find(format, 'list-bullet').shortcut).toEqual({ key: '8', mod: true, shift: true });

    // Each applies to all of the block's text, one undo step each.
    run(menuFor(editor, selection(['t'])), 'list-bullet');
    expect(text(0)).toBe('• one\n• two');
    run(menuFor(editor, selection(['t'])), 'format-bold');
    expect(text(0)).toBe('• **one**\n• **two**');
    expect(find(menuFor(editor, selection(['t'])), 'format-bold').checked).toBe(true);
    run(menuFor(editor, selection(['t'])), 'highlight-pink');
    expect(find(menuFor(editor, selection(['t'])), 'highlight-pink').checked).toBe(true);
    run(menuFor(editor, selection(['t'])), 'highlight-none');
    expect(find(menuFor(editor, selection(['t'])), 'highlight-none').checked).toBe(true);
    editor.undo();
    expect(find(menuFor(editor, selection(['t'])), 'highlight-pink').checked).toBe(true);
    editor.undo();
    editor.undo();
    expect(text(0)).toBe('• one\n• two');
    editor.undo();
    expect(text(0)).toBe('one\ntwo');
    // Bold again on bold text takes it off.
    run(menuFor(editor, selection(['n'])), 'format-bold');
    expect(text(1)).toBe('• Yo');
  });

  test('List, Format and Highlight are disabled on a locked block', () => {
    const editor = mount([{ ...textBox('t', 0, 0, 'Hi'), locked: true }]);
    const entries = menuFor(editor, selection(['t']));
    for (const id of ['list', 'format', 'highlight']) expect(find(entries, id).disabled).toBe(true);
  });

  test('lines: Convert to line or arrow and Line shape, no fill or edges', () => {
    const editor = mount([line('l', 0, 0, 100, 0)]);
    const entries = menuFor(editor, selection(['l']));
    expect(outline(entries)).toMatch(
      /^edit-label convert-line stroke-style sloppiness line-shape \|/,
    );
    expect(find(entries, 'line-kind-arrow').checked).toBe(true);
    run(entries, 'route-elbow');
    expect((editor.getDocument().elements[0] as ShapeElement).route).toBe('elbow');
    run(menuFor(editor, selection(['l'])), 'line-kind-line');
    expect((editor.getDocument().elements[0] as ShapeElement).shape).toBe('line');
  });

  test('several shapes and lines share the style items; a mix with other blocks has none', () => {
    const editor = mount([rect('a', 0, 0), line('l', 0, 100, 100, 100), note('n', 300, 0, 'x')]);
    expect(outline(menuFor(editor, selection(['a', 'l'])))).toMatch(
      /^stroke-style sloppiness \| cut copy paste duplicate/,
    );
    run(menuFor(editor, selection(['a', 'l'])), 'dash-dotted');
    const [a, l] = editor.getDocument().elements as ShapeElement[];
    expect([a?.strokeDash, l?.strokeDash]).toEqual(['dotted', 'dotted']);
    expect(find(menuFor(editor, selection(['a', 'l'])), 'dash-dotted').checked).toBe(true);
    expect(outline(menuFor(editor, selection(['a', 'n'])))).toMatch(/^cut copy paste duplicate \|/);
  });

  test('shapes: Change shape, Edges for rectangles only, Fill style', () => {
    const editor = mount([rect('a', 0, 0), { ...rect('e', 200, 0), shape: 'ellipse' }]);
    expect(outline(menuFor(editor, selection(['e'])))).not.toContain('edges');
    run(menuFor(editor, selection(['a'])), 'shape-diamond');
    run(menuFor(editor, selection(['e'])), 'fill-hachure');
    const [a, e] = editor.getDocument().elements as ShapeElement[];
    expect(a?.shape).toBe('diamond');
    expect(e?.fillStyle).toBe('hachure');
  });

  test('to-do lists: list actions disabled when they would do nothing', () => {
    const editor = mount([
      todo('d', 0, 0, 'Plan', [
        ['a', true],
        ['b', true],
      ]),
    ]);
    const entries = menuFor(editor, selection(['d']));
    expect(outline(entries)).toBe(
      'edit-list add-task check-all uncheck-all remove-done check-style convert | cut copy paste duplicate | copy-to move-to | style | arrange | lock | delete',
    );
    expect(find(entries, 'check-all').disabled).toBe(true);
    expect(find(entries, 'uncheck-all').disabled).toBe(false);
    run(entries, 'uncheck-all');
    expect((editor.getDocument().elements[0] as TodoElement).items.every((i) => !i.done)).toBe(
      true,
    );
    run(menuFor(editor, selection(['d'])), 'check-style-box');
    expect((editor.getDocument().elements[0] as TodoElement).checkStyle).toBe('box');
    run(menuFor(editor, selection(['d'])), 'add-task');
    expect((editor.getDocument().elements[0] as TodoElement).items).toHaveLength(3);
  });

  test('table cells: the cell under the pointer', () => {
    const editor = mount([table('t', 0, 0, 2)]);
    const entries = menuFor(editor, selection(['t'], { row: 1, col: 0 }));
    expect(outline(entries)).toMatch(
      /^edit-cell insert move delete-row delete-column equalize-columns header-row clear-cell \|/,
    );
    expect(find(entries, 'header-row')).toMatchObject({ check: 'checkbox', checked: true });
    run(entries, 'insert-row-below');
    let el = editor.getDocument().elements[0] as TableElement;
    expect(el.cells.map((r) => r[0])).toEqual(['Name', 'col0', '', 'col1']);
    run(menuFor(editor, selection(['t'], { row: 1, col: 0 })), 'clear-cell');
    el = editor.getDocument().elements[0] as TableElement;
    expect(el.cells[1]?.[0]).toBe('');
    // Nothing goes above the header row, and an empty cell has nothing to clear.
    const header = menuFor(editor, selection(['t'], { row: 0, col: 0 }));
    expect(find(header, 'insert-row-above').disabled).toBe(true);
    expect(find(menuFor(editor, selection(['t'], { row: 1, col: 0 })), 'clear-cell').disabled).toBe(
      true,
    );
    // Move: not above the header, nor past the edges; the row goes with the cell under the pointer.
    expect(find(header, 'move-row-down').disabled).toBe(true);
    const first = menuFor(editor, selection(['t'], { row: 1, col: 0 }));
    expect(find(first, 'move-row-up').disabled).toBe(true);
    expect(find(first, 'move-column-left').disabled).toBe(true);
    const last = menuFor(editor, selection(['t'], { row: 3, col: 0 }));
    expect(find(last, 'move-row-down').disabled).toBe(true);
    run(last, 'move-row-up');
    el = editor.getDocument().elements[0] as TableElement;
    expect(el.cells.map((r) => r[0])).toEqual(['Name', '', 'col1', '']);
    run(menuFor(editor, selection(['t'], { row: 1, col: 0 })), 'move-column-right');
    el = editor.getDocument().elements[0] as TableElement;
    expect(el.cells[0]).toEqual(['Type', 'Name']);
    // Without a cell (a table among other blocks) there are no cell items.
    expect(outline(menuFor(editor, selection(['t'])))).toMatch(/^cut copy paste duplicate/);
  });

  test('Duplicate, Arrange, Lock and Delete act on the selection', () => {
    const editor = mount([rect('a', 0, 0), rect('b', 10, 10)]);
    run(menuFor(editor, selection(['a'])), 'arrange-front');
    expect(editor.getDocument().elements.find((e) => e.id === 'a')?.z).toBe(1);
    run(menuFor(editor, selection(['a'])), 'lock');
    const locked = menuFor(editor, selection(['a']));
    expect(find(locked, 'lock').checked).toBe(true);
    expect(find(locked, 'delete').disabled).toBe(true);
    expect(find(locked, 'move-to').disabled).toBe(true);
    run(locked, 'lock');
    run(menuFor(editor, selection(['a'])), 'duplicate');
    expect(editor.getDocument().elements).toHaveLength(3);
    run(menuFor(editor, selection(['b'])), 'delete');
    expect(editor.getDocument().elements.map((e) => e.id)).not.toContain('b');
  });

  test('Copy to and Move to list the pages and the canvas', () => {
    const editor = mount();
    const p1 = editor.addSheet({ size: 'a5', x: 0, y: 0 });
    const p2 = editor.addSheet({ size: 'a5', x: 800, y: 0 });
    editor.load({
      ...structuredClone(editor.getDocument()),
      elements: [{ ...rect('a', 10, 10), parentId: p1 }],
    });
    const entries = menuFor(editor, selection(['a']));
    expect(outline(find(entries, 'move-to').submenu ?? [])).toBe(
      `move-to-${p1} move-to-${p2} | move-to-canvas`,
    );
    expect(find(entries, `move-to-${p1}`).disabled).toBe(true);
    expect(find(entries, `copy-to-${p1}`).disabled).toBe(false);
    run(entries, `move-to-${p2}`);
    expect(editor.getDocument().elements[0]?.parentId).toBe(p2);
    run(menuFor(editor, selection(['a'])), 'copy-to-canvas');
    expect(editor.getDocument().elements.filter((e) => e.parentId === null)).toHaveLength(1);
  });
});

describe('washi tape', () => {
  const tape = (id: string, extra: Partial<TapeElement> = {}): TapeElement => ({
    id,
    type: 'tape',
    parentId: null,
    x: 100,
    y: 100,
    rotation: 0,
    z: 0,
    locked: false,
    color: '#F4B6C6',
    size: 26,
    pattern: 'plain',
    seed: 7,
    points: [
      [0, 0],
      [200, 0],
    ],
    ...extra,
  });

  test('cover or see-through, color, pattern and width, the shared value ticked', () => {
    const editor = mount([tape('a'), tape('b', { cover: true })]);
    const menu = menuFor(editor, selection(['a', 'b']));
    expect(outline(menu)).toMatch(
      /^tape-cover tape-see-through tape-color tape-pattern tape-width \| cut /,
    );
    // One is a cover and one is not: neither is ticked.
    expect([find(menu, 'tape-cover').checked, find(menu, 'tape-see-through').checked]).toEqual([
      false,
      false,
    ]);
    expect(find(menu, 'tape-color-#f4b6c6').checked).toBe(true);
    expect(find(menu, 'tape-pattern-plain').checked).toBe(true);
    expect(find(menu, 'tape-width-26').checked).toBe(true);
    expect(find(menu, 'tape-width').submenu?.map((e) => (isItem(e) ? e.label : ''))).toEqual([
      '18',
      '26',
      '36',
      '48',
    ]);
    expect(find(menu, 'tape-pattern').submenu?.map((e) => (isItem(e) ? e.label : ''))).toEqual([
      'Plain',
      'Stripes',
      'Dots',
      'Grid',
    ]);
  });

  test('each choice restyles every strip in one undo step', () => {
    const editor = mount([tape('a'), tape('b')]);
    const tapes = () => editor.getDocument().elements as readonly TapeElement[];
    run(menuFor(editor, selection(['a', 'b'])), 'tape-cover');
    expect(tapes().map((el) => el.cover)).toEqual([true, true]);
    run(menuFor(editor, selection(['a', 'b'])), 'tape-pattern-dots');
    run(menuFor(editor, selection(['a', 'b'])), 'tape-width-36');
    expect(tapes().map((el) => [el.pattern, el.size])).toEqual([
      ['dots', 36],
      ['dots', 36],
    ]);
    expect(find(menuFor(editor, selection(['a'])), 'tape-cover').checked).toBe(true);
    editor.undo();
    expect(tapes().map((el) => el.size)).toEqual([26, 26]);
    expect(tapes().map((el) => el.pattern)).toEqual(['dots', 'dots']);
  });

  test('locked tape shows the items disabled; mixed with other blocks, no tape items', () => {
    const locked = mount([tape('a', { locked: true })]);
    const menu = menuFor(locked, selection(['a']));
    for (const id of [
      'tape-cover',
      'tape-see-through',
      'tape-color',
      'tape-pattern',
      'tape-width',
    ]) {
      expect(find(menu, id).disabled, id).toBe(true);
    }
    const mixed = mount([tape('a'), rect('r', 0, 0)]);
    expect(outline(menuFor(mixed, selection(['a', 'r'])))).not.toContain('tape-');
  });
});

describe('clipboard, style, align and group items', () => {
  const locked = (el: Element): Element => ({ ...el, locked: true });

  test('Cut, Copy and Paste come before Duplicate, with their shortcuts; Paste waits for a copy', () => {
    const editor = mount([rect('a', 0, 0)]);
    const entries = menuFor(editor, selection(['a']));
    expect(outline(entries)).toMatch(/\| cut copy paste duplicate \|/);
    expect(find(entries, 'cut')).toMatchObject({ label: 'Cut', shortcut: SHORTCUTS.cut });
    expect(find(entries, 'copy')).toMatchObject({ label: 'Copy', shortcut: SHORTCUTS.copy });
    expect(find(entries, 'paste')).toMatchObject({ label: 'Paste', shortcut: SHORTCUTS.paste });
    expect(find(entries, 'paste').disabled).toBe(true);
    run(entries, 'copy');
    expect(find(menuFor(editor, selection(['a'])), 'paste').disabled).toBe(false);
  });

  test('Style: Copy style for one block; Paste style disabled until a style was copied', () => {
    const editor = mount([rect('a', 0, 0), rect('b', 200, 0)]);
    const entries = menuFor(editor, selection(['a']));
    expect(outline(find(entries, 'style').submenu ?? [])).toBe('copy-style paste-style');
    expect(find(entries, 'paste-style').disabled).toBe(true);
    expect(find(menuFor(editor, selection(['a', 'b'])), 'copy-style').disabled).toBe(true);
    run(entries, 'copy-style');
    expect(find(menuFor(editor, selection(['b'])), 'paste-style').disabled).toBe(false);
  });

  test('Align with two blocks or more, Distribute needs three; Group, not Ungroup', () => {
    const editor = mount([rect('a', 0, 0), rect('b', 200, 50), rect('c', 400, 100)]);
    expect(outline(menuFor(editor, selection(['a'])))).not.toMatch(/align|distribute|group/);
    const two = menuFor(editor, selection(['a', 'b']));
    expect(outline(two)).toMatch(/\| align distribute \| group \|/);
    expect(outline(find(two, 'align').submenu ?? [])).toBe(
      'align-left align-center align-right align-top align-middle align-bottom',
    );
    expect(find(two, 'align').disabled).toBeFalsy();
    expect(find(two, 'distribute').disabled).toBe(true);
    expect(find(two, 'group')).toMatchObject({ shortcut: SHORTCUTS.group });
    expect(outline(find(two, 'distribute').submenu ?? [])).toBe(
      'distribute-horizontal distribute-vertical',
    );
    const three = menuFor(editor, selection(['a', 'b', 'c']));
    expect(find(three, 'distribute').disabled).toBeFalsy();
    run(three, 'align-top');
    expect(editor.getDocument().elements.map((e) => e.y)).toEqual([0, 0, 0]);
  });

  test('a group: Ungroup with its shortcut; it aligns as one block', () => {
    const editor = mount([
      { ...rect('a', 0, 0), groupId: 'g' },
      { ...rect('b', 200, 0), groupId: 'g' },
    ]);
    const entries = menuFor(editor, selection(['a', 'b']));
    expect(find(entries, 'ungroup')).toMatchObject({ shortcut: SHORTCUTS.ungroup });
    expect(outline(entries)).not.toMatch(/\bgroup\b|align/);
    run(entries, 'ungroup');
    expect(editor.getDocument().elements.some((e) => e.groupId)).toBe(false);
  });

  test('locked blocks keep Copy but disable Cut, Align, Distribute and Group', () => {
    const editor = mount([
      locked(rect('a', 0, 0)),
      locked(rect('b', 200, 50)),
      locked(rect('c', 400, 100)),
    ]);
    const entries = menuFor(editor, selection(['a', 'b', 'c']));
    expect(find(entries, 'copy').disabled).toBeFalsy();
    expect(find(entries, 'cut').disabled).toBe(true);
    expect(find(entries, 'align').disabled).toBe(true);
    expect(find(entries, 'distribute').disabled).toBe(true);
    expect(find(entries, 'group').disabled).toBe(true);
  });

  test('with one block unlocked, the rest line up to the locked ones', () => {
    const editor = mount([locked(rect('a', 0, 0)), rect('b', 200, 50)]);
    const entries = menuFor(editor, selection(['a', 'b']));
    expect(find(entries, 'cut').disabled).toBe(false);
    expect(find(entries, 'align').disabled).toBe(false);
    expect(find(entries, 'group').disabled).toBe(false);
    run(entries, 'align-top');
    expect(editor.getDocument().elements.map((e) => [e.id, e.y])).toEqual([
      ['a', 0],
      ['b', 0],
    ]);
  });

  test('Paste here is first on a page and on the canvas, disabled until something was copied', () => {
    const editor = mount([rect('a', 0, 0)]);
    const sheet = editor.addSheet({ size: 'a5', x: 800, y: 0 });
    const onPage = menuFor(editor, { kind: 'page', sheet }, { x: 900, y: 100 });
    const onCanvas = menuFor(editor, { kind: 'canvas' }, { x: 300, y: 600 });
    expect(outline(onPage)).toMatch(/^paste-here /);
    expect(outline(onCanvas)).toMatch(/^paste-here /);
    expect(find(onPage, 'paste-here')).toMatchObject({ label: 'Paste here', disabled: true });
    expect(find(onCanvas, 'paste-here').disabled).toBe(true);
    editor.copyElements(['a']);
    expect(find(menuFor(editor, { kind: 'canvas' }), 'paste-here').disabled).toBe(false);
  });

  test('Paste here puts the copy at the right-clicked spot, on the page there', async () => {
    const editor = mount([rect('a', 0, 0)]);
    const sheet = editor.addSheet({ size: 'a5', x: 800, y: 0 });
    editor.copyElements(['a']);
    run(menuFor(editor, { kind: 'page', sheet }, { x: 900, y: 100 }), 'paste-here');
    await vi.runAllTimersAsync();
    const pasted = editor.getDocument().elements.filter((e) => e.id !== 'a');
    expect(pasted).toHaveLength(1);
    expect(pasted[0]).toMatchObject({ parentId: sheet, x: 100, y: 100 });
  });
});

describe('page and canvas menus', () => {
  const withPages = () => {
    const editor = mount();
    const p1 = editor.addSheet({ size: 'a5', x: 0, y: 0 });
    const p2 = editor.addSheet({ size: 'a5', x: 800, y: 0 });
    return { editor, p1, p2 };
  };

  test('an empty spot on a page', () => {
    const { editor, p1, p2 } = withPages();
    const renamed: string[] = [];
    const entries = menuFor(editor, { kind: 'page', sheet: p1 }, { x: 100, y: 100 }, renamed);
    expect(outline(entries)).toBe(
      'paste-here insert-here | select-page | paper | duplicate-page move-page rename-page | delete-page',
    );
    expect(find(entries, 'select-page').disabled).toBe(true);
    expect(find(entries, 'move-page-earlier').disabled).toBe(true);
    expect(find(entries, 'paper-template-blank').checked).toBe(true);
    expect(find(entries, 'paper-color-#fffdf9').checked).toBe(true);
    run(entries, 'paper-template-grid');
    run(entries, 'paper-color-#fff0f4');
    const sheet = editor.getDocument().sheets[0];
    expect(sheet?.paper).toMatchObject({ template: 'grid', color: '#fff0f4' });
    run(entries, 'rename-page');
    expect(renamed).toEqual([p1]);
    run(entries, 'move-page-last');
    expect(editor.getDocument().sheets.map((s) => s.id)).toEqual([p2, p1]);
    run(menuFor(editor, { kind: 'page', sheet: p2 }), 'duplicate-page');
    expect(editor.getDocument().sheets).toHaveLength(3);
    run(menuFor(editor, { kind: 'page', sheet: p1 }), 'delete-page');
    expect(editor.getDocument().sheets.map((s) => s.id)).not.toContain(p1);
  });

  test('Delete page takes the page and its blocks, and the toast says how to undo it', () => {
    const { editor, p1, p2 } = withPages();
    editor.renameSheet(p1, 'Weekly journal');
    editor.load({ ...editor.getDocument(), elements: [{ ...rect('on', 10, 10), parentId: p1 }] });
    const toasts: string[] = [];
    const doc = editor.getDocument();
    const at = { x: 100, y: 100 };
    const sheet = doc.sheets.find((s) => s.id === p1) ?? null;
    const context = (mac: boolean): MenuContext => ({
      editor,
      t,
      event: { screen: at, world: at, target: { kind: 'page', sheet: p1 }, source: 'touch' },
      doc,
      elements: [],
      element: null,
      sheet,
      rename: () => {},
      notify: (text) => toasts.push(text),
      mac,
    });
    run(registry.build(context(false)), 'delete-page');
    expect(editor.getDocument().sheets.map((s) => s.id)).toEqual([p2]);
    expect(editor.getDocument().elements).toEqual([]);
    expect(toasts).toEqual(['Weekly journal deleted. Press Ctrl+Z to undo.']);
    editor.undo();
    expect(editor.getDocument().sheets.map((s) => s.id)).toEqual([p1, p2]);
    expect(editor.getDocument().elements.map((el) => el.id)).toEqual(['on']);
    run(registry.build(context(true)), 'delete-page');
    expect(toasts[1]).toBe('Weekly journal deleted. Press ⌘Z to undo.');
    // A page already gone: nothing to say.
    run(registry.build(context(true)), 'delete-page');
    expect(toasts).toHaveLength(2);
  });

  test('Paper: the notebook templates and the texture, current ones ticked, one undo step each', () => {
    const { editor, p1 } = withPages();
    const paper = () => editor.getDocument().sheets.find((s) => s.id === p1)?.paper;
    const submenu = () => find(menuFor(editor, { kind: 'page', sheet: p1 }), 'paper').submenu ?? [];
    // Three groups: templates, colours, texture.
    const groups = outline(submenu()).split(' | ');
    expect(groups).toHaveLength(3);
    expect(groups[0]).toBe(
      'paper-template-blank paper-template-lined paper-template-grid paper-template-dot ' +
        'paper-template-cornell paper-template-daily paper-template-weekly',
    );
    expect(groups[1]).toMatch(/^paper-color-/);
    expect(groups[2]).toBe('paper-texture-smooth paper-texture-grain');
    expect(find(submenu(), 'paper-template-cornell').label).toBe('Cornell');
    expect(find(submenu(), 'paper-texture-grain').label).toBe('Grain');
    expect(find(submenu(), 'paper-texture-smooth').checked).toBe(true);

    run(submenu(), 'paper-template-cornell');
    expect(paper()?.template).toBe('cornell');
    expect(find(submenu(), 'paper-template-cornell').checked).toBe(true);
    expect(find(submenu(), 'paper-template-blank').checked).toBe(false);

    run(submenu(), 'paper-texture-grain');
    expect(paper()).toMatchObject({ template: 'cornell', texture: 'grain' });
    expect(find(submenu(), 'paper-texture-grain').checked).toBe(true);
    expect(find(submenu(), 'paper-texture-smooth').checked).toBe(false);

    run(submenu(), 'paper-texture-smooth');
    expect(paper()?.texture).toBeUndefined();

    editor.undo();
    expect(paper()).toMatchObject({ template: 'cornell', texture: 'grain' });
    editor.undo();
    expect(paper()?.template).toBe('cornell');
    expect(paper()?.texture).toBeUndefined();
    editor.undo();
    expect(paper()?.template).toBe('blank');
  });

  test('Paper on a cover offers only the texture', () => {
    const { editor } = withPages();
    const cover = editor.addCover();
    if (!cover) throw new Error('no cover');
    const submenu = () =>
      find(menuFor(editor, { kind: 'page', sheet: cover }), 'paper').submenu ?? [];
    expect(outline(submenu())).toBe('paper-texture-smooth paper-texture-grain');
    run(submenu(), 'paper-texture-grain');
    const sheet = editor.getDocument().sheets.find((s) => s.id === cover);
    expect(sheet?.paper).toMatchObject({ template: 'cover', texture: 'grain' });
    expect(find(submenu(), 'paper-texture-grain').checked).toBe(true);
  });

  test('Insert here adds the block at the spot, and Select all on this page', () => {
    const { editor, p1 } = withPages();
    run(menuFor(editor, { kind: 'page', sheet: p1 }, { x: 100, y: 120 }), 'insert-note');
    const [added] = editor.getDocument().elements;
    expect(added).toMatchObject({ type: 'note', parentId: p1 });
    editor.setSelection([]);
    const entries = menuFor(editor, { kind: 'page', sheet: p1 });
    expect(find(entries, 'select-page').disabled).toBe(false);
    run(entries, 'select-page');
    expect(editor.getSelection()).toEqual([added?.id]);
  });

  test('the empty canvas', () => {
    const editor = mount([rect('a', 0, 0)]);
    const entries = menuFor(editor, { kind: 'canvas' }, { x: 300, y: 200 });
    expect(outline(entries)).toBe(
      'paste-here insert-here | select-all | show-all zoom-100 | canvas-background',
    );
    expect(outline(find(entries, 'insert-here').submenu ?? [])).toBe(
      'insert-text insert-note insert-todo insert-table insert-image | insert-page',
    );
    expect(find(entries, 'zoom-100').disabled).toBe(true);
    expect(find(entries, 'canvas-color-default').checked).toBe(true);
    run(entries, 'select-all');
    expect(editor.getSelection()).toEqual(['a']);
    run(entries, 'canvas-color-#2a2738');
    run(entries, 'canvas-template-dot');
    expect(editor.getDocument().canvas).toEqual({ color: '#2a2738', template: 'dot' });
    run(entries, 'insert-page');
    expect(editor.getDocument().sheets[0]).toMatchObject({ x: 300, y: 200 });
  });

  test('Page settings and Canvas settings open the settings panel, when there is one', () => {
    const { editor, p1 } = withPages();
    const asked: unknown[][] = [];
    const settings = (...args: unknown[]) => void asked.push(args);
    run(menuFor(editor, { kind: 'page', sheet: p1 }, undefined, [], settings), 'page-settings');
    run(menuFor(editor, { kind: 'canvas' }, undefined, [], settings), 'canvas-settings');
    expect(asked).toEqual([['page', p1], ['canvas']]);
    expect(outline(menuFor(editor, { kind: 'canvas' }, undefined, [], settings))).toMatch(
      /canvas-background canvas-settings$/,
    );
  });

  test('Zoom to 100% keeps the spot under the menu in place', () => {
    const editor = mount();
    editor.setViewport({ x: 40, y: 10, zoom: 0.5 });
    const at = { x: 240, y: 110 };
    const world = { x: (at.x - 40) / 0.5, y: (at.y - 10) / 0.5 };
    const doc = editor.getDocument();
    const entries = registry.build({
      editor,
      t,
      event: { screen: at, world, target: { kind: 'canvas' }, source: 'pointer' },
      doc,
      elements: [],
      element: null,
      sheet: null,
      rename() {},
    });
    run(entries, 'zoom-100');
    expect(editor.getViewport()).toEqual({ x: at.x - world.x, y: at.y - world.y, zoom: 1 });
  });
});

describe('export items', () => {
  const withPages = () => {
    const editor = mount([rect('a', 40, 40), rect('b', 200, 40)]);
    const p1 = editor.addSheet({ size: 'a5', x: 0, y: 600 });
    const p2 = editor.addSheet({ size: 'a5', x: 800, y: 600 });
    return { editor, p1, p2 };
  };
  const recorder = () => {
    const asked: ExportRequest[] = [];
    return { asked, open: (request: ExportRequest) => void asked.push(request) };
  };

  test('a selection gets Export › Export selection… with the shortcut, before Delete', () => {
    const { editor } = withPages();
    const { asked, open } = recorder();
    vi.spyOn(editor, 'canCopyImage').mockReturnValue(false);
    const entries = menuFor(editor, selection(['a', 'b']), undefined, [], undefined, open);
    expect(outline(entries)).toMatch(/\| export \| delete$/);
    const exp = find(entries, 'export');
    expect(exp.label).toBe('Export');
    expect(outline(exp.submenu ?? [])).toBe('export-selection');
    const item = find(entries, 'export-selection');
    expect(item.label).toBe('Export selection…');
    expect(item.shortcut).toEqual({ key: 'E', mod: true, shift: true });
    item.run?.();
    expect(asked).toEqual([{ scope: 'selection' }]);
  });

  test('Copy as image shows only where the clipboard takes pictures, and copies the selection', () => {
    const { editor } = withPages();
    const { open } = recorder();
    const can = vi.spyOn(editor, 'canCopyImage').mockReturnValue(true);
    const copy = vi.spyOn(editor, 'copyImage').mockResolvedValue(true);
    const entries = menuFor(editor, selection(['a', 'b']), undefined, [], undefined, open);
    expect(outline(find(entries, 'export').submenu ?? [])).toBe('export-selection copy-image');
    expect(find(entries, 'copy-image').label).toBe('Copy as image');
    run(entries, 'copy-image');
    // Asked for at once, in the click.
    expect(copy).toHaveBeenCalledWith({ scope: 'selection', ids: ['a', 'b'] });

    can.mockReturnValue(false);
    const without = menuFor(editor, selection(['a']), undefined, [], undefined, open);
    expect(outline(find(without, 'export').submenu ?? [])).toBe('export-selection');
    // Neither the dialog nor the clipboard: no Export at all.
    expect(outline(menuFor(editor, selection(['a'])))).not.toMatch(/export/);
    // Only the clipboard: Export holds Copy as image.
    can.mockReturnValue(true);
    expect(outline(find(menuFor(editor, selection(['a'])), 'export').submenu ?? [])).toBe(
      'copy-image',
    );
  });

  test('Export this page… opens the dialog on the page that was right-clicked', () => {
    const { editor, p1, p2 } = withPages();
    const { asked, open } = recorder();
    const entries = menuFor(editor, { kind: 'page', sheet: p2 }, undefined, [], undefined, open);
    expect(outline(entries)).toBe(
      'paste-here insert-here | select-page | paper | duplicate-page move-page rename-page | export-page | delete-page',
    );
    expect(find(entries, 'export-page').label).toBe('Export this page…');
    run(entries, 'export-page');
    run(
      menuFor(editor, { kind: 'page', sheet: p1 }, undefined, [], undefined, open),
      'export-page',
    );
    expect(asked).toEqual([
      { scope: 'page', sheet: p2 },
      { scope: 'page', sheet: p1 },
    ]);
  });

  test('Export whole canvas… opens the dialog on the canvas; disabled when it is empty', () => {
    const { editor } = withPages();
    const { asked, open } = recorder();
    const entries = menuFor(editor, { kind: 'canvas' }, undefined, [], undefined, open);
    expect(outline(entries)).toMatch(/canvas-background \| export-canvas$/);
    const item = find(entries, 'export-canvas');
    expect(item.label).toBe('Export whole canvas…');
    expect(item.disabled).toBe(false);
    item.run?.();
    expect(asked).toEqual([{ scope: 'canvas' }]);
    const empty = mount();
    expect(
      find(menuFor(empty, { kind: 'canvas' }, undefined, [], undefined, open), 'export-canvas')
        .disabled,
    ).toBe(true);
  });

  test('without the export dialog, page and canvas menus have no export items', () => {
    const { editor, p1 } = withPages();
    expect(outline(menuFor(editor, { kind: 'page', sheet: p1 }))).not.toMatch(/export/);
    expect(outline(menuFor(editor, { kind: 'canvas' }))).not.toMatch(/export/);
  });
});

describe('shortcuts', () => {
  test('are written the Mac way or with Ctrl', () => {
    expect(formatShortcut(SHORTCUTS.duplicate, true, t)).toBe('⌘D');
    expect(formatShortcut(SHORTCUTS.duplicate, false, t)).toBe('Ctrl+D');
    expect(formatShortcut(SHORTCUTS.delete, true, t)).toBe('⌫');
    expect(formatShortcut(SHORTCUTS.delete, false, t)).toBe('Delete');
    expect(formatShortcut(SHORTCUTS.edit, true, t)).toBe('↩');
    expect(formatShortcut({ key: 'z', mod: true, shift: true, alt: true }, true, t)).toBe('⌥⇧⌘Z');
    expect(formatShortcut({ key: 'z', mod: true, shift: true }, false, t)).toBe('Ctrl+Shift+Z');
    expect(ariaShortcut(SHORTCUTS.duplicate, true)).toBe('Meta+D');
    expect(ariaShortcut(SHORTCUTS.duplicate, false)).toBe('Control+D');
  });

  test('isApple knows Macs, iPads and iPhones', () => {
    expect(isApple('MacIntel')).toBe(true);
    expect(isApple('iPad')).toBe(true);
    expect(isApple('Win32')).toBe(false);
    expect(isApple(undefined)).toBe(false);
  });
});

describe('placement', () => {
  const bounds = { width: 800, height: 600 };
  const size = { width: 232, height: 300 };

  test('right of and below the pointer when it fits', () => {
    expect(placeMenu({ x: 100, y: 100 }, size, bounds)).toEqual({ x: 102, y: 102 });
  });

  test('flips left or up near an edge, and stays inside when neither fits', () => {
    expect(placeMenu({ x: 700, y: 500 }, size, bounds)).toEqual({ x: 700 - 2 - 232, y: 198 });
    expect(placeMenu({ x: 100, y: 200 }, { width: 232, height: 590 }, bounds)).toEqual({
      x: 102,
      y: 8,
    });
  });

  test('a submenu opens right of its item, or left when there is no room', () => {
    const parent = { x: 100, y: 100, width: 232, height: 200 };
    const item = { x: 105, y: 140, width: 222, height: 24 };
    expect(placeSubmenu(parent, item, { width: 232, height: 100 }, bounds)).toEqual({
      x: 330,
      y: 135,
    });
    const right = { ...parent, x: 500 };
    expect(placeSubmenu(right, item, { width: 232, height: 100 }, bounds)).toEqual({
      x: 270,
      y: 135,
    });
    // Moved up to fit.
    expect(placeSubmenu(parent, { ...item, y: 560 }, { width: 232, height: 100 }, bounds).y).toBe(
      492,
    );
  });

  // The watermark, bottom-right of an 800 × 600 canvas.
  const watermark = { x: 650, y: 560, width: 134, height: 24 };

  test('keeps clear of the watermark: up when that moves it less, else left', () => {
    // Opened in the bottom-right corner: flipped up and left, then moved up off the watermark.
    const at = placeMenu({ x: 790, y: 590 }, size, bounds);
    expect(at).toEqual({ x: 556, y: 288 });
    expect(keepClear({ ...at, ...size }, [watermark])).toEqual({ x: 556, y: 560 - 2 - 300 });
    // Too tall to go above it: moved left of it instead.
    const tall = { x: 500, y: 8, width: 232, height: 580 };
    expect(keepClear(tall, [watermark])).toEqual({ x: 650 - 2 - 232, y: 8 });
    // A small overlap at the side moves it left, not all the way up.
    const side = { x: 430, y: 300, width: 232, height: 280 };
    expect(keepClear(side, [watermark])).toEqual({ x: 416, y: 300 });
  });

  test('a menu clear of the watermark, or with nowhere to go, stays put', () => {
    const clear = { x: 100, y: 100, ...size };
    expect(keepClear(clear, [watermark])).toEqual({ x: 100, y: 100 });
    expect(keepClear(clear, [])).toEqual({ x: 100, y: 100 });
    const huge = { x: 8, y: 8, width: 784, height: 584 };
    expect(keepClear(huge, [watermark])).toEqual({ x: 8, y: 8 });
  });
});

describe('navigation', () => {
  const entries: MenuEntry[] = [
    { id: 'a', label: 'Alpha' },
    SEPARATOR,
    { id: 'b', label: 'Beta', disabled: true },
    { id: 'c', label: 'Charlie' },
    { id: 'd', label: 'Delta' },
  ];

  test('steps skip separators and disabled items, and wrap', () => {
    expect(step(entries, 0, 1)).toBe(3);
    expect(step(entries, 4, 1)).toBe(0);
    expect(step(entries, 0, -1)).toBe(4);
    expect(first(entries)).toBe(0);
    expect(last(entries)).toBe(4);
    expect(step([], 0, 1)).toBe(-1);
  });

  test('a letter goes to the next usable item starting with it', () => {
    expect(typeahead(entries, -1, 'd')).toBe(4);
    expect(typeahead(entries, 0, 'b')).toBe(-1);
    expect(typeahead(entries, 4, 'A')).toBe(0);
  });
});

describe('menuKey', () => {
  const entries: MenuEntry[] = [
    { id: 'a', label: 'Alpha', submenu: [{ id: 'x', label: 'X' }] },
    { id: 'b', label: 'Beta' },
    { id: 'c', label: 'Gamma', disabled: true, submenu: [] },
  ];
  const k = (
    key: string,
    mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {},
  ) => ({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    ...mods,
  });

  test('arrows, Home and End move; from nothing, up goes to the last item', () => {
    expect(menuKey(k('ArrowDown'), entries, -1, 0)).toEqual({ type: 'move', index: 0 });
    expect(menuKey(k('ArrowDown'), entries, 1, 0)).toEqual({ type: 'move', index: 0 });
    expect(menuKey(k('ArrowUp'), entries, -1, 0)).toEqual({ type: 'move', index: 1 });
    expect(menuKey(k('End'), entries, 0, 0)).toEqual({ type: 'move', index: 1 });
    expect(menuKey(k('Home'), entries, 1, 0)).toEqual({ type: 'move', index: 0 });
  });

  test('Right opens an enabled submenu; Left and Esc go back from one', () => {
    expect(menuKey(k('ArrowRight'), entries, 0, 0)).toEqual({ type: 'open' });
    expect(menuKey(k('ArrowRight'), entries, 1, 0)).toBeNull();
    expect(menuKey(k('ArrowRight'), entries, 2, 0)).toBeNull();
    expect(menuKey(k('ArrowLeft'), entries, 0, 1)).toEqual({ type: 'back' });
    expect(menuKey(k('ArrowLeft'), entries, 0, 0)).toBeNull();
    expect(menuKey(k('Escape'), entries, 0, 1)).toEqual({ type: 'back' });
    expect(menuKey(k('Escape'), entries, 0, 0)).toEqual({ type: 'close' });
    expect(menuKey(k('Tab'), entries, 0, 1)).toEqual({ type: 'close' });
  });

  test('Enter and Space choose the highlighted item; letters jump; shortcuts do nothing', () => {
    expect(menuKey(k('Enter'), entries, 1, 0)).toEqual({ type: 'choose' });
    expect(menuKey(k(' '), entries, 1, 0)).toEqual({ type: 'choose' });
    expect(menuKey(k('Enter'), entries, -1, 0)).toBeNull();
    expect(menuKey(k('b'), entries, -1, 0)).toEqual({ type: 'move', index: 1 });
    expect(menuKey(k('g'), entries, -1, 0)).toBeNull();
    expect(menuKey(k('b', { metaKey: true }), entries, -1, 0)).toBeNull();
    expect(menuKey(k('F5'), entries, 0, 0)).toBeNull();
  });
});

describe('icons', () => {
  /** Every item, submenus included. */
  const all = (entries: readonly MenuEntry[]): MenuItem[] =>
    entries.filter(isItem).flatMap((item) => [item, ...all(item.submenu ?? [])]);

  test('the canvas menu: an icon on each action, none on the background choices', () => {
    const editor = mount([rect('a', 0, 0)]);
    const entries = menuFor(editor, { kind: 'canvas' }, { x: 300, y: 200 }, [], () => {});
    const icons = (ids: string[]) => ids.map((id) => find(entries, id).icon);
    expect(
      icons(['paste-here', 'insert-here', 'select-all', 'show-all', 'zoom-100', 'canvas-settings']),
    ).toEqual(['paste', 'insert', 'select', 'fit', 'zoom', 'sidebar']);
    expect(
      icons(['insert-text', 'insert-note', 'insert-todo', 'insert-table', 'insert-image']),
    ).toEqual(['text', 'note', 'todo', 'table', 'image']);
    expect(find(entries, 'insert-page').icon).toBe('page-add');
    const choices = find(entries, 'canvas-background').submenu ?? [];
    expect(all(choices).length).toBeGreaterThan(0);
    expect(all(choices).every((item) => item.icon === undefined)).toBe(true);
  });

  test('no tick or swatch item carries an icon, in any menu', () => {
    const editor = mount([
      rect('a', 0, 0),
      table('t', 400, 0),
      todo('d', 0, 400, 'Plan', [['a', true]]),
    ]);
    const sheet = editor.addSheet({ size: 'a5', x: 2000, y: 0 });
    const menus = [
      menuFor(editor, { kind: 'canvas' }),
      menuFor(editor, { kind: 'page', sheet }),
      menuFor(editor, selection(['a'])),
      menuFor(editor, selection(['t'], { row: 0, col: 0 })),
      menuFor(editor, selection(['d'])),
    ];
    const items = menus.flatMap(all);
    expect(items.some((item) => item.icon)).toBe(true);
    for (const item of items) {
      if (item.check || item.swatch) expect(item.icon, item.id).toBeUndefined();
    }
  });

  test('an icon takes the tick slot; a choice keeps its tick and swatch', () => {
    const doc = new FakeDocument() as unknown as globalThis.Document;
    const { rows } = renderMenu(
      doc,
      [
        { id: 'copy', label: 'Copy', icon: 'copy' },
        { id: 'plain', label: 'Plain' },
        { id: 'pick', label: 'Pick', check: 'radio', checked: true, swatch: '#fff', icon: 'copy' },
      ],
      { t, mac: false },
    );
    const parts = (row: HTMLElement | undefined) =>
      Array.from(row?.children ?? []) as HTMLElement[];
    const [copy, plain, pick] = rows;
    expect(parts(copy)[0]?.className).toBe('devella-ctx-icon');
    expect(parts(copy)[0]?.children[0]?.getAttribute('data-icon')).toBe('copy');
    expect(parts(plain)[0]?.className).toBe('devella-ctx-check');
    expect(parts(pick).map((part) => part.className)).toEqual([
      'devella-ctx-check',
      'devella-ctx-swatch',
      'devella-ctx-label',
    ]);
  });
});
