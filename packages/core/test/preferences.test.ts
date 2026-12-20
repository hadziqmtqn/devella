// The `preferences` editor option (#255): what the built-in UI remembers (saved stickers, recent
// colours, the theme picked in the UI) goes to the host's storage instead of localStorage.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEditor, createEmptyDocument, type PreferenceStorage } from '../src';
import { StickerShelf } from '../src/ui/stickers/shelf';
import { uiStorage } from '../src/ui/storage';
import { RECENT_KEY } from '../src/ui/strip/recent';
import { chooseTheme } from '../src/ui/theme';
import { THEME_KEY } from '../src/ui/theme/choice';
import { type FakeElement, FakeEventTarget, fakeContainer } from './fake-dom';
import { rect } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

class MemoryStorage implements PreferenceStorage {
  readonly items = new Map<string, string>();
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
}

// A container whose window has a localStorage the UI must leave alone.
function mount(preferences: PreferenceStorage) {
  const { container, root } = fakeContainer();
  const touched: string[] = [];
  const local: PreferenceStorage = {
    getItem: (key) => (touched.push(key), null),
    setItem: (key) => void touched.push(key),
  };
  const doc = (root as unknown as { ownerDocument: { defaultView: unknown } }).ownerDocument;
  doc.defaultView = Object.assign(new FakeEventTarget(), {
    localStorage: local,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: () => ({ position: 'relative', backgroundColor: '' }),
  });
  const document = { ...createEmptyDocument('Prefs'), elements: [rect('a', 0, 0, 100, 50)] };
  const editor = createEditor(container, { document, preferences });
  return { editor, root, touched };
}

const click = (el: FakeElement) => el.dispatch({ type: 'click', detail: 1, preventDefault() {} });
const byClass = (root: FakeElement, name: string) =>
  root.descendants().filter((el) => (el as unknown as { className?: string }).className === name);

describe('preferences', () => {
  test('the UI uses the given storage, else the page’s localStorage', () => {
    const { container } = fakeContainer();
    const given = new MemoryStorage();
    expect(uiStorage(container, given)).toBe(given);
    expect(uiStorage(container, undefined)).toBeNull();
  });

  test('saved stickers come from the given storage and are shared by editors using it', () => {
    const preferences = new MemoryStorage();
    const first = mount(preferences);
    const data = first.editor.saveSticker(['a']) as string;
    expect(new StickerShelf(preferences).add(data)).toBe(true);

    // A second editor with the same storage lists the sticker in its picker.
    const second = mount(preferences);
    const insert = second.root
      .descendants()
      .find((el) => el.getAttribute('data-slot') === 'insert') as FakeElement;
    click(insert);
    const menu = second.root
      .descendants()
      .find(
        (el) =>
          el.getAttribute('role') === 'menu' &&
          (el as unknown as { className?: string }).className !== 'devella-more',
      ) as FakeElement;
    click(menu.children.find((el) => el.getAttribute('data-item') === 'sticker') as FakeElement);
    expect(byClass(second.root, 'devella-sticker-mine')).toHaveLength(1);
    expect(first.touched).toEqual([]);
    expect(second.touched).toEqual([]);
  });

  test('the theme picked in the UI is read from and written to the given storage', () => {
    const preferences = new MemoryStorage();
    preferences.setItem(THEME_KEY, 'dark');
    const { editor, touched } = mount(preferences);
    expect(editor.getTheme()).toBe('dark');
    chooseTheme(editor, preferences, 'light');
    expect(preferences.getItem(THEME_KEY)).toBe('light');
    expect(touched).toEqual([]);
  });

  test('the tool strip shows recent colours from the given storage', () => {
    const preferences = new MemoryStorage();
    preferences.setItem(RECENT_KEY, JSON.stringify({ pen: ['#123456'] }));
    const { editor, root, touched } = mount(preferences);
    editor.setTool('pen');
    vi.runAllTimers();
    const labels = root.descendants().map((el) => el.getAttribute('aria-label') ?? '');
    expect(labels.some((label) => label.includes('#123456'))).toBe(true);
    expect(touched).toEqual([]);
  });

  test('without the option the UI keeps using localStorage', () => {
    const { container, root } = fakeContainer();
    const local = new MemoryStorage();
    local.setItem(THEME_KEY, 'dark');
    const doc = (root as unknown as { ownerDocument: { defaultView: unknown } }).ownerDocument;
    doc.defaultView = Object.assign(new FakeEventTarget(), {
      localStorage: local,
      matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
      getComputedStyle: () => ({ position: 'relative', backgroundColor: '' }),
    });
    const editor = createEditor(container, { document: createEmptyDocument('Local') });
    expect(editor.getTheme()).toBe('dark');
  });
});
