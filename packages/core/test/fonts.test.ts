import { describe, expect, test } from 'vitest';
import {
  BUNDLED_FONTS,
  createEditor,
  DEFAULT_FONT,
  type FontSource,
  registerFonts,
  resolveFonts,
} from '../src';
import { onFontsLoaded } from '../src/fonts';
import { FakeDocument, FakeEventTarget } from './fake-dom';

// The files themselves are checked in scripts/fonts.test.ts, which has Node's file system.
const fontsDir = new URL('../fonts/', import.meta.url).href;
const FAMILIES = ['Patrick Hand', 'Caveat', 'Gochi Hand', 'Kalam', 'Playpen Sans', 'Pacifico'];

describe('bundled fonts', () => {
  test('are the six handwriting fonts, Patrick Hand first as the default', () => {
    expect(DEFAULT_FONT).toBe('Patrick Hand');
    expect([...new Set(BUNDLED_FONTS.map((font) => font.name))]).toEqual(FAMILIES);
    expect(BUNDLED_FONTS.map((font) => [font.name, font.weight])).toEqual([
      ['Patrick Hand', 400],
      ['Caveat', '400 700'],
      ['Gochi Hand', 400],
      ['Kalam', 400],
      ['Kalam', 700],
      ['Playpen Sans', 400],
      ['Playpen Sans', 600],
      ['Pacifico', 400],
    ]);
    expect(Object.isFrozen(BUNDLED_FONTS)).toBe(true);
    expect(BUNDLED_FONTS.every(Object.isFrozen)).toBe(true);
  });

  test('point at woff2 files in the fonts/ folder of the package, with the Latin range', () => {
    for (const font of BUNDLED_FONTS) {
      expect(String(font.url)).toMatch(/\.woff2$/);
      expect(String(font.url).startsWith(fontsDir)).toBe(true);
      expect(font.unicodeRange).toMatch(/^U\+0000-00FF, /);
    }
  });
});

describe('resolveFonts (the fonts option)', () => {
  test('without host fonts, is the bundled list', () => {
    expect(resolveFonts()).toEqual(BUNDLED_FONTS);
    expect(resolveFonts([])).toEqual(BUNDLED_FONTS);
  });

  test('adds host fonts after the bundled ones', () => {
    const mine = { name: 'My Hand', url: '/fonts/my-hand.woff2' };
    expect(resolveFonts([mine])).toEqual([...BUNDLED_FONTS, mine]);
  });

  test('a host font replaces every bundled face of that family, ignoring case', () => {
    const kalam = { name: ' kalam ', url: '/fonts/kalam.woff2', weight: '300 700' };
    const caveat = { name: 'Caveat', url: new URL('https://example.test/caveat.woff2') };
    const resolved = resolveFonts([kalam, caveat]);
    expect(resolved.map((font) => font.name)).toEqual([
      'Patrick Hand',
      'Gochi Hand',
      'Playpen Sans',
      'Playpen Sans',
      'Pacifico',
      ' kalam ',
      'Caveat',
    ]);
    expect(resolved.at(-1)).toBe(caveat);
  });

  test('rejects an entry without a name or url', () => {
    const bad = (font: unknown) => () => resolveFonts([font as FontSource]);
    expect(bad({ url: '/a.woff2' })).toThrow(new TypeError('fonts[0] needs a name'));
    expect(bad({ name: '  ', url: '/a.woff2' })).toThrow(TypeError);
    expect(bad({ name: 'A' })).toThrow(new TypeError('fonts[0] (A) needs a url'));
    expect(bad({ name: 'A', url: '' })).toThrow(TypeError);
    expect(bad(null)).toThrow(TypeError);
  });
});

class FakeFontFace {
  constructor(
    readonly family: string,
    readonly source: string,
    readonly descriptors: FontFaceDescriptors,
  ) {}
}

// A page with the CSS Font Loading API: `document.fonts` and `window.FontFace`.
function fontPage() {
  const fonts = new Set<FakeFontFace>();
  const win = Object.assign(new FakeEventTarget(), {
    FontFace: FakeFontFace,
    getComputedStyle: () => ({ position: 'relative', backgroundColor: 'rgba(0, 0, 0, 0)' }),
  });
  const doc = Object.assign(new FakeDocument(), { fonts });
  doc.defaultView = win;
  const page = doc as unknown as globalThis.Document;
  return { doc, page, fonts, faces: () => [...fonts] };
}

describe('registerFonts', () => {
  test('adds one face per bundled file to document.fonts, loaded on first use', () => {
    const { page, faces } = fontPage();
    registerFonts(page);
    expect(faces().map((face) => [face.family, face.descriptors.weight])).toEqual([
      ['Patrick Hand', '400'],
      ['Caveat', '400 700'],
      ['Gochi Hand', '400'],
      ['Kalam', '400'],
      ['Kalam', '700'],
      ['Playpen Sans', '400'],
      ['Playpen Sans', '600'],
      ['Pacifico', '400'],
    ]);
    const [patrick] = faces();
    expect(patrick?.source).toBe(`url("${BUNDLED_FONTS[0]?.url}")`);
    expect(patrick?.descriptors).toMatchObject({ style: 'normal', display: 'swap' });
    expect(patrick?.descriptors.unicodeRange).toBe(BUNDLED_FONTS[0]?.unicodeRange);
  });

  test('adds a face once per page, and again if something removed it', () => {
    const { page, fonts, faces } = fontPage();
    registerFonts(page);
    registerFonts(page);
    expect(fonts.size).toBe(8);
    const [first] = faces();
    if (first) fonts.delete(first);
    registerFonts(page);
    expect(fonts.size).toBe(8);
    expect(fontPage().fonts.size).toBe(0);
  });

  test('registers host fonts with their descriptors, and leaves out replaced ones', () => {
    const { page, faces } = fontPage();
    registerFonts(page, [
      { name: 'Caveat', url: '/my "caveat".woff2', weight: 600, style: 'italic' },
      { name: ' My Hand ', url: new URL('https://example.test/my-hand.woff2') },
    ]);
    const families = faces().map((face) => face.family);
    expect(families.filter((family) => family === 'Caveat')).toHaveLength(1);
    const caveat = faces().find((face) => face.family === 'Caveat');
    expect(caveat?.source).toBe('url("/my \\"caveat\\".woff2")');
    expect(caveat?.descriptors).toEqual({
      weight: '600',
      style: 'italic',
      display: 'swap',
      // Contextual alternates off (#184).
      featureSettings: '"calt" 0',
    });
    const mine = faces().at(-1);
    expect(mine?.family).toBe('My Hand');
    expect(mine?.source).toBe('url("https://example.test/my-hand.woff2")');
  });

  test('does nothing without the font loading API, but still checks the entries', () => {
    const doc = new FakeDocument() as unknown as globalThis.Document;
    expect(() => registerFonts(doc)).not.toThrow();
    expect(() => registerFonts(doc, [{ name: '', url: '/a.woff2' }])).toThrow(TypeError);
  });
});

describe('createEditor and fonts', () => {
  test('registers the bundled fonts and the fonts option when it mounts', () => {
    const { doc, faces } = fontPage();
    const container = doc.createElement('div') as unknown as HTMLElement;
    const editor = createEditor(container, {
      toolbar: false,
      fonts: [{ name: 'My Hand', url: '/fonts/my-hand.woff2' }],
    });
    expect([...new Set(faces().map((face) => face.family))]).toEqual([...FAMILIES, 'My Hand']);
    editor.destroy();
    // Kept for the next editor on the page.
    expect(faces()).toHaveLength(9);
  });

  test('a bad fonts entry throws before anything is mounted', () => {
    const { doc, fonts } = fontPage();
    const root = doc.createElement('div');
    const bad = [{ name: 'Nameless' }] as unknown as FontSource[];
    expect(() => createEditor(root as unknown as HTMLElement, { fonts: bad })).toThrow(TypeError);
    expect(root.childNodes).toHaveLength(0);
    expect(fonts.size).toBe(0);
  });
});

describe('onFontsLoaded', () => {
  // A page's font set: `loading` starts a wave, `settle` ends it (`ready` resolves).
  function loadingPage(status: 'loading' | 'loaded' = 'loaded') {
    const fonts = Object.assign(new FakeEventTarget(), { status, ready: Promise.resolve() });
    let settle = () => {};
    const load = () => {
      fonts.status = 'loading';
      fonts.ready = new Promise<void>((resolve) => {
        settle = () => {
          fonts.status = 'loaded';
          resolve();
        };
      });
    };
    if (status === 'loading') load();
    const page = { fonts } as unknown as Pick<globalThis.Document, 'fonts'>;
    return { page, fonts, load, settle: () => settle() };
  }
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  test('calls back once per wave, when ready settles (loading and loadingdone)', async () => {
    const { page, fonts, load, settle } = loadingPage();
    let calls = 0;
    onFontsLoaded(page, () => calls++);
    load();
    fonts.dispatch({ type: 'loading' });
    fonts.dispatch({ type: 'loadingdone' });
    await flush();
    expect(calls).toBe(0);
    settle();
    await flush();
    expect(calls).toBe(1);
  });

  test('WebKit: loading without loadingdone still calls back', async () => {
    const { page, fonts, load, settle } = loadingPage();
    let calls = 0;
    onFontsLoaded(page, () => calls++);
    load();
    fonts.dispatch({ type: 'loading' });
    settle();
    await flush();
    expect(calls).toBe(1);
  });

  test('a wave already under way when it starts counts too', async () => {
    const { page, settle } = loadingPage('loading');
    let calls = 0;
    onFontsLoaded(page, () => calls++);
    settle();
    await flush();
    expect(calls).toBe(1);
  });

  test('once stopped, it does not call back, not even for the wave under way', async () => {
    const { page, fonts, load, settle } = loadingPage();
    let calls = 0;
    const stop = onFontsLoaded(page, () => calls++);
    load();
    fonts.dispatch({ type: 'loading' });
    stop();
    settle();
    await flush();
    expect(calls).toBe(0);
    expect(fonts.listeners.get('loading')?.size).toBe(0);
    expect(fonts.listeners.get('loadingdone')?.size).toBe(0);
  });

  test('does nothing without the font loading API', () => {
    expect(() => onFontsLoaded(undefined, () => {})()).not.toThrow();
    expect(() => onFontsLoaded({} as Pick<globalThis.Document, 'fonts'>, () => {})()).not.toThrow();
  });
});
