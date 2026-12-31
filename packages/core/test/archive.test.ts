// `.devella` files (#39): a ZIP with `doc.json` and the pictures' files under `assets/`. Written
// and read back, deflated entries from other tools, damaged files, and export and import through
// two editors with their own asset stores, as two devices would have.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  type Asset,
  type AssetStore,
  crc32,
  createEditor,
  createEmptyDocument,
  type Document,
  type Element,
  memoryAssetStore,
  readArchive,
  readZip,
  writeArchive,
  writeZip,
  ZipError,
} from '../src';
import { fakeContainer } from './fake-dom';
import { rect } from './fixtures';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const bytes = (text: string) => new TextEncoder().encode(text);

const asset = (id: string, extra: Partial<Asset> = {}): Asset => ({
  id,
  kind: 'raster',
  mime: 'image/webp',
  width: 40,
  height: 20,
  bytes: 4,
  name: `${id}.png`,
  store: 'local',
  ref: id,
  ...extra,
});

const picture = (id: string, assetId: string): Element => ({
  id,
  type: 'image',
  parentId: null,
  x: 0,
  y: 0,
  rotation: 0,
  z: 0,
  locked: false,
  assetId,
  width: 40,
  height: 20,
});

function docWith(elements: Element[], assets: Record<string, Asset>): Document {
  return { ...createEmptyDocument('Trip notes'), id: 'doc_trip', elements, assets };
}

describe('the .devella format', () => {
  test('doc.json and assets/<id>.<ext>, read back as they were written', async () => {
    const doc = docWith([picture('p', 'aa11')], {
      aa11: asset('aa11'),
      bb22: asset('bb22', { kind: 'svg', mime: 'image/svg+xml' }),
      cc33: asset('cc33'),
    });
    const files = new Map([
      ['aa11', bytes('webp')],
      ['bb22', bytes('<svg/>')],
    ]);
    const zip = writeArchive(doc, files);
    const entries = await readZip(zip);
    // A picture whose file is not here keeps its metadata but has no entry.
    expect(entries.map((e) => e.name)).toEqual(['doc.json', 'assets/aa11.webp', 'assets/bb22.svg']);
    const archive = await readArchive(zip);
    expect(archive.document).toEqual(JSON.parse(JSON.stringify(doc)));
    expect(new TextDecoder().decode(archive.files.get('bb22'))).toBe('<svg/>');
    expect([...archive.files.keys()]).toEqual(['aa11', 'bb22']);
  });

  test('deflated entries, as other zip tools write them, are read too', async () => {
    const data = bytes('{"hello":"world"}'.repeat(20));
    const packed = new Uint8Array(
      await new Response(
        new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw')),
      ).arrayBuffer(),
    );
    // A stored zip whose one entry is swapped for its deflated bytes, method 8.
    const stored = writeZip([{ name: 'doc.json', data: packed }]);
    const view = new DataView(stored.buffer);
    view.setUint16(8, 8, true);
    view.setUint32(14, crc32(data), true);
    view.setUint32(22, data.length, true);
    const central = 30 + 'doc.json'.length + packed.length;
    view.setUint16(central + 10, 8, true);
    view.setUint32(central + 16, crc32(data), true);
    view.setUint32(central + 24, data.length, true);
    const [entry] = await readZip(stored);
    expect(entry?.data).toEqual(data);
  });

  test('a file that is not a .devella is refused', async () => {
    await expect(readZip(bytes('not a zip at all, just text'))).rejects.toBeInstanceOf(ZipError);
    await expect(readArchive(writeZip([{ name: 'x.txt', data: bytes('x') }]))).rejects.toThrow(
      'No doc.json',
    );
    // A damaged entry fails its CRC.
    const zip = writeZip([{ name: 'doc.json', data: bytes('{}') }]);
    zip[30 + 'doc.json'.length] = 0x5b;
    await expect(readZip(zip)).rejects.toThrow('Damaged entry');
  });
});

describe('export and import through the editor', () => {
  // Ids as an import makes them (SHA-256, hex): no others are taken into a store.
  const PHOTO = 'aa11'.repeat(16);
  const ICON = '1c01'.repeat(16);

  function mount(doc: Document, assets: AssetStore, svgSanitizer?: (svg: string) => string) {
    const { container } = fakeContainer();
    return createEditor(container, {
      document: doc,
      assets,
      toolbar: false,
      ...(svgSanitizer ? { svgSanitizer } : {}),
    });
  }

  async function storeWith(files: Record<string, string>): Promise<AssetStore> {
    const store = memoryAssetStore();
    for (const [id, text] of Object.entries(files)) {
      await store.put(new Blob([text]), { hash: id, mime: 'image/webp', width: 1, height: 1 });
    }
    return store;
  }

  test('a document with pictures moves to another editor with its files', async () => {
    const doc = docWith([rect('r', 0, 0), picture('p', PHOTO), picture('q', ICON)], {
      [PHOTO]: asset(PHOTO),
      [ICON]: asset(ICON, { kind: 'svg', mime: 'image/svg+xml' }),
    });
    const here = mount(
      doc,
      await storeWith({ [PHOTO]: 'webp-bytes', [ICON]: '<svg><script/></svg>' }),
    );
    const file = await here.exportArchive();
    expect(file.type).toBe('application/zip');

    // Another device: an empty store, its own document.
    const theirs = memoryAssetStore();
    const sanitized: string[] = [];
    const there = mount(docWith([], {}), theirs, (svg) => {
      sanitized.push(svg);
      return svg.replace('<script/>', '');
    });
    there.setSelection([]);
    const result = await there.importArchive(file);
    expect(result).toEqual({ ok: true, missing: 0, notStored: 0 });
    const opened = there.getDocument();
    expect(opened.title).toBe('Trip notes');
    expect(opened.elements.map((el) => el.id)).toEqual(['r', 'p', 'q']);
    expect(await (await theirs.get(opened.assets[PHOTO]?.ref ?? ''))?.text()).toBe('webp-bytes');
    // SVG files are cleaned again on the way in.
    expect(sanitized).toEqual(['<svg><script/></svg>']);
    expect(await (await theirs.get(opened.assets[ICON]?.ref ?? ''))?.text()).toBe('<svg></svg>');
    expect(there.canUndo()).toBe(false);
  });

  test('without a sanitizer SVG files are refused; files not in the store are missing', async () => {
    const doc = docWith([picture('p', PHOTO), picture('q', ICON)], {
      [PHOTO]: asset(PHOTO),
      [ICON]: asset(ICON, { kind: 'svg', mime: 'image/svg+xml' }),
    });
    // The SVG is in the file, but this editor has no sanitizer to clean it with.
    const file = await mount(
      doc,
      await storeWith({ [PHOTO]: 'webp', [ICON]: '<svg/>' }),
    ).exportArchive();
    const there = mount(docWith([], {}), memoryAssetStore());
    expect(await there.importArchive(file)).toEqual({ ok: true, missing: 1, notStored: 0 });
    // A browser without the SVG's file leaves it out of the file.
    const partial = await mount(doc, await storeWith({ [PHOTO]: 'webp' })).exportArchive();
    expect((await readArchive(new Uint8Array(await partial.arrayBuffer()))).files.size).toBe(1);
  });

  test('says how many pictures are left out; one that was deleted does not count', async () => {
    const doc = docWith([picture('p', PHOTO)], { [PHOTO]: asset(PHOTO), [ICON]: asset(ICON) });
    const missing = vi.fn();
    const whole = await mount(doc, await storeWith({ [PHOTO]: 'webp' })).exportArchive({ missing });
    expect(missing).not.toHaveBeenCalled();
    const there = mount(docWith([], {}), memoryAssetStore());
    expect(await there.importArchive(whole)).toEqual({ ok: true, missing: 0, notStored: 0 });
    const without = await mount(doc, memoryAssetStore()).exportArchive({ missing });
    expect(missing.mock.calls).toEqual([[1]]);
    expect(await there.importArchive(without)).toEqual({ ok: true, missing: 1, notStored: 0 });
  });

  test('a file that is not a .devella leaves the document as it was', async () => {
    const editor = mount(docWith([rect('r', 0, 0)], {}), memoryAssetStore());
    const refused = { ok: false, problem: 'unreadable', missing: 0, notStored: 0 };
    expect(await editor.importArchive(new Blob(['nope']))).toEqual(refused);
    const bad = writeZip([{ name: 'doc.json', data: bytes('{"schemaVersion": 99}') }]);
    expect(await editor.importArchive(new Blob([bad as BlobPart]))).toEqual(refused);
    expect(editor.getDocument().elements.map((el) => el.id)).toEqual(['r']);
  });
});
