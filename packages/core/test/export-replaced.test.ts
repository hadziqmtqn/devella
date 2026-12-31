// An export waits: for pictures still being imported, for fonts, for files of a slow store, for the
// page before. The host may load another document meanwhile; the file is still of the one the export
// was started for (#356).

import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  type AssetStore,
  createEditor,
  createEmptyDocument,
  type Document,
  type Editor,
  type EditorOptions,
  type Sheet,
  setTextMeasurer,
} from '../src';
import { estimateMeasurer } from '../src/text/measure';
import { FakeEventTarget, fakeContainer } from './fake-dom';
import { textBox } from './fixtures';
import { fakeProcessor, picture, slowProcessor } from './image-helpers';
import { serverAssets } from './server-assets';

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

/** The page's fonts: `missing` is one that nothing on screen has asked for yet. */
function pageFonts() {
  let ready: Promise<unknown> = Promise.resolve();
  const fonts = Object.assign(new FakeEventTarget(), {
    missing: false,
    status: 'loaded',
    add() {},
    check: () => !fonts.missing,
    load: async () => {
      await fonts.arrives();
      fonts.missing = false;
      return [];
    },
    arrives: async () => {},
    /** Fonts load from now on, until what it returns is called. */
    busy() {
      let done = () => {};
      ready = new Promise<void>((resolve) => {
        done = resolve;
      });
      return done;
    },
  });
  Object.defineProperty(fonts, 'ready', { get: () => ready });
  return fonts;
}

function mount(options: EditorOptions) {
  const { container, root } = fakeContainer();
  const fonts = pageFonts();
  const page = root.ownerDocument;
  page.defaultView = Object.assign(new FakeEventTarget(), {
    document: { fonts },
    getComputedStyle: () => ({
      position: 'relative',
      backgroundColor: '#ffffff',
      getPropertyValue: () => '',
    }),
    URL: { createObjectURL: () => 'blob:1', revokeObjectURL: () => {} },
  });
  const copied: Blob[] = [];
  const editor = createEditor(container, {
    toolbar: false,
    imageProcessor: fakeProcessor(),
    clipboard: {
      write: async () => {},
      read: async () => null,
      writeImage: async (png) => void copied.push(await png),
    } as EditorOptions['clipboard'],
    ...options,
  });
  return { editor, fonts, copied };
}

const plain = (doc: unknown): Document => JSON.parse(JSON.stringify(doc));

const sheet = (id: string, order: number): Sheet => ({
  ...{ id, name: `Page ${id}`, x: order * 500, y: 0, width: 400, height: 300, order },
  paper: { color: '#fffdf9', template: 'blank', spacing: 32, lineColor: '#d8d4e8' },
});

/** A note with the pages `ids`, each with its own words and picture `assetId` on it. */
function note(title: string, ids: string[], assets: Document['assets']): Document {
  const [assetId = ''] = Object.keys(assets);
  const common = { rotation: 0, locked: false, x: 40, y: 40 };
  return {
    ...createEmptyDocument(title),
    sheets: ids.map(sheet),
    elements: ids.flatMap((id) => [
      { ...textBox(`text_${id}`, 20, 200, `${title} ${id}`, 300), parentId: id },
      {
        ...common,
        id: `pic_${id}`,
        type: 'image',
        parentId: id,
        assetId,
        z: 1,
        width: 40,
        height: 20,
      },
    ]),
    assets,
  };
}

/**
 * A slow store with a picture in it, a note "Trip" of two pages that shows it, and a note "Budget"
 * that has the same picture somewhere else, where there is none.
 */
async function trip() {
  const server = serverAssets();
  const { editor } = mount({ assets: server.store });
  await editor.insertImages([picture(40, 20)]);
  const assets = plain(editor.getDocument()).assets;
  editor.destroy();
  const elsewhere = Object.fromEntries(
    Object.entries(assets).map(([id, asset]) => [id, { ...asset, ref: `gone/${id}` }]),
  );
  server.asked.length = 0;
  server.slow = true;
  return {
    server,
    trip: note('Trip', ['p1', 'p2'], assets),
    budget: note('Budget', ['p1', 'b2', 'b3'], elsewhere),
  };
}

/** Lets what needs nothing from outside go on: the export then waits for the picture. */
const settled = () => new Promise((resolve) => setTimeout(resolve));

const PICTURE = 'href="data:image/webp;base64,';

/** That each of `svgs` is of the note "Trip", with the words of page `pages[i]` and the picture. */
function expectTrip(svgs: readonly string[] | undefined, pages: readonly string[]) {
  expect(svgs).toHaveLength(pages.length);
  for (const [i, svg] of (svgs ?? []).entries()) {
    expect(svg).toContain(`Trip ${pages[i]}`);
    expect(svg).not.toContain('Budget');
    expect(svg).toContain(PICTURE);
  }
}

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
    // Nobody sees the preview of a document that is gone: nothing is asked for it.
    expect((await preview)[0]).not.toContain(PICTURE);
    expect(notes.server.asked).not.toContain(`get ws/${id}`);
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
