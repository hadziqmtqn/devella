import { describe, expect, test } from 'vitest';
import {
  createEditor,
  type Editor,
  type EditorOptions,
  parseTheme,
  resolveTheme,
  type ThemeChangeEvent,
} from '../src';
import { chooseTheme, mountTheme, THEME_STYLE, UI_THEME } from '../src/ui/theme';
import { startingTheme, storedTheme, storeTheme, THEME_KEY } from '../src/ui/theme/choice';
import { type FakeElement, FakeEventTarget, fakeContainer } from './fake-dom';

// A window whose `prefers-color-scheme: dark` query a test can flip.
function fakeSystem(dark: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches: dark,
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  };
  return {
    window: Object.assign(new FakeEventTarget(), {
      matchMedia: () => query,
      getComputedStyle: () => ({ position: 'relative', backgroundColor: '' }),
    }),
    listeners,
    set(dark: boolean) {
      query.matches = dark;
      for (const l of [...listeners]) l();
    },
  };
}

function mount(options: EditorOptions = {}, system = fakeSystem(false)) {
  const { container, root } = fakeContainer();
  (root.ownerDocument as unknown as { defaultView: unknown }).defaultView = system.window;
  const editor = createEditor(container, { toolbar: false, ...options });
  const svg = root.children.find((c) => (c as FakeElement).tagName === 'svg') as FakeElement;
  return { editor, svg, system };
}

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const events = (editor: Editor) => {
  const seen: ThemeChangeEvent[] = [];
  editor.on('themechange', (event) => seen.push(event));
  return seen;
};

describe('theme setting', () => {
  test('parses system, light and dark; auto is system; anything else is none', () => {
    expect(parseTheme('system')).toBe('system');
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme('dark')).toBe('dark');
    expect(parseTheme('auto')).toBe('system');
    expect(parseTheme('Dark')).toBeNull();
    expect(parseTheme(null)).toBeNull();
    expect(parseTheme(undefined)).toBeNull();
  });

  test('system resolves by the system mode; light and dark force one', () => {
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
});

describe('editor theme', () => {
  test('defaults to system and puts the resolved theme on the canvas', () => {
    const { editor, svg } = mount({}, fakeSystem(true));
    expect(editor.getTheme()).toBe('system');
    expect(editor.getResolvedTheme()).toBe('dark');
    expect(svg.getAttribute('data-theme')).toBe('dark');
  });

  test('the theme option forces a theme; auto reads as system', () => {
    const { editor, svg } = mount({ theme: 'light' }, fakeSystem(true));
    expect(editor.getResolvedTheme()).toBe('light');
    expect(svg.getAttribute('data-theme')).toBe('light');
    expect(mount({ theme: 'auto' }).editor.getTheme()).toBe('system');
  });

  test('an unknown theme throws', () => {
    expect(() => mount({ theme: 'sepia' as never })).toThrow(/Unknown theme/);
    const { editor } = mount();
    expect(() => editor.setTheme('sepia' as never)).toThrow(/Unknown theme/);
    expect(editor.getTheme()).toBe('system');
  });

  test('setTheme changes the canvas and fires themechange once per change', () => {
    const { editor, svg } = mount();
    const seen = events(editor);
    editor.setTheme('dark');
    expect(svg.getAttribute('data-theme')).toBe('dark');
    editor.setTheme('dark');
    // Light from system, while the system is light: the setting changed, the look did not.
    editor.setTheme('light');
    editor.setTheme('system');
    expect(seen).toEqual([
      { theme: 'dark', resolved: 'dark' },
      { theme: 'light', resolved: 'light' },
      { theme: 'system', resolved: 'light' },
    ]);
  });

  test('system follows the system mode live; a forced theme ignores it', () => {
    const { editor, svg, system } = mount();
    const seen = events(editor);
    system.set(true);
    expect(svg.getAttribute('data-theme')).toBe('dark');
    expect(seen).toEqual([{ theme: 'system', resolved: 'dark' }]);
    editor.setTheme('light');
    system.set(false);
    system.set(true);
    expect(seen).toHaveLength(2);
    expect(editor.getResolvedTheme()).toBe('light');
  });

  test('destroy stops watching the system', () => {
    const { editor, system } = mount();
    expect(system.listeners.size).toBeGreaterThan(0);
    editor.destroy();
    expect(system.listeners.size).toBe(0);
  });
});

describe('the UI theme choice', () => {
  test('is stored under its key and read back; junk reads as none', () => {
    const storage = memory();
    expect(storedTheme(storage)).toBeNull();
    storeTheme(storage, 'dark');
    expect(storage.data.get(THEME_KEY)).toBe('dark');
    expect(storedTheme(storage)).toBe('dark');
    storage.data.set(THEME_KEY, 'neon');
    expect(storedTheme(storage)).toBeNull();
    expect(storedTheme(null)).toBeNull();
  });

  test('storage that throws is ignored', () => {
    const refusing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(storedTheme(refusing)).toBeNull();
    expect(() => storeTheme(refusing, 'light')).not.toThrow();
  });

  test('precedence: the host option, then the stored choice, then system', () => {
    const storage = memory();
    expect(startingTheme(undefined, storage)).toBeNull();
    storeTheme(storage, 'dark');
    expect(startingTheme(undefined, storage)).toBe('dark');
    expect(startingTheme('light', storage)).toBeNull();
    expect(startingTheme('system', storage)).toBeNull();
  });

  test('mounting applies the stored choice and keeps the root in step', () => {
    const storage = memory();
    storeTheme(storage, 'dark');
    const { editor } = mount();
    const { root } = fakeContainer();
    const stop = mountTheme(root as unknown as HTMLElement, editor, undefined, storage);
    expect(editor.getTheme()).toBe('dark');
    expect(root.getAttribute('data-theme')).toBe('dark');
    chooseTheme(editor, storage, 'light');
    expect(root.getAttribute('data-theme')).toBe('light');
    expect(storage.data.get(THEME_KEY)).toBe('light');
    stop();
    editor.setTheme('dark');
    expect(root.getAttribute('data-theme')).toBe('light');
  });

  test('a host theme wins over the stored choice, and the user can still change it', () => {
    const storage = memory();
    storeTheme(storage, 'dark');
    const { editor } = mount({ theme: 'light' });
    const { root } = fakeContainer();
    mountTheme(root as unknown as HTMLElement, editor, 'light', storage);
    expect(editor.getTheme()).toBe('light');
    chooseTheme(editor, storage, 'dark');
    expect(editor.getTheme()).toBe('dark');
  });
});

describe('UI tokens', () => {
  test('both themes define the same tokens, and the CSS switches on data-theme', () => {
    expect(Object.keys(UI_THEME.dark).sort()).toEqual(Object.keys(UI_THEME.light).sort());
    expect(THEME_STYLE).toContain(".devella-ui[data-theme='dark']");
    expect(THEME_STYLE).toContain('--dv-label:');
  });
});
