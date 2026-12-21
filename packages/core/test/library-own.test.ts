// The user's own icon packs (#260): made from SVG files, kept in the host's pack store, registered
// again when an editor mounts, renamed and removed; packs the host registered are not theirs to
// change.

import { describe, expect, test } from 'vitest';
import {
  createEditor,
  createEmptyDocument,
  type Editor,
  type EditorOptions,
  IconPackError,
  type IconPackStore,
  type ImageElement,
  memoryIconPacks,
} from '../src';
import { fakeContainer } from './fake-dom';
import { fakeProcessor } from './image-helpers';

const sanitizer = (svg: string) => svg.replace(/<script[\s\S]*?<\/script>/gi, '');
const svg = (d: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const file = (name: string, text: string) =>
  Object.assign(
    new Blob([text], { type: name.endsWith('.svg') ? 'image/svg+xml' : 'text/plain' }),
    {
      name,
    },
  );

function mount(options: EditorOptions = {}): Editor {
  const { container } = fakeContainer();
  return createEditor(container, {
    document: createEmptyDocument('Own packs'),
    toolbar: false,
    imageProcessor: fakeProcessor(),
    svgSanitizer: sanitizer,
    ...options,
  });
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('own icon packs', () => {
  test('a pack made from SVG files is searched, placed and kept in the store', async () => {
    const iconPacks = memoryIconPacks();
    const editor = mount({ iconPacks });
    const changes: number[] = [];
    editor.on('librarychange', () => changes.push(1));
    const result = await editor.makeIconPack(
      [file('Star.svg', svg('M12 2l3 7h7z')), file('moon.svg', svg('M2 2h4')), file('a.txt', 'x')],
      { name: '  Brand   kit ' },
    );
    expect(result.pack).toMatchObject({
      prefix: 'my-brand-kit',
      name: 'Brand kit',
      kind: 'icons',
      total: 2,
      own: true,
    });
    expect(result.problems).toEqual([{ file: 'a.txt', problem: 'not-svg' }]);
    expect(result.saved).toBe(true);
    expect(changes.length).toBeGreaterThan(0);
    expect(await iconPacks.list()).toEqual(['my-brand-kit']);

    expect(editor.searchIcons('star').icons).toEqual([{ pack: 'my-brand-kit', name: 'star' }]);
    const id = await editor.insertIcon('my-brand-kit', 'star');
    const el = editor.getDocument().elements.find((e) => e.id === id) as ImageElement;
    // One colour: drawn in the ink.
    expect(el.tint).toBe('auto');
    expect(editor.getDocument().assets[el.assetId]?.source?.pack).toBe('my-brand-kit');
    editor.destroy();
  });

  test('kept packs are registered when another editor mounts; renamed and removed there', async () => {
    const iconPacks = memoryIconPacks();
    const first = mount({ iconPacks });
    await first.makeIconPack([file('a.svg', svg('M1 1h2'))], { name: 'Mine' });
    first.destroy();

    const second = mount({ iconPacks });
    await settle();
    expect(second.getIconPacks()).toEqual([
      expect.objectContaining({ prefix: 'my-mine', name: 'Mine', own: true }),
    ]);
    expect(await second.renameIconPack('my-mine', 'Renamed')).toBe(true);
    expect(second.getIconPacks()[0]?.name).toBe('Renamed');
    expect(((await iconPacks.get('my-mine')) as { info: { name: string } }).info.name).toBe(
      'Renamed',
    );
    expect(await second.removeIconPack('my-mine')).toBe(true);
    expect(second.getIconPacks()).toEqual([]);
    expect(await iconPacks.list()).toEqual([]);
    second.destroy();
  });

  test('packs the host registered cannot be renamed or removed; prefixes never clash', async () => {
    const editor = mount();
    editor.registerIconPack({ prefix: 'my-icons', icons: { a: { body: '<path/>' } } });
    expect(await editor.renameIconPack('my-icons', 'x')).toBe(false);
    expect(await editor.removeIconPack('my-icons')).toBe(false);
    const { pack } = await editor.makeIconPack([file('b.svg', svg('M0 0h1'))]);
    // No name given: the default one, with a prefix of its own.
    expect(pack).toMatchObject({ prefix: 'my-icons-2', name: 'My icons' });
    expect(editor.getIconPacks().map((p) => p.prefix)).toEqual(['my-icons', 'my-icons-2']);
    editor.destroy();
  });

  test('a store that fails keeps the pack for the session; no sanitizer is refused', async () => {
    const failing: IconPackStore = {
      ...memoryIconPacks(),
      put: async () => {
        throw new Error('quota');
      },
    };
    const editor = mount({ iconPacks: failing });
    const result = await editor.makeIconPack([file('a.svg', svg('M0 0h1'))], { name: 'Kit' });
    expect(result.saved).toBe(false);
    expect(editor.getIconPacks()).toHaveLength(1);
    editor.destroy();

    const unsafe = mount({ svgSanitizer: undefined });
    await expect(unsafe.makeIconPack([file('a.svg', svg('M0 0h1'))])).rejects.toThrow(
      IconPackError,
    );
    unsafe.destroy();
  });

  test('nothing usable makes no pack; an unreadable kept pack is left out', async () => {
    const iconPacks = memoryIconPacks();
    await iconPacks.put({ prefix: 'my-ok', icons: { a: { body: '<path/>' } } });
    const broken: IconPackStore = {
      ...iconPacks,
      list: async () => ['my-broken', 'my-ok'],
      get: async (prefix) => (prefix === 'my-broken' ? { prefix: 3 } : iconPacks.get(prefix)),
    };
    const editor = mount({ iconPacks: broken });
    await settle();
    expect(editor.getIconPacks().map((p) => p.prefix)).toEqual(['my-ok']);
    const none = await editor.makeIconPack([file('x.txt', 'x')]);
    expect(none).toEqual({
      pack: null,
      problems: [{ file: 'x.txt', problem: 'not-svg' }],
      saved: false,
    });
    editor.destroy();
  });
});
