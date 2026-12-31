// An export waits: for pictures still being imported, for fonts, for files of a slow store, for the
// page before. The host may load another document meanwhile; the file is still of the one the export
// was started for (#356).

import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  type AssetStore,
  createDocumentStore,
  type Document,
  type Editor,
  setTextMeasurer,
} from '../src';
import { createExportCommands } from '../src/export/api';
import { removeSheet } from '../src/pages/commands';
import { estimateMeasurer } from '../src/text/measure';
import { expectTrip, mount, note, PICTURE, plain, settled, trip } from './export-helpers';
import { picture, slowProcessor } from './image-helpers';

// Pixels need a browser: what would be drawn is kept here, and `between` runs before each picture.
const raster = vi.hoisted(() => ({ drawn: [] as string[], between: () => {} }));
vi.mock('../src/export/raster', async (original) => ({
  ...(await original<typeof import('../src/export/raster')>()),
  rasterize: async (_win: Window, svg: string, options: { type: string }) => {
    raster.drawn.push(svg);
    raster.between();
    return { blob: new Blob(['pixels'], { type: options.type }), width: 8, height: 6 };
  },
}));

afterEach(() => {
  raster.drawn.length = 0;
  raster.between = () => {};
  setTextMeasurer(null);
});

describe('another document is loaded while a picture is on its way', () => {
  const cases: [
    string,
    string[],
    (editor: Editor) => Promise<File | boolean | undefined>,
    string?,
  ][] = [
    ['a PNG', ['p2'], (e) => e.export({ scope: 'page', sheet: 'p2' }), 'trip-page-p2.png'],
    ['a JPG', ['p1'], (e) => e.export({ scope: 'page', format: 'jpg' }), 'trip-page-p1.jpg'],
    [
      'a PDF',
      ['p1', 'p2'],
      (e) => e.export({ scope: 'pages', format: 'pdf' }),
      'trip-all-pages.pdf',
    ],
    ['a ZIP', ['p1', 'p2'], (e) => e.export({ scope: 'pages' }), 'trip-all-pages.zip'],
    ['a copied picture', ['p1'], (e) => e.copyImage({ scope: 'page' })],
  ];
  test.each(cases)('%s is of the first one', async (_, pages, start, name) => {
    const notes = await trip();
    const { editor, copied } = mount({ assets: notes.server.store, document: notes.trip });
    const exporting = start(editor);
    await settled();
    expect(notes.server.waiting()).toBe(1);
    editor.load(notes.budget);
    notes.server.slow = false;
    notes.server.answer();
    const made = await exporting;
    expectTrip(raster.drawn, pages);
    if (name) expect((made as File).name).toBe(name);
    else expect([made, copied.length]).toEqual([true, 1]);
  });

  test('so are SVGs', async () => {
    const notes = await trip();
    const { editor } = mount({ assets: notes.server.store, document: notes.trip });
    const exporting = editor.exportSvg({ scope: 'pages' });
    const whole = editor.exportSvg({ scope: 'canvas' });
    await settled();
    expect(notes.server.waiting()).toBe(1);
    editor.load(notes.budget);
    notes.server.slow = false;
    notes.server.answer();
    expectTrip(await exporting, ['p1', 'p2']);
    expectTrip(await whole, ['p2']);
  });
});

test('another document, with a store of its own, is loaded between two pages', async () => {
  const notes = await trip();
  notes.server.slow = false;
  const empty: AssetStore = { kind: 'proxy', put: async () => 'x', get: async () => null };
  let store = notes.server.store;
  const { editor } = mount({ assets: () => store, document: notes.trip });
  raster.between = () => {
    raster.between = () => {};
    store = empty;
    editor.load(notes.budget);
  };
  await editor.export({ scope: 'pages', format: 'pdf' });
  expectTrip(raster.drawn, ['p1', 'p2']);
  // It is asked for once, not for every page.
  expect(notes.server.asked.filter((call) => call.startsWith('get'))).toHaveLength(1);
});

describe('another document is loaded before the export has begun to draw', () => {
  test('while a picture is still being imported, and the store is replaced as well', async () => {
    const notes = await trip();
    const imageProcessor = slowProcessor();
    let store = notes.server.store;
    const options = { imageProcessor, assets: () => store, document: notes.trip };
    const { editor } = mount(options);
    void editor.insertImages([picture(30, 30, 'late.png')]);
    await vi.waitFor(() => expect(imageProcessor.waiting()).toBe(1));
    const exporting = editor.exportSvg({ scope: 'pages' });
    // The canvas has asked for the picture too, and has not got it yet.
    expect(notes.server.waiting()).toBe(1);
    store = { kind: 'proxy', put: async () => 'x', get: async () => null };
    editor.load(notes.budget);
    imageProcessor.release();
    notes.server.slow = false;
    notes.server.answer();
    expectTrip(await exporting, ['p1', 'p2']);
  });

  test('while fonts load: with what was imported and written up to then', async () => {
    const notes = await trip();
    notes.server.slow = false;
    const { editor, fonts } = mount({ assets: notes.server.store, document: notes.trip });
    const done = fonts.busy();
    const exporting = editor.exportSvg({ scope: 'canvas' });
    await editor.insertImages([picture(30, 30, 'late.png')]);
    editor.load(notes.budget);
    done();
    const [svg] = await exporting;
    expect(svg?.split(PICTURE)).toHaveLength(4);
    expect(svg).toContain('Trip p2');
    expect(svg).not.toContain('Budget');
  });

  test('while fonts load: a picture that was on the screen does not need its store any more', async () => {
    const notes = await trip();
    notes.server.slow = false;
    const { editor, fonts } = mount({ assets: notes.server.store, document: notes.trip });
    const [id = ''] = Object.keys(notes.trip.assets);
    expect(await editor.getAssetFile(id)).not.toBeNull();
    const done = fonts.busy();
    const exporting = editor.exportSvg({ scope: 'pages' });
    const preview = editor.exportSvg({ scope: 'pages', preview: true });
    editor.load(notes.budget);
    notes.server.down = true;
    notes.server.asked.length = 0;
    done();
    expectTrip(await exporting, ['p1', 'p2']);
    expectTrip(await preview, ['p1', 'p2']);
    expect(notes.server.asked).not.toContain(`get ws/${id}`);
  });

  test('while fonts load: a preview, out of date by now, asks for nothing', async () => {
    const notes = await trip();
    notes.server.slow = false;
    const { editor, fonts } = mount({ assets: notes.server.store });
    editor.load(notes.trip);
    const done = fonts.busy();
    const preview = editor.exportSvg({ scope: 'pages', preview: true });
    editor.load(notes.budget);
    await settled();
    notes.server.asked.length = 0;
    done();
    const [svg] = await preview;
    expect(svg).toContain('Trip p1');
    expect(svg).toContain('Image not available');
    expect(notes.server.asked).toEqual([]);
  });

  test('while fonts load: a preview of the same document still gets its picture', async () => {
    const notes = await trip();
    notes.server.slow = false;
    const { editor, fonts } = mount({ assets: notes.server.store });
    editor.load(notes.trip);
    const done = fonts.busy();
    const preview = editor.exportSvg({ scope: 'pages', preview: true });
    editor.load({ ...notes.trip, title: 'Trip, newer' });
    done();
    expectTrip(await preview, ['p1', 'p2']);
  });

  test('while fonts load: a picture that came in the meantime does not need its store', async () => {
    const notes = await trip();
    notes.server.slow = false;
    const { editor, fonts } = mount({ assets: notes.server.store, document: notes.trip });
    const [id = ''] = Object.keys(notes.trip.assets);
    const done = fonts.busy();
    const exporting = editor.exportSvg({ scope: 'canvas' });
    // One is imported, and the canvas gets the other from the server.
    await editor.insertImages([picture(30, 30, 'late.png')]);
    expect(await editor.getAssetFile(id)).not.toBeNull();
    editor.load(notes.budget);
    notes.server.down = true;
    done();
    const [svg] = await exporting;
    expect(svg?.split(PICTURE)).toHaveLength(4);
    expect(svg).not.toContain('Image not available');
  });

  test('while fonts load: a picture that came for a newer version of the document is used', async () => {
    const notes = await trip();
    const { editor, fonts } = mount({ assets: notes.server.store, document: notes.trip });
    await settled();
    const done = fonts.busy();
    const exporting = editor.exportSvg({ scope: 'pages' });
    editor.load({ ...notes.trip, title: 'Trip, newer' });
    notes.server.answer();
    await settled();
    notes.server.down = true;
    done();
    expectTrip(await exporting, ['p1', 'p2']);
    expect(notes.server.asked).toHaveLength(1);
  });

  test('while fonts load: a newer version with another store says nothing about the first one', async () => {
    const notes = await trip();
    let store = notes.server.store;
    const { editor, fonts } = mount({ assets: () => store, document: notes.trip });
    await settled();
    const done = fonts.busy();
    const exporting = editor.exportSvg({ scope: 'pages' });
    store = { kind: 'proxy', put: async () => 'x', get: async () => null };
    editor.load({ ...notes.trip, title: 'Trip, newer' });
    notes.server.slow = false;
    notes.server.answer();
    done();
    expectTrip(await exporting, ['p1', 'p2']);
  });

  test('while fonts load: a picture the newer version does not have keeps its type', async () => {
    const notes = await trip();
    const [[id, asset] = ['', undefined]] = Object.entries(notes.trip.assets);
    // A server that names files by their id, and does not say what they are.
    const file = new Blob(['webp'], { type: 'application/octet-stream' });
    let asked = 0;
    const store: AssetStore = {
      kind: 'proxy',
      put: async () => id,
      get: () => {
        asked += 1;
        return asked > 1 ? Promise.resolve(file) : new Promise(() => {}); // not in time for the canvas
      },
    };
    const document = { ...notes.trip, assets: { [id]: { ...asset, ref: id } } } as Document;
    const { editor, fonts } = mount({ assets: store, document });
    await settled();
    const done = fonts.busy();
    const exporting = editor.exportSvg({ scope: 'pages' });
    const elements = document.elements.filter((el) => el.type !== 'image');
    editor.load({ ...document, elements, assets: {} });
    done();
    expectTrip(await exporting, ['p1', 'p2']);
  });

  test('a picture its store does not give is missing, in the words for where it is kept', async () => {
    const notes = await trip();
    notes.server.slow = false;
    const { editor, fonts } = mount({ assets: notes.server.store, document: notes.trip });
    const done = fonts.busy();
    const exporting = editor.exportSvg({ scope: 'page' });
    const here = plain(notes.budget);
    for (const asset of Object.values(here.assets)) asset.store = 'local';
    notes.server.down = true;
    editor.load(here);
    done();
    const [svg] = await exporting;
    expect(svg).toContain('Trip p1');
    expect(svg).toContain('Image not available');
  });

  test('the blocks that were selected are exported', async () => {
    const notes = await trip();
    notes.server.slow = false;
    const { editor, fonts } = mount({ assets: notes.server.store, document: notes.trip });
    editor.setSelection(['text_p2']);
    const done = fonts.busy();
    const exporting = editor.exportSvg();
    editor.load(notes.budget);
    done();
    const [svg] = await exporting;
    expect(svg).toContain('Trip p2');
    expect(svg).not.toContain('Trip p1');
    expect(svg).not.toContain('Budget');
  });
});

test('a picture that lands meanwhile, selected, is on the exported page and not all there is', async () => {
  const notes = await trip();
  notes.server.slow = false;
  const imageProcessor = slowProcessor();
  const { editor } = mount({ imageProcessor, assets: notes.server.store, document: notes.trip });
  const importing = editor.insertImages([picture(30, 30, 'late.png')]);
  await vi.waitFor(() => expect(imageProcessor.waiting()).toBe(1));
  expect(editor.getExportScope()).toEqual({ scope: 'page', sheet: 'p1' });
  const exporting = editor.exportSvg();
  imageProcessor.release();
  const { ids } = await importing;
  expect(editor.getSelection()).toEqual(ids);
  expectTrip(await exporting, ['p1']);
});

test('text is measured again once its font is there, also when the document was replaced', async () => {
  const notes = await trip();
  notes.server.slow = false;
  const long = plain(notes.trip);
  for (const el of long.elements) if (el.type === 'text') el.text = 'one two three four five six';
  const { editor, fonts } = mount({ assets: notes.server.store, document: long });
  // The real font is so wide that each word takes a line of its own.
  setTextMeasurer({
    ...estimateMeasurer,
    width: (text) => text.length * (fonts.missing ? 1 : 100),
  });
  fonts.missing = true;
  fonts.arrives = async () => editor.load(notes.budget);
  const [svg] = await editor.exportSvg({ scope: 'page', sheet: 'p1' });
  expect(svg).toContain('>one<');
  expect(svg).not.toContain('one two');
  expect(svg).not.toContain('Budget');
});

test('an export asked for while older changes are still being told is of the latest document', async () => {
  const notes = await trip();
  notes.server.slow = false;
  const { editor } = mount({ assets: notes.server.store, document: notes.trip });
  editor.setSelection(['text_p1']);
  let exporting: Promise<string[]> | undefined;
  // It fires in the middle of the change that takes the selected block away: the listeners of the
  // document hear of these two changes only after that.
  editor.on('selectionchange', () => {
    if (exporting) return;
    editor.setTitle('Trip second');
    editor.load(notes.budget);
    exporting = editor.exportSvg({ scope: 'canvas' });
  });
  editor.deleteElements(['text_p1']);
  const [svg] = (await exporting) ?? [];
  expect(svg).toContain('Budget p1');
  expect(svg).not.toContain('Trip');
});

test('what is exported by default is still there once the export begins', async () => {
  const notes = await trip();
  notes.server.slow = false;
  const { editor } = mount({ assets: notes.server.store, document: notes.trip });
  editor.setSelection(['text_p2']);
  const exporting = editor.exportSvg();
  editor.deleteElements(['text_p2']);
  expectTrip(await exporting, ['p1']);
});

test('the page most in view is gone: the next one in view is exported, not the first', async () => {
  const store = createDocumentStore(note('Trip', ['p1', 'p2', 'p3'], {}));
  const commands = createExportCommands({
    ...{ store, t: (key) => key, fonts: [], win: null },
    ...{ selection: () => [], theme: () => 'light', commit() {}, relayout() {} },
    visible: () => ({ x: 700, y: 0, width: 800, height: 300 }), // half of p2, and p3
  });
  expect(commands.getExportScope()).toEqual({ scope: 'page', sheet: 'p3' });
  const exporting = commands.exportSvg();
  store.change((draft) => removeSheet(draft, 'p3'));
  const [svg] = await exporting;
  expect(svg).toContain('Trip p2');
});
