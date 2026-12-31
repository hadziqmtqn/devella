// An asset store a host wrote (#345): it may answer late, fail, throw instead of rejecting, or give
// no ref. None of that may reach the page as an error, or the document as something it cannot be
// opened with again.

import { describe, expect, test, vi } from 'vitest';
import {
  type AssetStore,
  checkAssetStore,
  copyPayload,
  createEditor,
  createEmptyDocument,
  type Document,
  type Editor,
  type EditorOptions,
  type ImageElement,
  loadDocument,
  memoryAssetStore,
  writePayload,
} from '../src';
import { AssetCache } from '../src/image/cache';
import { fakeContainer } from './fake-dom';
import { fakeProcessor, picture } from './image-helpers';
import { serverAssets } from './server-assets';

function mount(assets: AssetStore, options: EditorOptions = {}) {
  const { container } = fakeContainer();
  const editor = createEditor(container, {
    document: createEmptyDocument('Pictures'),
    toolbar: false,
    imageProcessor: fakeProcessor(),
    assets,
    ...options,
  });
  const pictures = () =>
    editor.getDocument().elements.filter((el): el is ImageElement => el.type === 'image');
  return { editor, pictures };
}

const plain = (doc: unknown): Document => JSON.parse(JSON.stringify(doc));

describe('a store that answers late', () => {
  test('other changes and undo go on; the picture lands as its own undo step', async () => {
    const server = serverAssets();
    server.slow = true;
    const { editor, pictures } = mount(server.store);
    const adding = editor.insertImages([picture(40, 20)]);
    await vi.waitFor(() => expect(server.waiting()).toBe(1));
    editor.setCanvas({ color: '#fdf6e3' });
    editor.undo();
    editor.setCanvas({ color: '#eef4ff' });
    expect(pictures()).toHaveLength(0);

    server.answer();
    expect((await adding).ids).toHaveLength(1);
    const [asset] = Object.values(editor.getDocument().assets);
    expect(asset).toMatchObject({ store: 'proxy', ref: `ws/${asset?.id}` });
    editor.undo();
    expect(pictures()).toHaveLength(0);
    expect(editor.getDocument().canvas.color).toBe('#eef4ff');
    editor.redo();
    expect(pictures()).toHaveLength(1);
  });

  test('an export and a .devella file wait for the files, asked for all at once', async () => {
    const server = serverAssets();
    const first = mount(server.store);
    await first.editor.insertImages([picture(40, 20), picture(30, 30)]);
    const saved = plain(first.editor.getDocument());

    server.slow = true;
    const { editor } = mount(server.store, { document: saved });
    const archive = editor.exportArchive();
    const exported = editor.exportSvg({ scope: 'canvas' });
    await vi.waitFor(() => expect(server.waiting()).toBe(2));
    server.answer();
    expect((await exported)[0]?.match(/href="data:image\/webp/g)).toHaveLength(2);

    // Into another app's store, whose uploads all start at once too.
    const other = serverAssets();
    other.slow = true;
    const there = mount(other.store);
    const opening = there.editor.importArchive(await archive);
    await vi.waitFor(() => expect(other.waiting()).toBe(2));
    other.answer();
    expect(await opening).toEqual({ ok: true, missing: 0, notStored: 0 });
    expect(there.pictures()).toHaveLength(2);
  });
});

describe('a store that fails', () => {
  const throwing = (): never => {
    throw new Error('no session');
  };
  const cases: [string, Partial<AssetStore>][] = [
    ['rejects', { put: () => Promise.reject(new Error('503')) }],
    ['throws', { put: throwing }],
    ['gives no ref', { put: (async () => undefined) as unknown as AssetStore['put'] }],
    ['gives an empty ref', { put: async () => '' }],
  ];
  test.each(cases)('a put that %s: not-stored, and no block', async (_, part) => {
    const { editor, pictures } = mount({ ...memoryAssetStore(), ...part });
    const before = editor.getDocument();
    const { ids, failed } = await editor.insertImages([picture(40, 20, 'a.png')]);
    expect(ids).toEqual([]);
    expect(failed).toEqual([{ name: 'a.png', problem: 'not-stored' }]);
    expect(pictures()).toHaveLength(0);
    expect(editor.getDocument().assets).toBe(before.assets);
    expect(editor.canUndo()).toBe(false);
  });

  test('one failed upload does not hold up the next import', async () => {
    const server = serverAssets();
    server.down = true;
    const { editor, pictures } = mount(server.store);
    expect((await editor.insertImages([picture(40, 20)])).failed).toHaveLength(1);
    server.down = false;
    expect((await editor.insertImages([picture(40, 20)])).failed).toHaveLength(0);
    expect(pictures()).toHaveLength(1);
    expect(() => loadDocument(plain(editor.getDocument()))).not.toThrow();
  });

  test('a get that throws or gives nothing is a missing file, and exports go on', async () => {
    const server = serverAssets();
    const { editor } = mount(server.store);
    await editor.insertImages([picture(40, 20)]);
    const document = plain(editor.getDocument());
    const [id] = Object.keys(document.assets) as [string];
    const nothing = (async () => undefined) as unknown as AssetStore['get'];
    for (const get of [throwing, nothing]) {
      const other = mount({ ...server.store, get }, { document });
      expect(await other.editor.getAssetFile(id)).toBeNull();
      const [svg] = await other.editor.exportSvg({ scope: 'canvas' });
      expect(svg).not.toContain('data:image');
    }
  });

  test("an export's preview leaves a server alone that just failed; the export does not", async () => {
    const server = serverAssets();
    const { editor } = mount(server.store);
    await editor.insertImages([picture(40, 20)]);
    server.down = true;
    server.asked.length = 0;
    const other = mount(server.store, { document: plain(editor.getDocument()) }).editor;
    const draw = async (preview: boolean) =>
      (await other.exportSvg({ scope: 'canvas', preview }))[0]?.includes('data:image/webp');
    expect(await draw(true)).toBe(false);
    const { length } = server.asked;
    expect(length).toBeGreaterThan(0);
    expect(await draw(true)).toBe(false);
    expect(server.asked).toHaveLength(length);
    server.down = false;
    expect(await draw(false)).toBe(true);
  });

  test('a cleanup that throws stops neither the editor nor the imports', async () => {
    const { editor, pictures } = mount({ ...memoryAssetStore(), retain: throwing });
    await editor.insertImages([picture(40, 20)]);
    expect(pictures()).toHaveLength(1);
  });

  test('a file the store failed to give is asked for again, one it does not have is not', async () => {
    const server = serverAssets();
    await server.store.put(new Blob(['x']), { hash: 'a', mime: 'image/webp', width: 1, height: 1 });
    server.asked.length = 0;
    let changed = 0;
    const document = createEmptyDocument('x');
    const cache = new AssetCache({
      store: server.store,
      document: () => document,
      urls: { createObjectURL: () => 'blob:1', revokeObjectURL: () => {} },
      changed: () => changed++,
    });
    server.down = true;
    expect(cache.href('ws/a')).toBeUndefined();
    expect(await cache.file('ws/a')).toBeNull();
    await vi.waitFor(() => expect(cache.href('ws/a')).toBeNull());
    // Redraws do not ask again, whoever needs the file does.
    expect(server.asked).toEqual(['get ws/a']);
    expect(await cache.file('ws/a')).toBeNull();
    expect(server.asked).toHaveLength(2);
    expect(changed).toBe(1);

    server.down = false;
    expect(await cache.file('ws/a')).not.toBeNull();
    await vi.waitFor(() => expect(cache.href('ws/a')).toBe('blob:1'));
    expect(changed).toBe(2);
    expect(await cache.file('gone')).toBeNull();
    await vi.waitFor(() => expect(cache.href('gone')).toBeNull());
    const asked = server.asked.length;
    expect(await cache.file('gone')).toBeNull();
    expect(server.asked).toHaveLength(asked);
    cache.destroy();
  });
});

describe('a file that comes without its type', () => {
  test('has the one the document says; an image type it came with is kept', async () => {
    const asset = (id: string, mime: string) => ({
      ...{ id, kind: 'raster', mime, width: 4, height: 3, bytes: 1, name: '' },
      ...{ store: 'proxy', ref: id },
    });
    const document = {
      ...plain(createEmptyDocument('Types')),
      assets: {
        svg: { ...asset('svg', 'image/svg+xml'), kind: 'svg' },
        webp: asset('webp', 'image/webp'),
        odd: asset('odd', 'text/html'),
      },
    };
    const sent = { svg: 'application/octet-stream', webp: 'image/png', odd: '' };
    const { editor } = mount(
      {
        kind: 'proxy',
        put: async () => 'x',
        get: async (ref) => new Blob(['<svg/>'], { type: sent[ref as keyof typeof sent] }),
      },
      { document },
    );
    const type = async (id: string) => (await editor.getAssetFile(id))?.type;
    expect(await type('svg')).toBe('image/svg+xml');
    expect(await (await editor.getAssetFile('svg'))?.text()).toBe('<svg/>');
    expect(await type('webp')).toBe('image/png');
    expect(await type('odd')).toBe('');
  });
});

describe('what is no store', () => {
  test('is refused at once: its kind would leave a document that cannot be opened', () => {
    const good = memoryAssetStore();
    expect(() => checkAssetStore(good)).not.toThrow();
    const bad = [{ ...good, kind: 'r2' }, { ...good, kind: undefined }, { kind: 'proxy' }];
    for (const store of bad as unknown as AssetStore[]) {
      expect(() => checkAssetStore(store)).toThrow(TypeError);
      expect(() => mount(store)).toThrow(TypeError);
      // Nothing is left on the page: the host may try again in the same place.
      const { container, root } = fakeContainer();
      expect(() => createEditor(container, { assets: () => store })).toThrow(TypeError);
      expect(root.children).toHaveLength(0);
    }
  });
});

test('without a store, or with null as plain JavaScript passes it, files are kept in memory', async () => {
  for (const none of [undefined, null]) {
    const { editor } = mount(none as unknown as AssetStore);
    await editor.insertImages([picture(40, 20)]);
    expect(Object.values(editor.getDocument().assets)).toMatchObject([{ store: 'local' }]);
  }
  expect(() => mount((() => null) as unknown as AssetStore)).toThrow(/`kind` must be/);
});

describe('pasting between editors', () => {
  // The text a copy puts on the system clipboard.
  const copyOf = (editor: Editor, ids: string[]) => {
    const payload = copyPayload(editor.getDocument(), ids);
    return payload ? writePayload(payload) : '';
  };

  test('the same store: the pasted picture has its file, and keeps its ref', async () => {
    const server = serverAssets();
    const here = mount(server.store);
    const { ids } = await here.editor.insertImages([picture(40, 20)]);
    const text = copyOf(here.editor, ids);
    const there = mount(server.store);
    await there.editor.pasteElements({ text });
    const [pasted] = there.pictures();
    expect(there.editor.getDocument().assets).toEqual(here.editor.getDocument().assets);
    expect(await there.editor.getAssetFile(pasted?.assetId ?? '')).not.toBeNull();
  });

  test('another store does not have the file; adding the picture there mends it for good', async () => {
    const here = mount(serverAssets().store);
    const { ids } = await here.editor.insertImages([picture(40, 20)]);
    const there = mount(memoryAssetStore());
    await there.editor.pasteElements({ text: copyOf(here.editor, ids) });
    const id = there.pictures()[0]?.assetId ?? '';
    expect(await there.editor.getAssetFile(id)).toBeNull();
    await there.editor.insertImages([picture(40, 20)]);
    expect(await there.editor.getAssetFile(id)).not.toBeNull();
    expect(there.editor.getDocument().assets[id]).toMatchObject({ store: 'local', ref: id });
  });
});
