// Which copies of picture files a cleanup lets go of (image/cleanup.ts) when the host's store is
// slow, or deletes nothing (#345). What is deleted from the store is in image-queue.test.ts.

import { describe, expect, test, vi } from 'vitest';
import {
  type Asset,
  createDocumentStore,
  createEmptyDocument,
  type Document,
  memoryAssetStore,
} from '../src';
import { guardedAssets } from '../src/image/assets';
import { AssetCleanup } from '../src/image/cleanup';

/** Document `id` with asset `shown` on it, and `listed`, whose picture was deleted. */
const listing = (id: string, shown: string, listed: string): Document => {
  const asset = (id: string): Asset => ({
    ...{ id, kind: 'raster', mime: 'image/webp', width: 4, height: 3, bytes: 1, name: '' },
    ...{ store: 'proxy', ref: id },
  });
  return {
    ...createEmptyDocument('Pictures'),
    id,
    elements: [
      {
        ...{ id: 'p', type: 'image', parentId: null, assetId: shown, x: 0, y: 0 },
        ...{ rotation: 0, z: 0, locked: false, width: 40, height: 30 },
      },
    ],
    assets: { [shown]: asset(shown), [listed]: asset(listed) },
  };
};

describe('a cleanup', () => {
  test('a slow cleanup leaves the pictures of a document loaded meanwhile alone', async () => {
    const store = createDocumentStore(listing('doc_a', 'a', 'a2'));
    let release = () => {};
    const retain = () => new Promise<void>((resolve) => (release = resolve));
    const forget = vi.fn();
    const cleanup = new AssetCleanup({ store, assets: { ...memoryAssetStore(), retain }, forget });
    const running = cleanup.run();
    store.load(listing('doc_b', 'b', 'b2'));
    release();
    await running;
    expect(forget.mock.calls).toEqual([[new Set(['a', 'b'])]]);
  });

  test('a store of another kind set since is told, the same one is not told again', async () => {
    const store = createDocumentStore(listing('doc_a', 'a', 'a2'));
    const told: string[] = [];
    const storeOf = (kind: Asset['store']) => ({
      ...{ ...memoryAssetStore(), kind },
      retain: async (owner: string) => void told.push(`${kind} ${owner}`),
    });
    let kind: Asset['store'] = 'local';
    // Made anew at each call, as a host may do.
    const assets = guardedAssets(() => storeOf(kind));
    const cleanup = new AssetCleanup({ store, assets, forget: () => {} });
    await cleanup.run();
    await cleanup.run();
    kind = 'proxy';
    await cleanup.run();
    await cleanup.run();
    expect(told).toEqual(['local doc_a', 'proxy doc_a']);
  });

  test('without retain the copies of all the document lists stay, those of others go', async () => {
    const store = createDocumentStore(listing('doc_a', 'a', 'a2'));
    const { retain: _, ...plain } = memoryAssetStore();
    for (const assets of [plain, guardedAssets(() => plain)]) {
      const forget = vi.fn();
      await new AssetCleanup({ store, assets, forget }).run();
      expect(forget.mock.calls).toEqual([[new Set(['a', 'a2'])]]);
    }
  });
});
