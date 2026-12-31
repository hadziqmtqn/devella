// Opening a `.devella` file into a store that is slow or fails (#345): the user, or the host, goes
// on meanwhile, and nothing they do may be lost to the file when it is ready.

import { describe, expect, test, vi } from 'vitest';
import {
  type AssetStore,
  createEditor,
  createEmptyDocument,
  type Document,
  type Editor,
  memoryAssetStore,
  writeArchive,
} from '../src';
import { STORE_CALLS } from '../src/image/turns';
import { fakeContainer } from './fake-dom';
import { rect } from './fixtures';
import { fakeProcessor, picture } from './image-helpers';
import { serverAssets } from './server-assets';

function mount(assets: AssetStore, document: Document = createEmptyDocument('Mine')): Editor {
  const { container } = fakeContainer();
  return createEditor(container, {
    ...{ document, assets, toolbar: false, imageProcessor: fakeProcessor() },
  });
}

const id = (i: number) => i.toString(16).padStart(64, '0');

/** A `.devella` file with a picture for each of `ids`. */
function archive(ids: readonly string[]): Blob {
  const document: Document = {
    ...createEmptyDocument('Theirs'),
    elements: ids.map((assetId, i) => ({
      ...{ id: `p${i}`, type: 'image', parentId: null, assetId },
      ...{ x: 0, y: 0, rotation: 0, z: i, locked: false, width: 40, height: 30 },
    })),
    assets: Object.fromEntries(
      ids.map((id) => [
        id,
        {
          ...{ id, kind: 'raster', mime: 'image/webp', width: 4, height: 3, bytes: 1, name: '' },
          ...{ store: 'local', ref: id },
        },
      ]),
    ),
  };
  const files = new Map(ids.map((id) => [id, new TextEncoder().encode(`file ${id}`)]));
  return new Blob([writeArchive(document, files) as BlobPart]);
}

describe('while the pictures are being stored', () => {
  /** An editor in the middle of opening a file with more pictures than are sent at once. */
  async function opening() {
    const server = serverAssets();
    server.slow = true;
    const editor = mount(server.store, {
      ...createEmptyDocument('Mine'),
      elements: [rect('r', 0, 0)],
    });
    const done = editor.importArchive(
      archive(Array.from({ length: STORE_CALLS + 4 }, (_, i) => id(i))),
    );
    await vi.waitFor(() => expect(server.waiting()).toBe(STORE_CALLS));
    /** Lets the server answer until the import is over. */
    const finish = async () => {
      server.slow = false;
      server.answer();
      return done;
    };
    return { server, editor, finish };
  }
  const changed = { ok: false, problem: 'changed', missing: 0, notStored: 0 };

  test('they go a few at a time, and all of them get there', async () => {
    const { server, editor, finish } = await opening();
    expect(server.asked).toHaveLength(STORE_CALLS);
    expect(await finish()).toEqual({ ok: true, missing: 0, notStored: 0 });
    expect(server.asked).toHaveLength(STORE_CALLS + 4);
    expect(editor.getDocument().title).toBe('Theirs');
  });

  test('another note the host shows stays, and what was not sent yet is not', async () => {
    const { server, editor, finish } = await opening();
    editor.load({ ...createEmptyDocument('Another'), elements: [rect('b', 0, 0)] });
    expect(await finish()).toEqual(changed);
    expect(editor.getDocument().title).toBe('Another');
    expect(editor.getDocument().elements.map((el) => el.id)).toEqual(['b']);
    expect(server.asked).toHaveLength(STORE_CALLS);
  });

  test('the same note loaded once more counts as another one', async () => {
    const { editor, finish } = await opening();
    editor.load(JSON.parse(JSON.stringify(editor.getDocument())));
    expect(await finish()).toEqual(changed);
  });

  test('an edit stays, with its undo step', async () => {
    const { editor, finish } = await opening();
    editor.setCanvas({ color: '#fdf6e3' });
    expect(await finish()).toEqual(changed);
    expect(editor.getDocument()).toMatchObject({ title: 'Mine', canvas: { color: '#fdf6e3' } });
    expect(editor.canUndo()).toBe(true);
  });

  test('panning is no edit, nor is one that was undone', async () => {
    const { editor, finish } = await opening();
    editor.zoomTo(2);
    editor.setCanvas({ color: '#fdf6e3' });
    editor.undo();
    expect(await finish()).toMatchObject({ ok: true });
    expect(editor.getDocument().title).toBe('Theirs');
  });

  test('a picture added meanwhile stays, however long its own upload takes', async () => {
    const { server, editor, finish } = await opening();
    let land = () => {};
    const { put } = server.store;
    server.store.put = async (file, meta) => {
      if (file.size === 4) await new Promise<void>((resolve) => (land = resolve)); // the added one
      return put(file, meta);
    };
    const adding = editor.insertImages([picture(40, 20)]);
    const done = finish();
    // The file's own pictures are all there: the import waits for this one only.
    await vi.waitFor(() => expect(server.asked).toHaveLength(STORE_CALLS + 4));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(editor.getDocument().title).toBe('Mine');
    land();
    expect((await adding).ids).toHaveLength(1);
    expect(await done).toEqual(changed);
    expect(editor.getDocument().elements.map((el) => el.type)).toEqual(['shape', 'image']);
  });

  test('a picture that could not be added does not keep the file from opening', async () => {
    const { server, editor, finish } = await opening();
    const { put } = server.store;
    server.store.put = async (file, meta) => {
      if (file.size === 4) throw new Error('413');
      return put(file, meta);
    };
    const adding = editor.insertImages([picture(40, 20)]);
    expect(await finish()).toMatchObject({ ok: true });
    expect((await adding).failed).toHaveLength(1);
    expect(editor.getDocument().title).toBe('Theirs');
  });

  test('an editor that goes meanwhile leaves no error', async () => {
    const { server, editor, finish } = await opening();
    editor.destroy();
    expect(await finish()).toEqual(changed);
    expect(server.asked).toHaveLength(STORE_CALLS);
  });
});

describe('what the store does not take', () => {
  test('pictures it could not keep are told apart from those not in the file', async () => {
    const good = memoryAssetStore();
    const editor = mount({
      ...good,
      put: async (file, meta) => {
        if (meta.hash === id(2)) throw new Error('503');
        return good.put(file, meta);
      },
    });
    const partial = archive([id(1), id(2), id(3)]);
    expect(await editor.importArchive(partial)).toEqual({ ok: true, missing: 1, notStored: 1 });
    expect(await editor.getAssetFile(id(1))).not.toBeNull();
    expect(await editor.getAssetFile(id(2))).toBeNull();
  });

  test('ids no import gives never reach it: a host puts them into an address', async () => {
    const put = vi.fn(async (_: Blob, { hash }: { hash: string }) => hash);
    const editor = mount({ kind: 'proxy', get: async () => null, put });
    const bad = ['..', '..\\..\\account', 'A'.repeat(64), `${id(1)}?x=1`, 'aa11'];
    const result = await editor.importArchive(archive([...bad, id(1)]));
    expect(result).toEqual({ ok: true, missing: bad.length, notStored: 0 });
    expect(put.mock.calls.map(([, meta]) => meta.hash)).toEqual([id(1)]);
  });
});

describe('a store set again while a file is on its way', () => {
  // What `<devella-canvas>` does when its `assets` is set: each call goes to the latest one.
  function swapping() {
    const server = serverAssets();
    server.slow = true;
    let current: AssetStore = server.store;
    const assets: AssetStore = {
      get kind() {
        return current.kind;
      },
      put: (file, meta) => current.put(file, meta),
      get: (ref) => current.get(ref),
    };
    const swap = () => {
      current = memoryAssetStore();
      server.answer();
    };
    return { server, assets, swap };
  }

  test('the document says where each file really went', async () => {
    for (const add of [
      (editor: Editor) => editor.insertImages([picture(40, 20)]),
      (editor: Editor) => editor.importArchive(archive([id(1)])),
    ]) {
      const { server, assets, swap } = swapping();
      const editor = mount(assets);
      const adding = add(editor);
      await vi.waitFor(() => expect(server.waiting()).toBe(1));
      swap();
      await adding;
      const [asset] = Object.values(editor.getDocument().assets);
      expect(asset).toMatchObject({ store: 'proxy', ref: `ws/${asset?.id}` });
    }
  });
});
