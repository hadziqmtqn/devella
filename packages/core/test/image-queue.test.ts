// Image imports and the command queue (#37): what deleting, moving, undoing and exporting do while
// a picture is still processing, and the cleanup of files no picture needs any more. The
// processor is held until the test releases it.

import { describe, expect, test, vi } from 'vitest';
import {
  type AssetStore,
  createDocumentStore,
  createEditor,
  createEmptyDocument,
  type ImageElement,
  memoryAssetStore,
} from '../src';
import { Images } from '../src/image/api';
import { AssetCache } from '../src/image/cache';
import { AssetCleanup } from '../src/image/cleanup';
import type { DocumentStore } from '../src/store';
import { fakeContainer } from './fake-dom';
import { assetIdOf, picture, slowProcessor } from './image-helpers';

/** A memory store whose cleanups can be held, like a slow IndexedDB transaction. */
function holdableAssets(): AssetStore & { hold(): () => void; retains: number } {
  const inner = memoryAssetStore();
  let gate: Promise<void> | null = null;
  const store = {
    kind: inner.kind,
    retains: 0,
    put: inner.put,
    get: inner.get,
    async retain(owner: string, used: ReadonlySet<string>) {
      store.retains += 1;
      if (gate) await gate;
      return inner.retain?.(owner, used);
    },
    hold() {
      let open = () => {};
      gate = new Promise<void>((resolve) => {
        open = () => {
          gate = null;
          resolve();
        };
      });
      return open;
    },
  };
  return store;
}

/** The picture parts of an editor, without a DOM: a store, the commands, the cache, the cleanup. */
function setup(historyLimit = 150) {
  const store = createDocumentStore(createEmptyDocument('Pictures'), { historyLimit });
  const assets = holdableAssets();
  const processor = slowProcessor();
  let urls = 0;
  const cache = new AssetCache({
    store: assets,
    document: () => store.document,
    urls: { createObjectURL: () => `blob:${++urls}`, revokeObjectURL: () => {} },
    changed: () => {},
  });
  const cleanup = new AssetCleanup({ store, assets, forget: (used) => cache.forgetExcept(used) });
  let selection: readonly string[] = [];
  const images = new Images({
    store,
    assets,
    cache,
    cleanup,
    processor,
    selection: () => selection,
    select: (ids) => {
      selection = ids;
    },
    center: () => ({ x: 0, y: 0 }),
    commit: () => {},
    pick: async () => [],
  });
  const stored = async (id: string) => (await assets.get(id)) !== null;
  const processing = (n = 1) => vi.waitFor(() => expect(processor.waiting()).toBe(n));
  return { store, assets, processor, cache, cleanup, images, stored, processing };
}

const pictures = (store: DocumentStore) =>
  store.document.elements.filter((el): el is ImageElement => el.type === 'image');

const move = (store: DocumentStore, id: string, x: number) =>
  store.change(
    (d) =>
      d.updateElement(id, (el) => {
        el.x = x;
      }),
    { origin: 'user' },
  );

const remove = (store: DocumentStore, id: string) =>
  store.change((d) => void d.removeElements([id]), { origin: 'user' });

describe('a picture is in the document only once its file is stored', () => {
  test('while processing there is no block; it lands as one undo step after other changes', async () => {
    const { store, images, processor, processing, stored } = setup();
    const file = picture(400, 200);
    const importing = images.insert([file], { x: 0, y: 0 }, 'user');
    await processing();
    expect(pictures(store)).toHaveLength(0);
    store.change((d) => d.set('title', 'Renamed'), { origin: 'user' });
    processor.release();
    const { ids } = await importing;
    expect(pictures(store).map((p) => p.id)).toEqual(ids);
    expect(await stored(await assetIdOf(file))).toBe(true);
    store.undo();
    expect(pictures(store)).toHaveLength(0);
    expect(store.document.title).toBe('Renamed');
  });

  test('undo while processing undoes the step before; the import still lands, and redo works', async () => {
    const { store, images, processor, processing, stored } = setup();
    const first = picture(100, 100, 'a.png');
    const second = picture(200, 100, 'b.png');
    const a = images.insert([first], undefined, 'user');
    await processing();
    processor.release();
    await a;
    const b = images.insert([second], undefined, 'user');
    await processing();
    store.undo(); // takes picture a away; b is still processing
    expect(pictures(store)).toHaveLength(0);
    processor.release();
    await b;
    const [only] = pictures(store);
    expect(only?.assetId).toBe(await assetIdOf(second));
    store.undo();
    expect(pictures(store)).toHaveLength(0);
    store.redo();
    expect(pictures(store)[0]?.assetId).toBe(await assetIdOf(second));
    expect(await stored(only?.assetId as string)).toBe(true);
  });

  test('deleting the picture a replace is for: nothing changes, and its file is cleaned up', async () => {
    const { store, images, processor, processing, stored, cleanup } = setup();
    const a = images.insert([picture(100, 100, 'a.png')], undefined, 'user');
    await processing();
    processor.release();
    const id = (await a).ids[0] as string;
    const newer = picture(300, 300, 'new.png');
    const replacing = images.replace(id, newer);
    await processing();
    remove(store, id);
    processor.release();
    expect(await replacing).toBe(false);
    expect(pictures(store)).toHaveLength(0);
    const newId = await assetIdOf(newer);
    expect(store.document.assets[newId]).toBeUndefined();
    expect(await stored(newId)).toBe(true); // stored before the result was dropped
    await cleanup.run();
    expect(await stored(newId)).toBe(false);
    // The deleted picture's own file stays: undo brings it back.
    store.undo();
    const back = pictures(store)[0] as ImageElement;
    expect(await stored(back.assetId)).toBe(true);
  });

  test('moving the picture a replace is for: the new file lands where it was moved to', async () => {
    const { store, images, processor, processing } = setup();
    const a = images.insert([picture(100, 100, 'a.png')], undefined, 'user');
    await processing();
    processor.release();
    const id = (await a).ids[0] as string;
    const newer = picture(300, 150, 'new.png');
    const replacing = images.replace(id, newer);
    await processing();
    move(store, id, 777);
    processor.release();
    expect(await replacing).toBe(true);
    const el = pictures(store)[0] as ImageElement;
    expect([el.x, el.assetId, el.height]).toEqual([777, await assetIdOf(newer), el.width / 2]);
  });

  test('loading another document while processing: nothing lands and nothing is stored', async () => {
    const { store, images, processor, processing, stored } = setup();
    const file = picture(100, 100);
    const importing = images.insert([file], undefined, 'user');
    await processing();
    store.load(createEmptyDocument('Other'));
    processor.release();
    expect((await importing).ids).toEqual([]);
    expect(pictures(store)).toHaveLength(0);
    expect(await stored(await assetIdOf(file))).toBe(false);
  });
});

describe('cleaning up files no picture needs', () => {
  async function imported(s: ReturnType<typeof setup>, file = picture(100, 100)) {
    const importing = s.images.insert([file], undefined, 'user');
    await s.processing();
    s.processor.release();
    const id = (await importing).ids[0] as string;
    return { id, assetId: await assetIdOf(file) };
  }

  test('a file undo or redo can bring back is kept; one beyond the history is deleted', async () => {
    const s = setup(3);
    const { id, assetId } = await imported(s);
    remove(s.store, id);
    await s.cleanup.run();
    expect(await s.stored(assetId)).toBe(true); // undo brings the picture back
    s.store.undo();
    s.store.undo();
    await s.cleanup.run();
    expect(await s.stored(assetId)).toBe(true); // redo brings it back
    s.store.redo();
    s.store.redo();
    for (const title of ['a', 'b', 'c']) s.store.change((d) => d.set('title', title));
    expect(s.store.canUndo).toBe(true);
    await s.cleanup.run();
    expect(await s.stored(assetId)).toBe(false);
  });

  test('an undone import whose redo a new change dropped is deleted', async () => {
    const s = setup();
    const { assetId } = await imported(s);
    s.store.undo();
    await s.cleanup.run();
    expect(await s.stored(assetId)).toBe(true);
    s.store.change((d) => d.set('title', 'New'));
    await s.cleanup.run();
    expect(await s.stored(assetId)).toBe(false);
  });

  test('a cleanup waits for imports in progress: a file about to land is never deleted', async () => {
    const s = setup(1);
    const file = picture(100, 100);
    const { id, assetId } = await imported(s, file);
    remove(s.store, id);
    s.store.change((d) => d.set('title', 'Pushes the picture out of the history'));
    // The same file again, while a cleanup that would delete it is asked for.
    const again = s.images.insert([file], undefined, 'user');
    await vi.waitFor(() => expect(s.store.document.elements).toHaveLength(0));
    const cleaning = s.cleanup.run();
    await cleaning;
    expect(s.assets.retains).toBe(0); // held off by the import
    s.processor.release();
    await again;
    await s.cleanup.idle();
    expect(pictures(s.store)[0]?.assetId).toBe(assetId);
    expect(await s.stored(assetId)).toBe(true);
  });

  test('an import waits for a cleanup in progress, then stores its file again', async () => {
    const s = setup(1);
    const file = picture(100, 100);
    const { id, assetId } = await imported(s, file);
    remove(s.store, id);
    s.store.change((d) => d.set('title', 'Pushes the picture out of the history'));
    expect(s.cache.has(assetId)).toBe(true);
    const open = s.assets.hold();
    const cleaning = s.cleanup.run();
    // The file is still at hand here, so without waiting the import would reuse it unstored.
    const again = s.images.insert([file], undefined, 'user');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(pictures(s.store)).toHaveLength(0); // waiting for the cleanup
    open();
    await cleaning;
    expect(s.cache.has(assetId)).toBe(false);
    await s.processing();
    s.processor.release();
    await again;
    expect(pictures(s.store)[0]?.assetId).toBe(assetId);
    expect(await s.stored(assetId)).toBe(true);
  });

  test('a store without retain keeps every file', async () => {
    const store = createDocumentStore(createEmptyDocument('Pictures'));
    const { retain: _, ...plain } = memoryAssetStore();
    const cleanup = new AssetCleanup({ store, assets: plain, forget: () => {} });
    await expect(cleanup.run()).resolves.toBeUndefined();
  });
});

describe('owners in the asset store', () => {
  const meta = (hash: string, owner?: string) => ({
    hash,
    mime: 'image/webp',
    width: 1,
    height: 1,
    ...(owner ? { owner } : {}),
  });
  const file = new Blob(['x']);

  test('a file is deleted only once no document it was kept for uses it', async () => {
    const assets = memoryAssetStore();
    await assets.put(file, meta('shared', 'doc_a'));
    await assets.put(file, meta('shared', 'doc_b'));
    await assets.retain?.('doc_a', new Set());
    expect(await assets.get('shared')).not.toBeNull();
    await assets.retain?.('doc_b', new Set());
    expect(await assets.get('shared')).toBeNull();
  });

  test('a document that uses a recorded file becomes its owner too', async () => {
    const assets = memoryAssetStore();
    await assets.put(file, meta('pasted', 'doc_a'));
    await assets.retain?.('doc_b', new Set(['pasted']));
    await assets.retain?.('doc_a', new Set());
    expect(await assets.get('pasted')).not.toBeNull();
  });

  test('a file kept without an owner is never deleted', async () => {
    const assets = memoryAssetStore();
    await assets.put(file, meta('legacy'));
    await assets.put(file, meta('legacy', 'doc_a'));
    await assets.retain?.('doc_a', new Set());
    expect(await assets.get('legacy')).not.toBeNull();
  });
});

describe('in the editor', () => {
  function mount() {
    const { container } = fakeContainer();
    const assets = memoryAssetStore();
    const processor = slowProcessor();
    const editor = createEditor(container, {
      document: createEmptyDocument('Pictures'),
      toolbar: false,
      imageProcessor: processor,
      assets,
      changeDelay: 0,
    });
    return { editor, assets, processor };
  }

  test('an export waits for pictures still processing', async () => {
    const { editor, processor } = mount();
    const importing = editor.insertImages([picture(200, 100)], { at: { x: 100, y: 100 } });
    await vi.waitFor(() => expect(processor.waiting()).toBe(1));
    const exporting = editor.exportSvg({ scope: 'canvas' });
    processor.release();
    const [svg] = await exporting;
    await importing;
    expect(svg).toContain('href="data:image/webp;base64,');
  });

  test('a settled change cleans up: a picture beyond undo loses its file', async () => {
    const { editor, assets, processor } = mount();
    const file = picture(100, 100);
    const importing = editor.insertImages([file]);
    await vi.waitFor(() => expect(processor.waiting()).toBe(1));
    processor.release();
    await importing;
    const assetId = await assetIdOf(file);
    expect(await assets.get(assetId)).not.toBeNull();
    editor.undo();
    editor.setCanvas({ color: '#fdf6e3' }); // drops the redo step
    await vi.waitFor(async () => expect(await assets.get(assetId)).toBeNull());
    editor.destroy();
  });
});

describe('the store hands out what undo and redo can bring back', () => {
  test('reachable lists the document and every step on both sides', () => {
    const store = createDocumentStore(createEmptyDocument('A'));
    store.change((d) => d.set('title', 'B'));
    store.change((d) => d.set('title', 'C'));
    store.undo();
    const titles = new Set(store.reachable().map((doc) => doc.title));
    expect([...titles].sort()).toEqual(['A', 'B', 'C']);
  });
});
