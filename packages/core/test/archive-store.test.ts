// Opening a `.devella` file into a store that is slow or fails (#345): the user, or the host, goes
// on meanwhile, and nothing they do may be lost to the file when it is ready.

import { describe, expect, test, vi } from 'vitest';
import {
  type AssetStore,
  createEmptyDocument,
  type Document,
  type Editor,
  memoryAssetStore,
  readArchive,
} from '../src';
import { STORE_CALLS } from '../src/image/turns';
import { archive, id, mount, mountOn } from './archive-store-helpers';
import { composeRich, type FakeElement, richSurface } from './fake-dom';
import { rect } from './fixtures';
import { picture } from './image-helpers';
import { serverAssets } from './server-assets';
import { hello } from './text-helpers';

/** The mouse or pen on the canvas, which starts at the page's top-left corner. */
function pointer(root: FakeElement) {
  const svg = root.children[0] as FakeElement;
  Object.assign(svg, { getBoundingClientRect: () => ({ left: 0, top: 0 }) });
  return (type: string, clientX: number, clientY: number) =>
    svg.dispatch({ type, clientX, clientY, pointerId: 1, button: 0, preventDefault() {} });
}

/** Leaves the text box `hello` in the middle of a word. */
function composeHello(root: FakeElement): void {
  const mouse = pointer(root);
  for (const type of ['pointerdown', 'pointerup', 'pointerdown', 'pointerup', 'dblclick']) {
    mouse(type, 310, 305);
  }
  composeRich(richSurface(root) as FakeElement, 'Hello wor');
}

describe('while the pictures are being stored', () => {
  /** An editor in the middle of opening a file with more pictures than are sent at once. */
  async function opening() {
    const server = serverAssets();
    server.slow = true;
    const { editor, root } = mountOn(server.store, {
      ...createEmptyDocument('Mine'),
      elements: [rect('r', 0, 0), hello()],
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
    return { server, editor, root, finish };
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

  test('an edit undone after pictures were left out does not open the file without them', async () => {
    const { server, editor, finish } = await opening();
    editor.setCanvas({ color: '#fdf6e3' });
    // One upload ends: the pictures that waited for its turn are left out.
    server.answer(1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    editor.undo();
    expect(await finish()).toEqual(changed);
    expect(server.asked).toHaveLength(STORE_CALLS);
    expect(editor.getDocument().title).toBe('Mine');
  });

  test.each([
    ['that has begun', [60]],
    ['whose pen has not moved yet', []],
  ])('a stroke %s when the last picture is stored stays', async (_, moves) => {
    const { server, editor, root, finish } = await opening();
    const pen = pointer(root);
    editor.setTool('pen');
    pen('pointerdown', 10, 50);
    for (const x of moves) pen('pointermove', x, 50);
    const done = finish();
    await vi.waitFor(() => expect(server.asked).toHaveLength(STORE_CALLS + 4));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(editor.getDocument().title).toBe('Mine');
    pen('pointermove', 90, 50);
    // A listener of the host's that throws does not leave the import waiting.
    editor.on('activity', ({ opening }) => {
      if (opening !== null) throw new Error('host');
    });
    expect(() => pen('pointerup', 90, 50)).toThrow('host');
    expect(await done).toEqual(changed);
    expect(editor.getDocument().title).toBe('Mine');
    expect(editor.getDocument().elements.map((el) => el.type)).toEqual(['shape', 'text', 'stroke']);
  });

  test('a word being composed when the last picture is stored stays', async () => {
    const { editor, root, finish } = await opening();
    composeHello(root);
    expect(await finish()).toEqual(changed);
    expect(editor.getDocument().elements[1]).toMatchObject({ text: 'Hello wor' });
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
    expect(editor.getDocument().elements.map((el) => el.type)).toEqual(['shape', 'text', 'image']);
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

  test('cancelling answers at once, and nothing more is sent', async () => {
    const { server, editor, finish } = await opening();
    expect(editor.getActivity().opening).toBe('');
    expect(editor.cancelImport()).toBe(true);
    // The server has not answered yet.
    await vi.waitFor(() => expect(editor.getActivity().opening).toBeNull());
    expect(editor.cancelImport()).toBe(false);
    const before = editor.getDocument();
    expect(await finish()).toEqual({ ...changed, problem: 'cancelled' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(server.asked).toHaveLength(STORE_CALLS);
    expect(editor.getDocument()).toBe(before);
  });

  test('there is nothing to cancel once the document is being replaced', async () => {
    const { editor, finish } = await opening();
    editor.setSelection(['r']);
    const answers: boolean[] = [];
    editor.on('selectionchange', () => answers.push(editor.cancelImport()));
    expect(await finish()).toMatchObject({ ok: true });
    expect(answers).toEqual([false]);
    expect(editor.getDocument().title).toBe('Theirs');
  });

  test('of two files the one chosen last opens, whichever is ready first', async () => {
    const { server, editor, finish } = await opening();
    const last = editor.importArchive(new File([archive([id(90)])], 'last.devella'));
    expect(editor.getActivity().opening).toBe('last.devella');
    // The first one's calls are over, the rest of its pictures is not sent, and the last one's is.
    server.answer();
    await vi.waitFor(() => expect(server.waiting()).toBe(1));
    expect(server.asked).toHaveLength(STORE_CALLS + 1);
    expect(editor.getDocument().title).toBe('Mine');
    expect(editor.getActivity().opening).toBe('last.devella');
    expect(await finish()).toEqual({ ...changed, problem: 'cancelled' });
    expect(await last).toEqual({ ok: true, missing: 0, notStored: 0 });
    expect(Object.keys(editor.getDocument().assets)).toEqual([id(90)]);
    expect(editor.getActivity().opening).toBeNull();
  });

  test('an editor that goes meanwhile leaves no error', async () => {
    const { server, editor, finish } = await opening();
    editor.destroy();
    expect(await finish()).toEqual(changed);
    expect(server.asked).toHaveLength(STORE_CALLS);
  });
});

describe('a picture still on its way when a file is opened', () => {
  /** An editor whose own picture is being stored, then a file it opens. */
  async function adding() {
    const server = serverAssets();
    server.slow = true;
    const editor = mount(server.store);
    const added = editor.insertImages([picture(40, 20)]);
    await vi.waitFor(() => expect(server.waiting()).toBe(1));
    const done = editor.importArchive(archive([id(1)]));
    await vi.waitFor(() => expect(server.waiting()).toBe(2));
    const finish = async () => {
      server.slow = false;
      server.answer();
      await added;
      return done;
    };
    return { editor, finish };
  }

  test('belongs to the document that is replaced: the file opens', async () => {
    const { editor, finish } = await adding();
    expect(await finish()).toEqual({ ok: true, missing: 0, notStored: 0 });
    expect(editor.getDocument().title).toBe('Theirs');
  });

  test('does not hide an edit made since', async () => {
    const { editor, finish } = await adding();
    editor.setCanvas({ color: '#fdf6e3' });
    expect(await finish()).toMatchObject({ ok: false, problem: 'changed' });
    expect(editor.getDocument()).toMatchObject({ title: 'Mine', canvas: { color: '#fdf6e3' } });
    expect(editor.getDocument().elements).toHaveLength(1);
  });

  test('one added since counts, though the first one is still on its way', async () => {
    const { editor, finish } = await adding();
    const second = editor.insertImages([picture(30, 30)]);
    expect(await finish()).toMatchObject({ ok: false, problem: 'changed' });
    await second;
    expect(editor.getDocument().elements).toHaveLength(2);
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

describe('a file made to show a false picture', () => {
  test('shows what the store has under that id, here and in the next document', async () => {
    const store = memoryAssetStore();
    const meta = { hash: id(1), mime: 'image/webp', width: 4, height: 3 };
    await store.put(new Blob(['the real one'], { type: 'image/webp' }), meta);
    const editor = mount(store);
    const text = async () => (await editor.getAssetFile(id(1)))?.text();
    expect(await editor.importArchive(archive([id(1)]))).toMatchObject({ ok: true, missing: 0 });
    expect(await text()).toBe('the real one');
    editor.load({ ...editor.getDocument(), id: 'doc_victim' } as Document);
    expect(await text()).toBe('the real one');
  });
});

describe('a store set again while a file is on its way', () => {
  // What `<devella-canvas>` does when its `assets` is set.
  function swapping() {
    const server = serverAssets();
    server.slow = true;
    let current: AssetStore = server.store;
    const assets = () => current;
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
      const { editor } = mountOn(assets, createEmptyDocument('Mine'));
      const adding = add(editor);
      await vi.waitFor(() => expect(server.waiting()).toBe(1));
      swap();
      await adding;
      const [asset] = Object.values(editor.getDocument().assets);
      expect(asset).toMatchObject({ store: 'proxy', ref: `ws/${asset?.id}` });
    }
  });

  test('a note being saved gets all its pictures, also after the host shows another one', async () => {
    const ids = Array.from({ length: STORE_CALLS + 4 }, (_, i) => id(i));
    const first = serverAssets();
    const second = serverAssets();
    let current = first.store;
    const { editor } = mountOn(() => current, createEmptyDocument('Mine'));
    await editor.importArchive(archive(ids));
    const document = JSON.parse(JSON.stringify(editor.getDocument()));
    // The same note opened anew: none of its files is here yet.
    first.slow = true;
    const { editor: reader } = mountOn(() => current, document);
    const saving = reader.exportArchive();
    await vi.waitFor(() => expect(first.waiting()).toBe(STORE_CALLS));
    current = second.store;
    reader.load(createEmptyDocument('Another'));
    first.slow = false;
    first.answer();
    const saved = await readArchive(new Uint8Array(await (await saving).arrayBuffer()));
    expect(saved.files.size).toBe(ids.length);
    expect(second.asked).toEqual([]);
  });
});
