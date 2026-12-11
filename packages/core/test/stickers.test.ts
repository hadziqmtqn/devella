// Stickers (#35): the 12 built-in ones, placing one in the middle of the screen, Save as sticker
// and placing it back as a group, the picker, and the shelf that keeps them in this browser.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  createEditor,
  createEmptyDocument,
  type Document,
  type Element,
  type Sheet,
  type StickerElement,
} from '../src';
import { STICKER_NAMES } from '../src/stickers/art';
import { stickerSections } from '../src/ui/context-menu/items/sticker';
import type { MenuContext, MenuItem } from '../src/ui/context-menu/model';
import { STICKER_SHELF_KEY, STICKER_SHELF_MAX, StickerShelf } from '../src/ui/stickers/shelf';
import { type FakeElement, fakeContainer } from './fake-dom';
import { rect } from './fixtures';

// The More (⋯) menu of the actions bar is a menu too; these tests look for the toolbar's.
const isMore = (el: FakeElement) =>
  (el as unknown as { className?: string }).className === 'devella-more';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const page: Sheet = {
  id: 'p1',
  name: 'One',
  x: 0,
  y: 0,
  width: 800,
  height: 1000,
  paper: { color: '#fffdf9', template: 'blank', spacing: 24, lineColor: '#e2e5ee' },
  order: 0,
};

function docWith(elements: Element[], sheets: Sheet[] = []): Document {
  return { ...createEmptyDocument('Stickers'), sheets, elements };
}

function mount(elements: Element[] = [], sheets: Sheet[] = []) {
  const { container, root } = fakeContainer();
  const editor = createEditor(container, { document: docWith(elements, sheets), toolbar: false });
  return { editor, root };
}

class MemoryStorage {
  readonly items = new Map<string, string>();
  full = false;
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.full) throw new Error('QuotaExceededError');
    this.items.set(key, value);
  }
}

describe('built-in stickers', () => {
  test('there are 12, each with art', () => {
    const { editor } = mount();
    expect(editor.getStickerNames()).toEqual([
      'star',
      'heart',
      'sparkle',
      'check',
      'flower',
      'sun',
      'cloud',
      'smile',
      'arrow',
      'bookmark',
      'bolt',
      'coffee',
    ]);
    for (const name of STICKER_NAMES) {
      expect(editor.getStickerPreview(name)).toMatch(/^<svg [^>]*viewBox="0 0 100 100"/);
    }
    expect(editor.getStickerPreview('unicorn')).toBeNull();
  });

  test('one is placed 100 × 100 on the page at the point, selected, as one undo step', () => {
    const { editor } = mount([], [page]);
    editor.setTool('pen');
    const id = editor.addSticker('heart', { x: 300, y: 200 });
    const el = editor.getDocument().elements.find((e) => e.id === id) as StickerElement;
    expect(el).toMatchObject({
      type: 'sticker',
      name: 'heart',
      parentId: 'p1',
      x: 250,
      y: 150,
      width: 100,
      height: 100,
    });
    expect(editor.getSelection()).toEqual([id]);
    expect(editor.getTool()).toBe('select');
    editor.undo();
    expect(editor.getDocument().elements).toHaveLength(0);
    expect(editor.addSticker('unicorn')).toBeNull();
  });
});

describe('your own stickers', () => {
  test('Save as sticker keeps blocks; placing it pastes them as a new group at the point', () => {
    const { editor } = mount([rect('a', 0, 0, 100, 50), rect('b', 200, 0, 100, 50)]);
    expect(editor.saveSticker([])).toBeNull();
    const data = editor.saveSticker(['a', 'b']) as string;
    expect(typeof data).toBe('string');
    expect(editor.getStickerPreview(data)).toMatch(/^<svg [^>]*viewBox="-6 -6 312 62"/);
    const ids = editor.addSavedSticker(data, { x: 1000, y: 500 });
    expect(ids).toHaveLength(2);
    const placed = editor.getDocument().elements.filter((el) => ids.includes(el.id));
    expect(placed.map((el) => [el.x, el.y])).toEqual([
      [850, 475],
      [1050, 475],
    ]);
    expect(new Set(placed.map((el) => el.groupId)).size).toBe(1);
    expect(placed[0]?.groupId).toBeDefined();
    expect(editor.getSelection()).toEqual(ids);
    editor.undo();
    expect(editor.getDocument().elements).toHaveLength(2);
    expect(editor.addSavedSticker('{"not":"a sticker"}')).toEqual([]);
  });

  test('the shelf keeps 40 at most, newest first, and forgets one', () => {
    const storage = new MemoryStorage();
    const shelf = new StickerShelf(storage);
    for (let i = 0; i < STICKER_SHELF_MAX + 2; i++) expect(shelf.add(`s${i}`)).toBe(true);
    const list = shelf.list();
    expect(list).toHaveLength(STICKER_SHELF_MAX);
    expect(list[0]?.data).toBe(`s${STICKER_SHELF_MAX + 1}`);
    shelf.remove(list[0]?.id as string);
    expect(shelf.list()[0]?.data).toBe(`s${STICKER_SHELF_MAX}`);
    storage.full = true;
    expect(shelf.add('more')).toBe(false);
    storage.items.set(STICKER_SHELF_KEY, 'not json');
    expect(shelf.list()).toEqual([]);
    expect(new StickerShelf(null).available).toBe(false);
  });
});

describe('the sticker picker', () => {
  test('Insert → Stickers opens it; a press places the sticker and closes it', () => {
    const { container, root } = fakeContainer();
    const editor = createEditor(container, { document: docWith([]) });
    const click = (el: FakeElement) =>
      el.dispatch({ type: 'click', detail: 1, preventDefault() {} });
    const insert = root
      .descendants()
      .find((el) => el.getAttribute('data-slot') === 'insert') as FakeElement;
    click(insert);
    const menu = root
      .descendants()
      .find((el) => el.getAttribute('role') === 'menu' && !isMore(el)) as FakeElement;
    click(menu.children.find((el) => el.getAttribute('data-item') === 'sticker') as FakeElement);
    const picker = root
      .descendants()
      .find(
        (el) => (el as unknown as { className?: string }).className === 'devella-stickers',
      ) as FakeElement;
    expect((picker as unknown as { hidden: boolean }).hidden).toBe(false);
    const buttons = picker
      .descendants()
      .filter((el) => (el as unknown as { className?: string }).className === 'devella-sticker');
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toContain('Lightning');
    expect(buttons).toHaveLength(12);
    click(buttons[0] as FakeElement);
    expect((picker as unknown as { hidden: boolean }).hidden).toBe(true);
    const [placed] = editor.getDocument().elements;
    expect(placed).toMatchObject({ type: 'sticker', name: 'star' });
  });
});

describe('Save as sticker in the context menu', () => {
  test('shows for a selection only when the UI can keep stickers', () => {
    const { editor } = mount([rect('a', 0, 0, 100, 50)]);
    const [section] = stickerSections;
    const saved: (readonly string[])[] = [];
    const doc = editor.getDocument();
    const context = {
      editor,
      t: (key: string) => key,
      event: {
        screen: { x: 0, y: 0 },
        world: { x: 0, y: 0 },
        target: { kind: 'selection' as const, ids: ['a'], element: 'a' },
        source: 'pointer' as const,
      },
      doc,
      elements: doc.elements,
      element: doc.elements[0] ?? null,
      sheet: null,
      rename() {},
    } as unknown as MenuContext;
    expect(section?.items(context)).toBeNull();
    const items = section?.items({ ...context, saveSticker: (ids) => saved.push(ids) }) ?? [];
    expect(items.map((item) => (item as MenuItem).label)).toEqual(['menu.saveSticker']);
    (items[0] as MenuItem).run?.();
    expect(saved).toEqual([['a']]);
  });
});
