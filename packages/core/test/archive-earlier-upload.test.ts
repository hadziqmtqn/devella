// Opening a `.devella` file while a picture of the document it replaces is still on its way to the
// store (#345, #357): that upload is nobody's edit, and nobody waits for it.

import { describe, expect, test, vi } from 'vitest';
import { createEmptyDocument } from '../src';
import { archive, id, mount, mountOn, pointer } from './archive-store-helpers';
import { picture } from './image-helpers';
import { serverAssets } from './server-assets';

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

describe('a picture the store takes its time for', () => {
  /** An editor whose own picture the server has not answered for, whatever else it answers. */
  async function stuck() {
    const server = serverAssets();
    server.slow = true;
    const { editor, root } = mountOn(server.store, createEmptyDocument('Mine'));
    const problems = vi.fn();
    editor.on('imageproblem', problems);
    const added = editor.insertImages([picture(40, 20)]);
    await vi.waitFor(() => expect(server.waiting()).toBe(1));
    /** The server answers for it at last. */
    const land = async () => {
      server.answer(1);
      return added;
    };
    return { server, editor, root, problems, land };
  }
  const opened = { ok: true, missing: 0, notStored: 0 };
  const changed = { ok: false, problem: 'changed', missing: 0, notStored: 0 };
  const later = () => new Promise((resolve) => setTimeout(resolve, 20));

  test.each([
    ['without pictures', []],
    ['with a picture', [id(1)]],
  ])('a file %s opens meanwhile, and the older one does not end up in it', async (_, ids) => {
    const { server, editor, problems, land } = await stuck();
    server.slow = false;
    expect(await editor.importArchive(archive(ids))).toEqual(opened);
    expect(server.waiting()).toBe(1);
    expect(editor.getActivity().opening).toBeNull();
    const theirs = editor.getDocument();
    expect(theirs.title).toBe('Theirs');
    expect(await land()).toEqual({ ids: [], failed: [], skipped: 0 });
    await later();
    expect(editor.getDocument()).toBe(theirs);
    expect(theirs.elements).toHaveLength(ids.length);
    expect(Object.keys(theirs.assets)).toEqual(ids);
    expect(editor.canUndo()).toBe(false);
    expect(problems).not.toHaveBeenCalled();
  });

  test('nor in a file of the same note, saved before', async () => {
    const { editor, land } = await stuck();
    const { id: note } = editor.getDocument();
    expect(await editor.importArchive(await editor.exportArchive())).toEqual(opened);
    await land();
    await later();
    expect(editor.getDocument()).toMatchObject({ id: note, elements: [] });
    expect(editor.getDocument().assets).toEqual({});
  });

  test('the document that was opened takes pictures and exports them meanwhile', async () => {
    const { server, editor, land } = await stuck();
    server.slow = false;
    await editor.importArchive(archive([]));
    editor.addSheet();
    const { ids } = await editor.insertImages([picture(30, 30)]);
    expect(ids).toHaveLength(1);
    const pages = await editor.exportSvg({ scope: 'pages' });
    expect(pages).toHaveLength(1);
    expect(server.waiting()).toBe(1);
    const shown = editor.getDocument();
    await land();
    await later();
    expect(editor.getDocument()).toBe(shown);
  });

  test('a picture added since still counts, and is waited for', async () => {
    const { server, editor, land } = await stuck();
    const done = editor.importArchive(archive([]));
    const second = editor.insertImages([picture(30, 30)]);
    await vi.waitFor(() => expect(server.waiting()).toBe(2));
    await later();
    expect(editor.getActivity().opening).toBe('');
    expect((await land()).ids).toHaveLength(1);
    await later();
    // The first one is in the document now, which is no edit; the second one is on its way.
    expect(editor.getDocument().elements).toHaveLength(1);
    expect(editor.getActivity().opening).toBe('');
    server.answer();
    expect((await second).ids).toHaveLength(1);
    expect(await done).toEqual(changed);
    expect(editor.getDocument().title).toBe('Mine');
    expect(editor.getDocument().elements).toHaveLength(2);
  });

  test.each([
    ['a stroke drawn since still counts', 'pen', changed],
    ['a press that changes nothing is waited for, and no longer', 'select', opened],
  ] as const)('%s', async (_, tool, result) => {
    const { server, editor, root } = await stuck();
    const press = pointer(root);
    if (tool === 'pen') editor.setTool(tool);
    const done = editor.importArchive(archive([]));
    press('pointerdown', 10, 50);
    press('pointermove', 60, 50);
    await later();
    expect(editor.getActivity().opening).toBe('');
    press('pointerup', 90, 50);
    expect(await done).toEqual(result);
    expect(server.waiting()).toBe(1);
    expect(editor.getDocument().elements).toHaveLength(tool === 'pen' ? 1 : 0);
  });
});
