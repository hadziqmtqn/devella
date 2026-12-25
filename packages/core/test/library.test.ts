// The Library (#259): IconifyJSON packs checked and drawn, searched with aliases and in pages,
// and icons inserted through the picture import with where they came from, as one undo step.

import { describe, expect, test } from 'vitest';
import {
  createEditor,
  createEmptyDocument,
  type Editor,
  type EditorOptions,
  type IconifyJSON,
  IconLibrary,
  IconPackError,
  type ImageElement,
} from '../src';
import { iconSvg, readIconPack, resolveIcon } from '../src/library/iconify';
import { fakeContainer } from './fake-dom';
import { fakeProcessor } from './image-helpers';

const LUCIDE: IconifyJSON = {
  prefix: 'test-icons',
  info: {
    name: 'Test Icons',
    version: '1.2.0',
    author: { name: 'Someone' },
    license: { title: 'MIT License', spdx: 'MIT' },
  },
  width: 24,
  height: 24,
  icons: {
    house: { body: '<path d="M3 9l9-7 9 7" stroke="currentColor"/>' },
    'arrow-right': { body: '<path d="M5 12h14"/>' },
    old: { body: '<path d="M0 0h1"/>', hidden: true },
    wide: { body: '<path d="M0 0h32"/>', width: 32, height: 16 },
  },
  aliases: {
    home: { parent: 'house' },
    'arrow-left': { parent: 'arrow-right', hFlip: true },
    'arrow-down': { parent: 'arrow-right', rotate: 1 },
    loop: { parent: 'loop' },
  },
};

const LOGOS: IconifyJSON = {
  prefix: 'test-logos',
  info: { name: 'Test Logos', license: { title: 'CC0' } },
  icons: {
    'visual-studio-code': { body: '<path fill="#007acc" d="M0 0h16v16z"/>' },
    laravel: { body: '<path fill="#ff2d20" d="M0 0h16v16z"/>' },
  },
  aliases: { vscode: { parent: 'visual-studio-code' } },
};

const sanitizer = (svg: string) => svg.replace(/<script[\s\S]*?<\/script>/gi, '');

function mount(options: EditorOptions = {}): Editor {
  const { container } = fakeContainer();
  return createEditor(container, {
    document: createEmptyDocument('Library'),
    toolbar: false,
    imageProcessor: fakeProcessor(),
    svgSanitizer: sanitizer,
    ...options,
  });
}

describe('IconifyJSON packs', () => {
  test('a pack is checked: icons without a body and broken aliases are left out', () => {
    const pack = readIconPack({
      prefix: 'p',
      icons: { a: { body: '<path/>' }, b: { width: 'x', body: '' }, c: 3 },
      aliases: { d: { parent: 'a' }, e: {} },
    });
    expect(Object.keys(pack.icons)).toEqual(['a']);
    expect(Object.keys(pack.aliases ?? {})).toEqual(['d']);
  });

  test('no prefix, no icons, or not an object is refused', () => {
    expect(() => readIconPack(null)).toThrow(IconPackError);
    expect(() => readIconPack({ prefix: 'has space', icons: { a: { body: '' } } })).toThrow(
      IconPackError,
    );
    expect(() => readIconPack({ prefix: 'p', icons: {} })).toThrow(IconPackError);
  });

  test('an alias takes its parent body and adds its own flips and turns; loops resolve to null', () => {
    expect(resolveIcon(LUCIDE, 'home')?.body).toBe(LUCIDE.icons.house?.body);
    expect(resolveIcon(LUCIDE, 'arrow-left')).toMatchObject({ hFlip: true, width: 24 });
    expect(resolveIcon(LUCIDE, 'arrow-down')).toMatchObject({ rotate: 1 });
    expect(resolveIcon(LUCIDE, 'loop')).toBeNull();
    expect(resolveIcon(LUCIDE, 'nothing')).toBeNull();
    expect(resolveIcon(LUCIDE, 'wide')).toMatchObject({ width: 32, height: 16 });
  });

  test('drawn as a standalone SVG with its box, flips as a transform', () => {
    const plain = iconSvg(resolveIcon(LUCIDE, 'house') as never);
    expect(plain).toContain('viewBox="0 0 24 24"');
    expect(plain).toContain('width="24"');
    const flipped = iconSvg(resolveIcon(LUCIDE, 'arrow-left') as never);
    expect(flipped).toContain('scale(-1 1)');
    const turned = iconSvg(resolveIcon(LUCIDE, 'arrow-down') as never);
    expect(turned).toContain('rotate(90 12 12)');
  });
});

describe('searching', () => {
  const library = new IconLibrary();
  library.register(LUCIDE);
  library.register(LOGOS, 'logos');

  test('an empty query lists every listed icon; hidden ones are not', () => {
    const { icons, total } = library.search('');
    expect(total).toBe(7);
    expect(icons.map((i) => i.name)).not.toContain('old');
  });

  test('aliases find the icon: "vscode" finds Visual Studio Code, "VS code" too', () => {
    expect(library.search('vscode').icons).toEqual([
      { pack: 'test-logos', name: 'visual-studio-code' },
    ]);
    expect(library.search('Visual Stu').icons[0]?.name).toBe('visual-studio-code');
    expect(library.search('home').icons.map((i) => i.name)).toEqual(['house']);
  });

  test('case and accents do not matter', () => {
    expect(library.search('LÁRAVEL').icons).toEqual([{ pack: 'test-logos', name: 'laravel' }]);
  });

  test('by tab, by pack, and in pages', () => {
    expect(library.search('', { kind: 'logos' }).total).toBe(2);
    expect(library.search('', { pack: 'test-icons' }).total).toBe(5);
    const first = library.search('', { limit: 4 });
    const next = library.search('', { offset: 4, limit: 4 });
    expect(first.icons).toHaveLength(4);
    expect(next.icons[0]).not.toEqual(first.icons[3]);
    expect(first.total).toBe(7);
  });

  test('a pack with the same prefix replaces the old one; removing it removes its icons', () => {
    const lib = new IconLibrary();
    lib.register(LUCIDE);
    lib.register({ ...LUCIDE, icons: { one: { body: '<path/>' } }, aliases: {} });
    expect(lib.search('').total).toBe(1);
    expect(lib.unregister('test-icons')).toBe(true);
    expect(lib.search('').total).toBe(0);
  });
});

describe('the editor', () => {
  test('packs are registered, listed with licence and author, and fire librarychange', () => {
    const editor = mount();
    let fired = 0;
    editor.on('librarychange', () => {
      fired += 1;
    });
    const info = editor.registerIconPack(LOGOS, { kind: 'logos' });
    expect(info).toMatchObject({
      prefix: 'test-logos',
      name: 'Test Logos',
      kind: 'logos',
      total: 2,
    });
    editor.registerIconPack(LUCIDE);
    expect(editor.getIconPacks().map((p) => p.prefix)).toEqual(['test-logos', 'test-icons']);
    expect(editor.getIconPacks()[1]).toMatchObject({
      version: '1.2.0',
      author: { name: 'Someone' },
      license: { spdx: 'MIT' },
    });
    expect(fired).toBe(2);
    editor.unregisterIconPack('test-logos');
    expect(fired).toBe(3);
    editor.destroy();
  });

  test('an @iconify-json package: `icons.json` has no license, `info.json` brings it (#306)', async () => {
    // The two files as published: `info` is not in `icons.json`.
    const icons = {
      prefix: 'lucide',
      icons: { house: { body: '<path d="M3 9l9-7 9 7" stroke="currentColor"/>' } },
      aliases: {},
      lastModified: 1766000000,
      width: 24,
      height: 24,
    };
    const info = {
      prefix: 'lucide',
      name: 'Lucide',
      total: 1,
      author: { name: 'Lucide Contributors', url: 'https://github.com/lucide-icons/lucide' },
      license: { title: 'ISC', spdx: 'ISC' },
      samples: ['house'],
      height: 24,
      category: 'UI 24px',
      palette: false,
    };
    const place = async (pack: unknown) => {
      const editor = mount();
      const { name, license } = editor.registerIconPack(pack);
      const id = await editor.insertIcon('lucide', 'house');
      const doc = editor.getDocument();
      const el = doc.elements.find((e) => e.id === id) as ImageElement;
      editor.destroy();
      return { name, license: license?.spdx, kept: doc.assets[el.assetId]?.source?.license };
    };
    expect(await place(icons)).toEqual({ name: 'lucide', license: undefined, kept: '' });
    expect(await place({ ...icons, info })).toEqual({
      name: 'Lucide',
      license: 'ISC',
      kept: 'ISC',
    });
  });

  test('a bad pack throws IconPackError', () => {
    const editor = mount();
    expect(() => editor.registerIconPack({ prefix: 'x' })).toThrow(IconPackError);
    editor.destroy();
  });

  test('an icon goes in as a tintable image with its provenance, as one undo step', async () => {
    const editor = mount();
    editor.registerIconPack(LUCIDE);
    expect(editor.canInsertIcons()).toBe(true);
    const id = await editor.insertIcon('test-icons', 'home', { at: { x: 500, y: 400 } });
    expect(id).not.toBeNull();
    const doc = editor.getDocument();
    const el = doc.elements.find((e) => e.id === id) as ImageElement;
    expect(el.type).toBe('image');
    const asset = doc.assets[el.assetId];
    expect(asset).toMatchObject({
      kind: 'svg',
      monochrome: true,
      name: 'home.svg',
      source: { pack: 'test-icons', icon: 'home', version: '1.2.0', license: 'MIT' },
    });
    expect(editor.getSelection()).toEqual([id]);
    // One-colour icons take the automatic ink, so they read on paper and on a dark canvas.
    expect(el.tint).toBe('auto');
    editor.undo();
    expect(editor.getDocument().elements).toHaveLength(0);
    editor.destroy();
  });

  test('a coloured logo keeps its own colours', async () => {
    const editor = mount();
    editor.registerIconPack(LOGOS, { kind: 'logos' });
    const id = await editor.insertIcon('test-logos', 'laravel');
    const el = editor.getDocument().elements.find((e) => e.id === id) as ImageElement;
    expect(el.tint).toBeUndefined();
    editor.destroy();
  });

  test('the icon stays when its pack is removed', async () => {
    const editor = mount();
    editor.registerIconPack(LOGOS, { kind: 'logos' });
    const id = await editor.insertIcon('test-logos', 'laravel');
    editor.unregisterIconPack('test-logos');
    expect(editor.getDocument().elements.map((e) => e.id)).toEqual([id]);
    editor.destroy();
  });

  test('without an SVG sanitizer, icons are refused', async () => {
    const editor = mount({ svgSanitizer: undefined });
    editor.registerIconPack(LUCIDE);
    expect(editor.canInsertIcons()).toBe(false);
    expect(await editor.insertIcon('test-icons', 'house')).toBeNull();
    expect(editor.getDocument().elements).toHaveLength(0);
    editor.destroy();
  });

  test('an unknown icon or pack inserts nothing', async () => {
    const editor = mount();
    editor.registerIconPack(LUCIDE);
    expect(await editor.insertIcon('test-icons', 'nope')).toBeNull();
    expect(await editor.insertIcon('nope', 'house')).toBeNull();
    editor.destroy();
  });

  test('previews are the pack’s SVG text', () => {
    const editor = mount();
    editor.registerIconPack(LUCIDE);
    expect(editor.getIconPreview('test-icons', 'house')).toMatch(/^<svg [^>]*viewBox="0 0 24 24"/);
    expect(editor.getIconPreview('test-icons', 'nope')).toBeNull();
    editor.destroy();
  });

  test('an asset the document has is placed again', async () => {
    const editor = mount();
    editor.registerIconPack(LUCIDE);
    const first = (await editor.insertIcon('test-icons', 'house')) as string;
    const el = editor.getDocument().elements[0] as ImageElement;
    const again = editor.insertAsset(el.assetId, { at: { x: 0, y: 0 } });
    expect(again).not.toBe(first);
    expect(editor.getDocument().elements).toHaveLength(2);
    expect(editor.insertAsset('missing')).toBeNull();
    expect(await editor.getAssetFile(el.assetId)).not.toBeNull();
    editor.destroy();
  });

  test('icon sources are searched on request and their icons copied in', async () => {
    const editor = mount();
    const off = editor.registerIconSource({
      id: 'online',
      label: 'Online',
      search: async (query) => [{ id: `x:${query}`, name: query, set: 'X Set', license: 'MIT' }],
      load: async () =>
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M0 0h8"/></svg>',
    });
    expect(editor.getIconSources()).toEqual([{ id: 'online', label: 'Online' }]);
    const [item] = await editor.searchIconSource('online', 'cat');
    const id = await editor.insertSourceIcon('online', item as never);
    const el = editor.getDocument().elements.find((e) => e.id === id) as ImageElement;
    expect(editor.getDocument().assets[el.assetId]?.source).toEqual({
      pack: 'X Set',
      icon: 'cat',
      version: '',
      license: 'MIT',
    });
    off();
    expect(editor.getIconSources()).toEqual([]);
    editor.destroy();
  });

  test('an online source is listed with its host, asked for the tab, and keeps the set id', async () => {
    const editor = mount();
    const asked: string[] = [];
    editor.registerIconSource({
      id: 'iconify',
      label: 'Iconify',
      online: 'api.iconify.design',
      search: async (query, { kind }) => {
        asked.push(kind);
        return [
          { id: `lucide:${query}`, name: query, pack: 'lucide', set: 'Lucide', license: 'ISC' },
        ];
      },
      load: async () =>
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M0 0h8"/></svg>',
    });
    expect(editor.getIconSources()).toEqual([
      { id: 'iconify', label: 'Iconify', online: 'api.iconify.design' },
    ]);
    await editor.searchIconSource('iconify', 'house');
    const [item] = await editor.searchIconSource('iconify', 'house', { kind: 'logos' });
    expect(asked).toEqual(['icons', 'logos']);
    const id = await editor.insertSourceIcon('iconify', item as never);
    const el = editor.getDocument().elements.find((e) => e.id === id) as ImageElement;
    expect(editor.getDocument().assets[el.assetId]?.source?.pack).toBe('lucide');
    editor.destroy();
  });
});
