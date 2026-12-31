// What is left in the store of a `.devella` file that was given up, and whose the pictures of one that
// was opened are (image/adoption.ts).

import { describe, expect, test, vi } from 'vitest';
import { type AssetStore, createEmptyDocument, memoryAssetStore, standInAge } from '../src';
import { archive, id, mount } from './archive-store-helpers';
import { serverAssets } from './server-assets';

describe('a store that can hand files over, as the one in this browser', () => {
  /** An editor on a store in memory, whose answers wait while `server` is slow. */
  function handing() {
    const server = serverAssets();
    const memory = memoryAssetStore();
    const owners: (string | undefined)[] = [];
    const store: AssetStore = {
      ...memory,
      async put(file, meta) {
        owners.push(meta.owner);
        const ref = await memory.put(file, meta);
        await server.store.put(file, meta);
        return ref;
      },
    };
    const has = async (i: number) => (await memory.get(id(i))) !== null;
    const later = () => new Promise((resolve) => setTimeout(resolve, 20));
    return { server, store, memory, owners, has, later };
  }

  test('has nothing left of a file that was cancelled, but for what another note shows', async () => {
    const { server, store, memory, has, later } = handing();
    const meta = { mime: 'image/webp', width: 4, height: 3 };
    await memory.put(new Blob(['x']), { ...meta, hash: id(2), owner: 'doc_other' });
    const editor = mount(store);
    server.slow = true;
    const done = editor.importArchive(archive([id(1), id(2)]));
    await vi.waitFor(() => expect(server.waiting()).toBe(2));
    editor.cancelImport();
    expect(await done).toMatchObject({ problem: 'cancelled' });
    expect(await has(1)).toBe(true); // until its upload is over
    server.answer();
    await vi.waitFor(async () => expect(await has(1)).toBe(false));
    await later();
    expect(await has(2)).toBe(true);
  });

  test('nor of one that another note took the place of', async () => {
    const { server, store, has } = handing();
    const editor = mount(store);
    server.slow = true;
    const done = editor.importArchive(archive([id(1)]));
    await vi.waitFor(() => expect(server.waiting()).toBe(1));
    editor.load(createEmptyDocument('Another'));
    server.answer();
    expect(await done).toMatchObject({ problem: 'changed' });
    await vi.waitFor(async () => expect(await has(1)).toBe(false));
  });

  test('keeps those of a file that was opened, for that document', async () => {
    const { store, memory, owners, has, later } = handing();
    const editor = mount(store);
    expect(await editor.importArchive(archive([id(1)]))).toMatchObject({ ok: true });
    const theirs = editor.getDocument().id;
    expect(owners).not.toContain(theirs);
    editor.load(createEmptyDocument('Another'));
    await later();
    expect(await has(1)).toBe(true);
    // The document's own, and nobody else's.
    await memory.retain?.(theirs, new Set());
    expect(await has(1)).toBe(false);
  });

  test('keeps them too when handing over fails', async () => {
    const { store, has, later } = handing();
    const editor = mount({ ...store, handOver: () => Promise.reject(new Error('locked')) });
    expect(await editor.importArchive(archive([id(1)]))).toMatchObject({ ok: true });
    await later();
    expect(await has(1)).toBe(true);
  });

  test('any other store is told the document, and keeps what it got', async () => {
    const { server, store, owners, has, later } = handing();
    const { handOver: _, ...plain } = store;
    const editor = mount(plain);
    server.slow = true;
    const done = editor.importArchive(archive([id(1)]));
    await vi.waitFor(() => expect(server.waiting()).toBe(1));
    editor.cancelImport();
    server.answer();
    await done;
    await later();
    expect(await has(1)).toBe(true);
    expect(owners[0]).toMatch(/^doc_/);
  });
});

test('the name of a stand-in says how old it is; no document has such a name', async () => {
  const names: string[] = [];
  const memory = memoryAssetStore();
  const editor = mount({
    ...memory,
    put(file, meta) {
      names.push(meta.owner ?? '');
      return memory.put(file, meta);
    },
  });
  const before = Date.now();
  await editor.importArchive(archive([id(1)]));
  const age = standInAge(names[0] ?? '', before + 60_000);
  expect(age).toBeGreaterThan(50_000);
  expect(age).toBeLessThanOrEqual(60_000);
  for (const owner of [editor.getDocument().id, 'opening_1', 'devella-opening', '']) {
    expect(standInAge(owner)).toBeNull();
  }
});
