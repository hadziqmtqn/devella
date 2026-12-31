// The files the canvas draws (image/cache.ts) from a store that is slow, fails, or keeps the same
// picture in another place for each document (#345).

import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  type Asset,
  type AssetStore,
  createEmptyDocument,
  type Document,
  type ImageElement,
  loadDocument,
} from '../src';
import { guardedAssets } from '../src/image/assets';
import { AssetCache, PREVIEW_RETRY_MS } from '../src/image/cache';
import { STORE_CALLS } from '../src/image/turns';
import { serverAssets } from './server-assets';

afterEach(() => {
  vi.useRealTimers();
});

const HASH = 'ab12'.repeat(16);

/** A document that shows pictures: asset id → the ref its file is kept under. */
function showing(refs: Record<string, string>): Document {
  const asset = (id: string, ref: string): Asset => ({
    ...{ id, kind: 'raster', mime: 'image/webp', width: 4, height: 3, bytes: 1, name: '' },
    ...{ store: 'proxy', ref },
  });
  const element = (assetId: string): ImageElement => ({
    ...{ id: `el_${assetId}`, type: 'image', parentId: null, assetId },
    ...{ x: 0, y: 0, rotation: 0, z: 0, locked: false, width: 40, height: 30 },
  });
  return loadDocument({
    ...createEmptyDocument('Pictures'),
    elements: Object.keys(refs).map(element),
    assets: Object.fromEntries(Object.entries(refs).map(([id, ref]) => [id, asset(id, ref)])),
  });
}

function setup(store: AssetStore | (() => AssetStore), document: Document) {
  const shown = { document, changed: 0 };
  let urls = 0;
  const cache = new AssetCache({
    store: guardedAssets(store),
    document: () => shown.document,
    urls: { createObjectURL: () => `blob:${++urls}`, revokeObjectURL: () => {} },
    changed: () => shown.changed++,
  });
  return { cache, shown };
}

const meta = { hash: HASH, mime: 'image/webp', width: 1, height: 1 };
const file = () => new Blob(['x'], { type: 'image/webp' });

describe('a few files at a time', () => {
  test('the rest is asked for as answers come, in the order it is drawn', async () => {
    const server = serverAssets();
    server.slow = true;
    const ids = Array.from({ length: STORE_CALLS + 3 }, (_, i) => `p${i}`);
    const { cache } = setup(server.store, showing(Object.fromEntries(ids.map((id) => [id, id]))));
    for (const id of ids) expect(cache.href(id)).toBeUndefined();
    expect(server.asked).toEqual(ids.slice(0, STORE_CALLS).map((id) => `get ${id}`));
    server.answer();
    await vi.waitFor(() => expect(server.asked).toHaveLength(ids.length));
    expect(server.waiting()).toBe(3);
    server.answer();
    await vi.waitFor(() => expect(cache.href('p8')).toBeNull());
  });
});

describe('files still waiting for their turn', () => {
  /** A canvas that shows more pictures than are asked for at once, none of them here yet. */
  function waiting() {
    const server = serverAssets();
    server.slow = true;
    const ids = Array.from({ length: STORE_CALLS + 3 }, (_, i) => `p${i}`);
    const refs = Object.fromEntries(ids.map((id) => [id, id]));
    const parts = setup(server.store, showing(refs));
    for (const id of ids) parts.cache.href(id);
    expect(server.asked).toHaveLength(STORE_CALLS);
    return { ...parts, server, refs };
  }

  test('are not asked for once another document is shown, whose pictures are next', async () => {
    const { server, cache, shown, refs } = waiting();
    // It has one of the pictures too.
    shown.document = showing({ next: 'next', p7: 'p7' });
    expect(cache.href('next')).toBeUndefined();
    expect(cache.href('p7')).toBeUndefined();
    server.asked.length = 0;
    server.answer();
    await vi.waitFor(() => expect(server.waiting()).toBe(2));
    expect(server.asked).toEqual(['get next', 'get p7']);

    // Back at the first document, they are looked for, not taken for missing.
    shown.document = showing(refs);
    server.asked.length = 0;
    expect(cache.href('p8')).toBeUndefined();
    expect(server.asked).toEqual(['get p8']);
  });

  test('are not asked for once the canvas is gone', async () => {
    const { server, cache } = waiting();
    const preview = cache.preview('p8');
    cache.destroy();
    server.answer();
    expect(await preview).toBeNull();
    expect(server.asked).toHaveLength(STORE_CALLS);
  });

  test('are asked for all the same when an export needs them', async () => {
    const { server, cache, shown } = waiting();
    const needed = cache.file('p8');
    shown.document = showing({});
    server.slow = false;
    server.answer();
    await needed;
    expect(server.asked.slice(STORE_CALLS)).toEqual(['get p8']);
  });
});

describe('a canvas that shows one document after another', () => {
  /** Two servers with a file of their own under the same id and ref; the first one's is shown. */
  async function between() {
    const [a, b] = [serverAssets(), serverAssets()];
    await a.store.put(new Blob(['false'], { type: 'image/webp' }), meta);
    await b.store.put(new Blob(['real'], { type: 'image/webp' }), meta);
    const host = { store: a.store };
    const first = showing({ [HASH]: `ws/${HASH}` });
    const parts = setup(() => host.store, first);
    const load = (document: Document, store = host.store) => {
      host.store = store;
      parts.cache.loading(document);
      parts.shown.document = document;
    };
    const text = async () => (await parts.cache.file(HASH))?.text();
    return { ...parts, a, b, first, load, text };
  }

  test("the picture of one never passes for the other's", async () => {
    const { cache, b, first, load, text } = await between();
    expect(await text()).toBe('false');
    expect(cache.href(HASH)).toBe('blob:1');
    load(showing({ [HASH]: `ws/${HASH}` }), b.store);
    expect(cache.href(HASH)).toBeUndefined();
    expect(await text()).toBe('real');
    // Nor when it is a copy with the same document id.
    load(first);
    expect(await text()).toBe('real');
  });

  test('a copy of a document in another store does not get its pictures', async () => {
    const { b, first, load, text } = await between();
    expect(await text()).toBe('false');
    load({ ...first }, b.store);
    expect(await text()).toBe('real');
  });

  test('an answer that comes after the other one is shown does not get there', async () => {
    const { cache, a, b, first, load, text } = await between();
    a.slow = true;
    const asked = text();
    await vi.waitFor(() => expect(a.waiting()).toBe(1));
    load({ ...first }, b.store);
    a.answer();
    expect(await asked).toBe('false'); // for whoever asked, such as an export
    expect(cache.has(HASH)).toBe(false);
    expect(await text()).toBe('real');
  });

  test('the same document loaded anew keeps what is here', async () => {
    const { cache, a, first, load, text } = await between();
    await text();
    a.asked.length = 0;
    load({ ...first });
    expect(cache.href(HASH)).toBe('blob:1');
    expect(a.asked).toEqual([]);
  });

  test('loaded anew, it asks again for what the store failed to give, not for what it lacks', async () => {
    const { cache, a, first, load } = await between();
    const lacking = showing({ [HASH]: `ws/${HASH}`, ['cd34'.repeat(16)]: 'ws/none' });
    load({ ...lacking, id: first.id });
    const drawn = () => [cache.href(HASH), cache.href('cd34'.repeat(16))];
    drawn();
    await vi.waitFor(() => expect(cache.href('cd34'.repeat(16))).toBeNull());
    load({ ...first, id: 'doc_between' });
    a.down = true;
    load({ ...lacking, id: first.id });
    drawn();
    await vi.waitFor(() => expect(drawn()).toEqual([null, null]));
    a.down = false;
    // Drawing it again does not ask, or each redraw would.
    a.asked.length = 0;
    drawn();
    expect(a.asked).toEqual([]);
    load({ ...lacking, id: first.id });
    drawn();
    await vi.waitFor(() => expect(drawn()).toEqual(['blob:2', null]));
    a.asked.length = 0;
    load({ ...lacking, id: first.id });
    expect(drawn()).toEqual(['blob:2', null]);
    expect(a.asked).toEqual([]);
  });

  test('a picture kept for a document that is gone is not shown', async () => {
    const { cache, first, load } = await between();
    load(showing({ [HASH]: `ws/${HASH}` }));
    cache.keep(HASH, file(), { ref: `ws/${HASH}`, doc: first.id });
    expect(cache.has(HASH)).toBe(false);
  });
});

describe('two documents with the same picture, each in a store of its own', () => {
  test('the second asks its own store, whatever the first one answers', async () => {
    const [first, second] = [serverAssets(), serverAssets()];
    await second.store.put(file(), meta);
    first.slow = true;
    let current = first.store;
    const { cache, shown } = setup(() => current, showing({ [HASH]: `ws/${HASH}` }));
    expect(cache.href(HASH)).toBeUndefined();
    current = second.store;
    shown.document = showing({ [HASH]: `ws/${HASH}` });
    expect(cache.href(HASH)).toBeUndefined();
    expect(second.asked).toContain(`get ws/${HASH}`);
    first.answer(); // it has no such file
    await vi.waitFor(() => expect(cache.href(HASH)).toBe('blob:1'));
  });

  test('what one store does not have is looked for again in the other', async () => {
    const [first, second] = [serverAssets(), serverAssets()];
    await second.store.put(file(), meta);
    let current = first.store;
    const { cache, shown } = setup(() => current, showing({ [HASH]: `ws/${HASH}` }));
    cache.href(HASH);
    await vi.waitFor(() => expect(cache.href(HASH)).toBeNull());
    current = second.store;
    shown.document = showing({ [HASH]: `ws/${HASH}` });
    expect(cache.href(HASH)).toBeUndefined();
    await vi.waitFor(() => expect(cache.href(HASH)).toBe('blob:1'));
  });
});

describe('a file stored after it was not to be had', () => {
  test('is asked for anew, whether the answer was there or still on its way', async () => {
    const server = serverAssets();
    const { cache, shown } = setup(server.store, showing({ [HASH]: `ws/${HASH}` }));
    expect(await cache.file(HASH)).toBeNull();
    expect(cache.href(HASH)).toBeNull();
    await server.store.put(file(), meta);
    const { changed } = shown;
    cache.stored(HASH);
    expect(shown.changed).toBe(changed + 1);
    expect(await cache.file(HASH)).not.toBeNull();

    const late = serverAssets();
    late.slow = true;
    const other = setup(late.store, showing({ [HASH]: `ws/${HASH}` }));
    expect(other.cache.href(HASH)).toBeUndefined();
    late.down = true;
    other.cache.stored(HASH);
    late.answer();
    await new Promise((resolve) => setTimeout(resolve, 5));
    late.down = false;
    late.slow = false;
    await late.store.put(file(), meta);
    // The old answer does not count as missing.
    expect(other.cache.href(HASH)).toBeUndefined();
    expect(await other.cache.file(HASH)).not.toBeNull();
  });
});

describe('the same picture kept in another place', () => {
  test('one place not having it says nothing about the next', async () => {
    const server = serverAssets();
    const ref = await server.store.put(file(), meta);
    const { cache, shown } = setup(server.store, showing({ [HASH]: `gone/${HASH}` }));
    expect(await cache.file(HASH)).toBeNull();
    expect(cache.href(HASH)).toBeNull();

    shown.document = showing({ [HASH]: ref });
    expect(cache.href(HASH)).toBeUndefined();
    expect(await cache.file(HASH)).not.toBeNull();
    expect(cache.href(HASH)).toBe('blob:1');
  });

  test('an answer that is still to come from the first place does not count for the next', async () => {
    const server = serverAssets();
    const ref = await server.store.put(file(), meta);
    server.asked.length = 0;
    server.slow = true;
    const { cache, shown } = setup(server.store, showing({ [HASH]: `gone/${HASH}` }));
    expect(cache.href(HASH)).toBeUndefined();
    shown.document = showing({ [HASH]: ref });
    expect(cache.href(HASH)).toBeUndefined();
    expect(server.asked).toEqual([`get gone/${HASH}`, `get ${ref}`]);
    // Drawn again meanwhile: nothing is asked for twice.
    expect(cache.href(HASH)).toBeUndefined();
    expect(server.asked).toHaveLength(2);
    server.answer();
    await vi.waitFor(() => expect(cache.href(HASH)).toBe('blob:1'));
  });

  test('nor when the picture was added again meanwhile, at a new place', async () => {
    const server = serverAssets();
    await server.store.put(file(), meta);
    const { cache, shown } = setup(() => server.store, showing({ [HASH]: `ws/${HASH}` }));
    server.slow = true;
    const asked = cache.file(HASH);
    await vi.waitFor(() => expect(server.waiting()).toBe(1));
    cache.keep(HASH, file(), { ref: 'new', doc: shown.document.id });
    shown.document = { ...showing({ [HASH]: 'new' }), id: shown.document.id };
    expect(cache.stands(HASH)).toBe(true);
    server.answer();
    expect(await asked).not.toBeNull(); // for whoever asked
    expect(cache.stands(HASH)).toBe(true);
  });

  test('a file at hand is shown whatever the place: the same id is the same picture', async () => {
    const server = serverAssets();
    const ref = await server.store.put(file(), meta);
    const { cache, shown } = setup(server.store, showing({ [HASH]: ref }));
    await cache.file(HASH);
    shown.document = showing({ [HASH]: `gone/${HASH}` });
    expect(cache.href(HASH)).toBe('blob:1');
  });
});

describe('a store that fails', () => {
  test('previews leave it alone for a while; an export asks again at once', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const server = serverAssets();
    const ref = await server.store.put(file(), meta);
    server.asked.length = 0;
    server.down = true;
    const { cache } = setup(server.store, showing({ [HASH]: ref }));
    for (let i = 0; i < 5; i += 1) expect(await cache.preview(HASH)).toBeNull();
    expect(server.asked).toHaveLength(1);
    expect(await cache.file(HASH)).toBeNull();
    expect(server.asked).toHaveLength(2);

    server.down = false;
    vi.setSystemTime(Date.now() + PREVIEW_RETRY_MS - 1);
    expect(await cache.preview(HASH)).toBeNull();
    vi.setSystemTime(Date.now() + 1);
    expect(await cache.preview(HASH)).not.toBeNull();
    expect(cache.href(HASH)).toBe('blob:1');
    expect(server.asked).toHaveLength(3);
  });

  test('a `get` that gives no file is one that failed, not one that never ends', async () => {
    const answers: unknown[] = [new ArrayBuffer(4), 'https://example.com/a.webp', file()];
    const get = (async () => answers.shift()) as unknown as AssetStore['get'];
    const { cache, shown } = setup({ ...serverAssets().store, get }, showing({ [HASH]: HASH }));
    expect(cache.href(HASH)).toBeUndefined();
    await vi.waitFor(() => expect(cache.href(HASH)).toBeNull());
    expect(shown.changed).toBe(1);
    expect(await cache.file(HASH)).toBeNull();
    expect(await cache.file(HASH)).not.toBeNull();
    expect(cache.href(HASH)).toBe('blob:1');
    expect(shown.changed).toBe(2);
  });
});

describe('guardedAssets', () => {
  test('a `get` rejects for what is no file, and takes one from another window', async () => {
    const answers: unknown[] = [];
    const get = (async () => answers.shift()) as unknown as AssetStore['get'];
    const store = guardedAssets({ ...serverAssets().store, get });
    for (const wrong of [new ArrayBuffer(4), 'text', new Response('x'), { type: 'image/webp' }]) {
      answers.push(wrong);
      await expect(store.get(HASH)).rejects.toThrow(TypeError);
    }
    // Not an instance of this window's Blob.
    const foreign = { type: 'image/webp', size: 1, slice: () => file() };
    answers.push(foreign, undefined);
    expect(await store.get(HASH)).toBe(foreign);
    expect(await store.get(HASH)).toBeNull();
  });

  test('each call goes to the store the host gives by then, with or without `retain`', async () => {
    const calls: string[] = [];
    const store = (name: string, kind: AssetStore['kind']): AssetStore => ({
      kind,
      put: async () => `${name}-ref`,
      get: async () => new Blob([name]),
    });
    const first = store('first', 'proxy');
    const second: AssetStore = {
      ...store('second', 'local'),
      retain: async (owner, used) => void calls.push(`${owner} ${[...used]}`),
    };
    let current: AssetStore = first;
    const latest = guardedAssets(() => current);
    const meta = { hash: 'a', mime: 'image/webp', width: 1, height: 1 };
    expect(latest.kind).toBe('proxy');
    expect(await latest.put(new Blob(), meta)).toBe('first-ref');
    await latest.retain?.('doc', new Set(['a']));
    expect(calls).toEqual([]);
    const before = latest.now();
    current = second;
    expect(latest.kind).toBe('local');
    expect(await latest.put(new Blob(), meta)).toBe('second-ref');
    expect(await (await latest.get('x'))?.text()).toBe('second');
    await latest.retain?.('doc', new Set(['a']));
    expect(calls).toEqual(['doc a']);
    expect(await (await before.get('x'))?.text()).toBe('first');
    current = {} as AssetStore;
    await expect(latest.get('x')).rejects.toThrow(TypeError);
  });
});

describe('what the placeholder says', () => {
  test('goes by where the document says the file is', () => {
    const document = showing({ a: 'a', b: 'b' });
    (document.assets.b as Asset).store = 'local';
    const { cache } = setup(serverAssets().store, document);
    expect(cache.elsewhere('a')).toBe(true);
    expect(cache.elsewhere('b')).toBe(false);
    expect(cache.elsewhere('none')).toBe(false);
  });
});
