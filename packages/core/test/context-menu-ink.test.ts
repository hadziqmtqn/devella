// The context menu's section for pen and highlighter strokes (#74): Color and Thickness from the
// tool strip's lists, the value the strokes share ticked, locked strokes disabled, and each choice
// one undo step that keeps the points.

import { describe, expect, test } from 'vitest';
import {
  type ContextMenuEvent,
  type ContextTarget,
  createEditor,
  createTranslator,
  type Document,
  type Editor,
  type Element,
} from '../src';
import { INK_SWATCHES } from '../src/color';
import { THICKNESS } from '../src/drawing/settings';
import type { HighlightElement, StrokeElement } from '../src/model/types';
import { HIGHLIGHTS } from '../src/richtext/highlights';
import { addBuiltInSections } from '../src/ui/context-menu/items';
import {
  isItem,
  type MenuContext,
  type MenuEntry,
  type MenuItem,
} from '../src/ui/context-menu/model';
import { MenuRegistry } from '../src/ui/context-menu/registry';
import { fakeContainer } from './fake-dom';
import { marker, pen, rect } from './fixtures';

const t = createTranslator();
const registry = new MenuRegistry();
addBuiltInSections(registry);

function mount(elements: Element[]): Editor {
  const { container } = fakeContainer();
  const document: Document = {
    schemaVersion: 2,
    id: 'doc_ink_menu',
    title: 'Ink menu',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets: [],
    elements,
    assets: {},
  };
  return createEditor(container, { document, toolbar: false });
}

function menuFor(editor: Editor, ids: string[]): MenuEntry[] {
  const doc = editor.getDocument();
  const target: ContextTarget = { kind: 'selection', ids, element: ids[0] as string };
  const at = { x: 120, y: 110 };
  const event: ContextMenuEvent = { screen: at, world: at, target, source: 'pointer' };
  const context: MenuContext = {
    editor,
    t,
    event,
    doc,
    elements: doc.elements.filter((el) => ids.includes(el.id)),
    element: doc.elements.find((el) => el.id === ids[0]) ?? null,
    sheet: null,
    rename: () => {},
  };
  return registry.build(context);
}

const outline = (entries: readonly MenuEntry[]) =>
  entries.map((e) => (isItem(e) ? e.id : '|')).join(' ');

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

const checked = (submenu: readonly MenuEntry[] | undefined) =>
  (submenu ?? []).filter((e): e is MenuItem => isItem(e) && e.checked === true).map((e) => e.id);

const element = <T extends Element>(editor: Editor, id: string) =>
  editor.getDocument().elements.find((el) => el.id === id) as T;

describe('ink menu', () => {
  test('pen strokes get Color and Thickness first, from the pen strip lists', () => {
    const editor = mount([pen('a'), pen('b')]);
    for (const ids of [['a'], ['a', 'b']]) {
      expect(outline(menuFor(editor, ids))).toMatch(/^ink-color ink-size \| cut copy paste/);
    }
    const entries = menuFor(editor, ['a']);
    const colors = find(entries, 'ink-color').submenu ?? [];
    expect(colors.filter(isItem).map((e) => e.id)).toEqual(
      INK_SWATCHES.map((c) => `ink-color-${c}`),
    );
    expect(colors.filter(isItem).map((e) => e.label)).toEqual([
      'Automatic',
      'Red',
      'Green',
      'Blue',
      'Amber',
      'Orange',
      'Purple',
    ]);
    expect(colors.filter(isItem).every((e) => e.check === 'radio')).toBe(true);
    const sizes = find(entries, 'ink-size').submenu ?? [];
    // Numbers, as in the prototype: 1, 2, 3.5, 5, 8, 12 px.
    expect(sizes.filter(isItem).map((e) => e.label)).toEqual(['1', '2', '3.5', '5', '8', '12']);
    expect(find(entries, 'ink-color').label).toBe('Color');
    expect(find(entries, 'ink-size').label).toBe('Thickness');
  });

  test('highlighter strokes use the highlighter colours, names and sizes', () => {
    const editor = mount([marker('h')]);
    const entries = menuFor(editor, ['h']);
    const colors = (find(entries, 'ink-color').submenu ?? []).filter(isItem);
    expect(colors.map((e) => e.swatch)).toEqual(Object.values(HIGHLIGHTS));
    expect(colors.map((e) => e.label)).toEqual(['Yellow', 'Pink', 'Green', 'Purple', 'Orange']);
    expect((find(entries, 'ink-size').submenu ?? []).filter(isItem).map((e) => e.label)).toEqual([
      '10',
      '14',
      '18',
      '26',
      '36',
      '48',
    ]);
    run(entries, 'ink-size-36');
    expect(element<HighlightElement>(editor, 'h').size).toBe(36);
  });

  test('ticks the colour and thickness the strokes share, nothing when they differ', () => {
    const editor = mount([pen('a', { color: '#F0666B' }), pen('b', { size: 6 })]);
    let entries = menuFor(editor, ['a']);
    expect(checked(find(entries, 'ink-color').submenu)).toEqual(['ink-color-#f0666b']);
    expect(checked(find(entries, 'ink-size').submenu)).toEqual(['ink-size-3.5']);
    entries = menuFor(editor, ['a', 'b']);
    expect(checked(find(entries, 'ink-color').submenu)).toEqual([]);
    expect(checked(find(entries, 'ink-size').submenu)).toEqual([]);
  });

  test('no ink section for a mix of pen and highlighter strokes, or ink with other blocks', () => {
    const editor = mount([pen('a'), marker('h'), rect('r', 300, 300)]);
    for (const ids of [
      ['a', 'h'],
      ['a', 'r'],
    ]) {
      expect(outline(menuFor(editor, ids))).not.toMatch(/ink-/);
    }
  });

  test('a choice is one undo step and keeps the points', () => {
    const editor = mount([pen('a'), pen('b')]);
    const before = element<StrokeElement>(editor, 'a').points;
    run(menuFor(editor, ['a', 'b']), 'ink-color-#5a9de6');
    expect(element<StrokeElement>(editor, 'a').color).toBe('#5a9de6');
    expect(element<StrokeElement>(editor, 'b').color).toBe('#5a9de6');
    expect(element<StrokeElement>(editor, 'a').points).toEqual(before);
    run(menuFor(editor, ['a', 'b']), 'ink-size-12');
    expect(element<StrokeElement>(editor, 'b').size).toBe(12);
    expect(element<StrokeElement>(editor, 'b').points).toEqual(before);
    expect(editor.undo()).toBe(true);
    expect(element<StrokeElement>(editor, 'a').size).toBe(THICKNESS.pen.initial);
    expect(element<StrokeElement>(editor, 'b').size).toBe(THICKNESS.pen.initial);
    expect(element<StrokeElement>(editor, 'b').color).toBe('#5a9de6');
    expect(editor.undo()).toBe(true);
    expect(element<StrokeElement>(editor, 'a').color).toBe('auto');
    expect(element<StrokeElement>(editor, 'b').color).toBe('auto');
  });

  test('locked strokes show the items disabled and are left alone in a mixed selection', () => {
    const editor = mount([pen('a', { locked: true }), pen('b')]);
    let entries = menuFor(editor, ['a']);
    expect(find(entries, 'ink-color').disabled).toBe(true);
    expect(find(entries, 'ink-size').disabled).toBe(true);
    entries = menuFor(editor, ['a', 'b']);
    expect(find(entries, 'ink-color').disabled).toBe(false);
    run(entries, 'ink-color-#4cb48f');
    expect(element<StrokeElement>(editor, 'a').color).toBe('auto');
    expect(element<StrokeElement>(editor, 'b').color).toBe('#4cb48f');
  });
});

function run(entries: readonly MenuEntry[], id: string): void {
  find(entries, id).run?.();
}
