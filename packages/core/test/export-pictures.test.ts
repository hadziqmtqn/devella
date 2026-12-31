// Which pictures an export asks for, and when it turns their files into data URLs: as text, all those
// of a long notebook at once take hundreds of megabytes (#356).

import { afterEach, expect, test, vi } from 'vitest';
import type { AssetStore, Document } from '../src';
import { expectTrip, mount, note, PICTURE, settled, trip } from './export-helpers';

/** What happened, in order: a file asked for, one made into a data URL, a page drawn. */
const log = vi.hoisted((): string[] => []);
vi.mock('../src/export/raster', async (original) => ({
  ...(await original<typeof import('../src/export/raster')>()),
  rasterize: async (_win: Window, svg: string, options: { type: string }) => {
    const [page] = /Album \w+/.exec(svg) ?? [];
    log.push(`draw ${page} with ${svg.split('href="data:image/webp;base64,').length - 1}`);
    return { blob: new Blob(['pixels'], { type: options.type }), width: 8, height: 6 };
  },
}));

afterEach(() => {
  log.length = 0;
});

/**
 * An album of two pages with a picture of its own on each, `pic_a` on `a` and `pic_b` on `b`. The
 * store gives a file once the test lets it.
 */
function album(answers: (ref: string) => Promise<void> = async () => {}) {
  const pageOf = (id: string) =>
    note('Album', [id], {
      [`pic_${id}`]: {
        ...{ id: `pic_${id}`, kind: 'raster', bytes: 4, mime: 'image/webp', name: `${id}.png` },
        ...{ width: 40, height: 20, store: 'proxy', ref: `ws/${id}` },
      },
    });
  const [first, second] = [pageOf('a'), pageOf('b')];
  const store: AssetStore = {
    kind: 'proxy',
    put: async () => 'x',
    async get(ref) {
      log.push(`get ${ref}`);
      await answers(ref);
      const file = new Blob(['webp'], { type: 'image/webp' });
      const read = file.arrayBuffer.bind(file);
      file.arrayBuffer = () => {
        log.push(`encode ${ref}`);
        return read();
      };
      return file;
    },
  };
  const document = {
    ...first,
    sheets: [...first.sheets, ...second.sheets.map((s) => ({ ...s, x: 500, order: 1 }))],
    elements: [...first.elements, ...second.elements],
    assets: { ...first.assets, ...second.assets },
  };
  return mount({ assets: store, document }).editor;
}

test.each(['pdf', 'png'] as const)(
  'all pages as %s: each page makes data URLs of its own pictures, once it is drawn',
  async (format) => {
    const editor = album();
    await editor.export({ scope: 'pages', format });
    expect(log).toEqual([
      ...['get ws/a', 'get ws/b'],
      ...['encode ws/a', 'draw Album a with 1'],
      ...['encode ws/b', 'draw Album b with 1'],
    ]);
  },
);

test('one page does not wait for the pictures of the others', async () => {
  const editor = album((ref) => (ref === 'ws/b' ? new Promise(() => {}) : Promise.resolve()));
  const exporting = editor.export({ scope: 'page', sheet: 'a' });
  await settled();
  expect(log).toContain('draw Album a with 1');
  expect((await exporting).name).toBe('album-page-a.png');
});

test('nor does a copy of all pages, which is of the first one', async () => {
  const editor = album((ref) => (ref === 'ws/b' ? new Promise(() => {}) : Promise.resolve()));
  await settled();
  log.length = 0;
  void editor.copyImage({ scope: 'pages' });
  await vi.waitFor(() => expect(log).toContain('draw Album a with 1'));
});

test('the selection and the canvas have the pictures of every page they show', async () => {
  const editor = album();
  const [selection] = await editor.exportSvg({ scope: 'selection', ids: ['pic_a', 'pic_b'] });
  expect(selection?.split(PICTURE)).toHaveLength(3);
  const [canvas] = await editor.exportSvg({ scope: 'canvas' });
  expect(canvas?.split(PICTURE)).toHaveLength(3);
});

test('a picture its server does not give is asked for once, not for every page that shows it', async () => {
  const { server, trip: document } = await trip();
  server.slow = false;
  server.down = true;
  const { editor } = mount({ assets: server.store, document });
  await settled(); // the canvas has asked for it
  server.asked.length = 0;
  await editor.export({ scope: 'pages', format: 'pdf' });
  expect(server.asked).toEqual([`get ${Object.values(document.assets)[0]?.ref}`]);
});

test('a file is not deleted while an export of a document that shows it still needs it', async () => {
  const { server, trip: document } = await trip();
  const deleted = new Set<string>();
  const { ref = '' } = Object.values(document.assets)[0] ?? {};
  const store: AssetStore = {
    ...server.store,
    get: async (asked) => (deleted.has(asked) ? null : server.store.get(asked)),
    retain: async (_owner, used) => {
      if (used.size === 0) deleted.add(ref);
    },
  };
  const { editor, fonts } = mount({ assets: store, document, changeDelay: 0 });
  await settled();
  const done = fonts.busy();
  const exporting = editor.exportSvg({ scope: 'pages' });
  // The canvas has not got the file yet, and a newer version of the document no longer shows it.
  const elements = document.elements.filter((el) => el.type !== 'image');
  editor.load({ ...document, elements, assets: {} });
  await settled();
  await settled();
  expect(deleted.size).toBe(0);
  server.slow = false;
  done();
  expectTrip(await exporting, ['p1', 'p2']);
  // The cleanup was only put off.
  await vi.waitFor(() => expect([...deleted]).toEqual([ref]));
});

test('an export that never gets its pictures does not put cleanups off for good', async () => {
  const { server, trip: document } = await trip(); // `slow`, and never answers
  const retain = vi.fn(async () => {});
  const { editor } = mount({ assets: { ...server.store, retain }, document, changeDelay: 0 });
  await settled();
  retain.mockClear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    void editor.exportSvg({ scope: 'pages' });
    editor.load({ ...document, elements: [], assets: {} });
    await vi.advanceTimersByTimeAsync(59_000);
    expect(retain).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(retain).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

test('that minute is one without any file, and does not start before the files are asked for', async () => {
  const { server, trip: document } = await trip();
  const [first = ''] = Object.keys(document.assets);
  const second = { ...document.assets[first], id: 'second', ref: 'ws/second' };
  const elements = document.elements.map((el) =>
    el.id === 'pic_p2' ? { ...el, assetId: 'second' } : el,
  );
  const answers: (() => void)[] = [];
  const store: AssetStore = {
    ...server.store,
    get: () =>
      new Promise((resolve) => {
        answers.push(() => resolve(new Blob(['webp'], { type: 'image/webp' })));
      }),
    retain: vi.fn(async () => {}),
  };
  const { editor, fonts } = mount({
    assets: store,
    document: { ...document, elements, assets: { ...document.assets, second } } as Document,
    changeDelay: 0,
  });
  await settled();
  vi.mocked(store.retain as NonNullable<AssetStore['retain']>).mockClear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const done = fonts.busy();
    const exporting = editor.exportSvg({ scope: 'pages' });
    editor.load({ ...document, elements: [], assets: {} });
    await vi.advanceTimersByTimeAsync(90_000);
    answers.length = 0; // those of the canvas
    done();
    await vi.advanceTimersByTimeAsync(40_000);
    answers[0]?.();
    await vi.advanceTimersByTimeAsync(40_000);
    expect(store.retain).not.toHaveBeenCalled();
    answers[1]?.();
    expectTrip(await exporting, ['p1', 'p2']);
    await vi.advanceTimersByTimeAsync(0);
    expect(store.retain).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

test('an export stores nothing: a cleanup after it that has nothing new to do is still skipped', async () => {
  const { server, trip: document } = await trip();
  server.slow = false;
  const retain = vi.fn(async () => {});
  const { editor } = mount({ assets: { ...server.store, retain }, document, changeDelay: 0 });
  await settled();
  expect(retain).toHaveBeenCalledOnce();
  await editor.exportSvg({ scope: 'pages' });
  editor.setViewport({ x: 5, y: 5, zoom: 1 });
  await settled();
  await settled();
  expect(retain).toHaveBeenCalledOnce();
});

test('a preview does not put a cleanup off', async () => {
  const { server, trip: document } = await trip();
  const retain = vi.fn(async () => {});
  const store = { ...server.store, retain };
  const { editor, fonts } = mount({ assets: store, document, changeDelay: 0 });
  await settled();
  retain.mockClear();
  fonts.busy();
  void editor.exportSvg({ scope: 'pages', preview: true });
  editor.load({ ...document, elements: [], assets: {} });
  await vi.waitFor(() => expect(retain).toHaveBeenCalledOnce());
});

test('a cleanup that waits for an export does not run once the editor is gone', async () => {
  const { server, trip: document } = await trip();
  server.slow = false;
  const retain = vi.fn(async () => {});
  const { editor, fonts } = mount({ assets: { ...server.store, retain }, document });
  await settled();
  const done = fonts.busy();
  const exporting = editor.exportSvg({ scope: 'pages' });
  editor.deleteElements(['pic_p1']);
  retain.mockClear();
  // Another editor may have opened the document by the time the export has its files: this one no
  // longer knows which are used.
  editor.destroy();
  done();
  expect((await exporting)[1]).toContain(PICTURE);
  await settled();
  expect(retain).not.toHaveBeenCalled();
});
