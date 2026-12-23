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

const icon = { body: '<path d="M0 0h1"/>' };

/** A store shared by editors that tells them about every change. */
function watchedPacks() {
  const packs = memoryIconPacks();
  const listeners = new Set<(prefix: string) => void>();
  const tell = (prefix: string) => {
    for (const listener of listeners) listener(prefix);
  };
  return {
    ...packs,
    listeners,
    tell,
    async put(pack) {
      await packs.put(pack);
      tell(pack.prefix);
    },
    async delete(prefix) {
      await packs.delete(prefix);
      tell(prefix);
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  } satisfies IconPackStore & { listeners: unknown; tell: unknown };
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

  test('open editors follow the store: packs added, changed and removed elsewhere', async () => {
    const iconPacks = watchedPacks();
    const editor = mount({ iconPacks });
    const other = mount({ iconPacks });
    await settle();
    const names = (e: Editor) => e.getIconPacks().map((p) => [p.name, p.total, p.own]);

    // Made by the host, as from a folder's menu: the user's own pack in every open editor.
    await iconPacks.put({ prefix: 'my-kit', info: { name: 'Kit' }, icons: { a: icon } });
    await settle();
    expect(names(editor)).toEqual([['Kit', 1, true]]);
    expect(names(other)).toEqual([['Kit', 1, true]]);

    // Made, renamed and removed in one editor: the other one follows.
    await other.makeIconPack([file('b.svg', svg('M0 0h1'))], { name: 'Second' });
    await other.renameIconPack('my-kit', 'Kit 2');
    await settle();
    expect(names(editor)).toEqual([
      ['Kit 2', 1, true],
      ['Second', 1, true],
    ]);
    await editor.removeIconPack('my-kit');
    await settle();
    expect(names(other)).toEqual([['Second', 1, true]]);

    editor.destroy();
    other.destroy();
    expect(iconPacks.listeners.size).toBe(0);
  });

  test("a change in the store leaves unsaved packs and the host's packs alone", async () => {
    const iconPacks = watchedPacks();
    const editor = mount({
      iconPacks: {
        ...iconPacks,
        put: async () => {
          throw new Error('quota');
        },
      },
    });
    await editor.makeIconPack([file('a.svg', svg('M0 0h1'))], { name: 'Session' });
    editor.registerIconPack({ prefix: 'lucide', info: { name: 'Lucide' }, icons: { a: icon } });
    iconPacks.tell('my-session');
    await iconPacks.put({ prefix: 'lucide', info: { name: 'Fake' }, icons: { a: icon } });
    await iconPacks.delete('lucide');
    await settle();
    expect(editor.getIconPacks().map((p) => [p.name, p.own])).toEqual([
      ['Session', true],
      ['Lucide', undefined],
    ]);
    editor.destroy();
  });

  test('a pack kept under another prefix than its own is not registered', async () => {
    const iconPacks: IconPackStore = {
      ...memoryIconPacks(),
      list: async () => ['my-file'],
      get: async () => ({ prefix: 'lucide', icons: { a: icon } }),
    };
    const editor = mount({ iconPacks });
    await settle();
    expect(editor.getIconPacks()).toEqual([]);
    editor.destroy();
  });
});
