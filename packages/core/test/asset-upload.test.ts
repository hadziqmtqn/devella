// Where picture files go when the host sets another store, and how many at a time (#345).

import { describe, expect, test, vi } from 'vitest';
import {
  type AssetStore,
  createEditor,
  createEmptyDocument,
  type Document,
  type EditorOptions,
  type ImageElement,
  memoryAssetStore,
  writeArchive,
} from '../src';
import { STORE_CALLS } from '../src/image/turns';
import { fakeContainer } from './fake-dom';
import { assetIdOf, fakeProcessor, picture, SVG_ICON } from './image-helpers';
import { serverAssets } from './server-assets';

/** An editor whose host may set another store. */
function mount(first: AssetStore, options: EditorOptions = {}) {
  const host = { store: first };
  const { container } = fakeContainer();
  const editor = createEditor(container, {
    ...{ document: createEmptyDocument('Mine'), toolbar: false, imageProcessor: fakeProcessor() },
    ...{ assets: () => host.store, ...options },
  });
  const pictures = () =>
    editor.getDocument().elements.filter((el): el is ImageElement => el.type === 'image');
  return { host, editor, pictures };
}

/** A `.devella` file with one picture, kept elsewhere until now. */
function archive(id: string, kind: 'raster' | 'svg', data: BlobPart): Promise<Blob> {
  const mime = kind === 'svg' ? 'image/svg+xml' : 'image/webp';
  const document: Document = {
    ...createEmptyDocument('Theirs'),
    elements: [
      {
        ...{ id: 'p', type: 'image', parentId: null, assetId: id, x: 0, y: 0 },
        ...{ rotation: 0, z: 0, locked: false, width: 40, height: 30 },
      },
    ],
    assets: {
      [id]: {
        ...{ id, kind, mime, width: 4, height: 3, bytes: 1, name: '' },
        ...{ store: 'proxy', ref: 'elsewhere' },
      },
    },
  };
  return new Response(data as BodyInit)
    .arrayBuffer()
    .then(
      (file) =>
        new Blob([writeArchive(document, new Map([[id, new Uint8Array(file)]])) as BlobPart]),
    );
}

const many = (count: number) => Array.from({ length: count }, (_, i) => picture(40 + i, 20));

describe('pictures added together', () => {
  test('go to the store a few at a time, with those of a second import', async () => {
    const server = serverAssets();
    server.slow = true;
    const { editor, pictures } = mount(server.store);
    const first = editor.insertImages(many(STORE_CALLS + 3));
    const second = editor.insertImages([picture(9, 9)]);
    await vi.waitFor(() => expect(server.waiting()).toBe(STORE_CALLS));
    expect(server.asked).toHaveLength(STORE_CALLS);
    server.answer(2);
    await vi.waitFor(() => expect(server.asked).toHaveLength(STORE_CALLS + 2));
    expect(server.waiting()).toBe(STORE_CALLS);
    server.slow = false;
    server.answer();
    expect((await first).failed).toEqual([]);
    expect((await second).failed).toEqual([]);
    expect(pictures()).toHaveLength(STORE_CALLS + 4);
  });

  test('leave no room for those of a `.devella` file, which take turns with them', async () => {
    const server = serverAssets();
    server.slow = true;
    const svgSanitizer = vi.fn(async (svg: string) => svg);
    const { editor } = mount(server.store, { svgSanitizer });
    const adding = editor.insertImages(many(STORE_CALLS));
    await vi.waitFor(() => expect(server.waiting()).toBe(STORE_CALLS));
    const opening = editor.importArchive(await archive('5'.repeat(64), 'svg', SVG_ICON));
    await vi.waitFor(() => expect(svgSanitizer).toHaveBeenCalledOnce());
    await new Promise((resolve) => setTimeout(resolve));
    expect(server.asked).toHaveLength(STORE_CALLS);
    server.slow = false;
    server.answer();
    await Promise.all([adding, opening]);
  });

  test('those still waiting do not go to the store of another note', async () => {
    const [a, b] = [serverAssets(), serverAssets()];
    a.slow = true;
    const { host, editor } = mount(a.store);
    const adding = editor.insertImages(many(STORE_CALLS + 3));
    await vi.waitFor(() => expect(a.waiting()).toBe(STORE_CALLS));
    host.store = b.store;
    editor.load(createEmptyDocument('Another'));
    a.slow = false;
    a.answer();
    await adding;
    expect(a.asked).toHaveLength(STORE_CALLS);
    expect(b.asked).toEqual([]);
  });
});

test('an SVG cleaned while the host shows another note does not go to its store', async () => {
  const [a, b] = [serverAssets(), serverAssets()];
  let cleaned = (_: string) => {};
  const svgSanitizer = vi.fn(() => new Promise<string>((resolve) => (cleaned = resolve)));
  const { host, editor } = mount(a.store, { svgSanitizer });
  const opening = editor.importArchive(await archive('5'.repeat(64), 'svg', SVG_ICON));
  await vi.waitFor(() => expect(svgSanitizer).toHaveBeenCalledOnce());
  host.store = b.store;
  editor.load(createEmptyDocument('Another'));
  cleaned(SVG_ICON);
  expect(await opening).toMatchObject({ ok: false, problem: 'changed' });
  expect([...a.asked, ...b.asked]).toEqual([]);
});

describe('adding a picture again', () => {
  test('uploads nothing when the store has it where the document says', async () => {
    const server = serverAssets();
    const { editor, pictures } = mount(server.store);
    await editor.insertImages([picture(40, 20)]);
    await editor.insertImages([picture(40, 20)]);
    expect(pictures()).toHaveLength(2);
    expect(server.asked).toHaveLength(1);
  });

  test('mends a document whose file never got there, though a copy is at hand', async () => {
    const server = serverAssets();
    const file = picture(40, 20);
    const id = await assetIdOf(file);
    const { editor } = mount(server.store);
    await editor.insertImages([file]);
    const theirs = await archive(id, 'raster', file);
    server.down = true;
    expect(await editor.importArchive(theirs)).toMatchObject({ ok: true, notStored: 1 });
    expect(editor.getDocument().assets[id]?.ref).toBe('elsewhere');
    server.down = false;
    expect((await editor.insertImages([file])).failed).toEqual([]);
    expect(editor.getDocument().assets[id]?.ref).toBe(`ws/${id}`);
  });

  test('takes it to the store the host set since, when that is of another kind', async () => {
    const { host, editor } = mount(memoryAssetStore());
    const file = picture(40, 20);
    const id = await assetIdOf(file);
    await editor.insertImages([file]);
    expect(editor.getDocument().assets[id]).toMatchObject({ store: 'local', ref: id });
    const server = serverAssets();
    host.store = server.store;
    await editor.insertImages([file]);
    expect(server.asked).toHaveLength(1);
    expect(editor.getDocument().assets[id]).toMatchObject({ store: 'proxy', ref: `ws/${id}` });
  });
});
