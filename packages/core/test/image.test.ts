import { describe, expect, test, vi } from 'vitest';
import {
  type Asset,
  acceptedImages,
  addImages,
  createDocumentStore,
  createEmptyDocument,
  type Document,
  exportSources,
  type ImageElement,
  ImageImportError,
  imageBox,
  importImage,
  initialImageSize,
  isMonochrome,
  loadDocument,
  localBox,
  MAX_IMAGE_FILES,
  memoryAssetStore,
  replaceImageAsset,
  restoreImageShape,
  setImageCaption,
  setImageTint,
  svgSize,
  toSvgString,
  validateDocument,
} from '../src';
import { AssetCache } from '../src/image/cache';
import { renderElement } from '../src/render/scene';
import { applyResize } from '../src/selection/transform';
import { assetIdOf, fakeProcessor, picture, SVG_ICON, svgFile } from './image-helpers';

const asset = (id: string, width = 400, height = 200, extra: Partial<Asset> = {}): Asset => ({
  id,
  kind: 'raster',
  mime: 'image/webp',
  width,
  height,
  bytes: 10,
  name: `${id}.webp`,
  store: 'local',
  ref: id,
  ...extra,
});

const image = (id: string, assetId: string, extra: Partial<ImageElement> = {}): ImageElement => ({
  id,
  type: 'image',
  parentId: null,
  x: 0,
  y: 0,
  rotation: 0,
  z: 0,
  locked: false,
  assetId,
  width: 200,
  height: 100,
  ...extra,
});

function storeWith(doc: Partial<Document> = {}) {
  return createDocumentStore({ ...createEmptyDocument('Pictures'), ...doc });
}

describe('what an import takes', () => {
  test('PNG, JPEG, WebP, GIF and SVG, by type or by name; at most 12 files', () => {
    const files = [
      new File([''], 'a.png', { type: 'image/png' }),
      new File([''], 'b.jpg', { type: 'image/jpeg' }),
      new File([''], 'c.webp', { type: 'image/webp' }),
      new File([''], 'd.gif', { type: 'image/gif' }),
      new File([''], 'e.svg', { type: 'image/svg+xml' }),
      new File([''], 'f.svg'),
      new File([''], 'g.bmp', { type: 'image/bmp' }),
      new File([''], 'h.txt', { type: 'text/plain' }),
    ];
    expect(acceptedImages(files).map((f) => f.name)).toEqual([
      'a.png',
      'b.jpg',
      'c.webp',
      'd.gif',
      'e.svg',
      'f.svg',
    ]);
    const many = Array.from({ length: 20 }, (_, i) => picture(10, 10, `${i}.png`));
    expect(acceptedImages(many)).toHaveLength(MAX_IMAGE_FILES);
  });
});

describe('importImage', () => {
  const deps = (over: Partial<Parameters<typeof importImage>[1]> = {}) => ({
    processor: fakeProcessor(),
    store: memoryAssetStore(),
    known: () => undefined,
    ...over,
  });

  test('a picture is hashed, processed to 2,560 px and kept under its SHA-256 id', async () => {
    const d = deps();
    const kept: string[] = [];
    const result = await importImage(picture(5120, 2560, 'wide.png'), {
      ...d,
      kept: (id) => kept.push(id),
    });
    expect(result).toMatchObject({
      kind: 'raster',
      mime: 'image/webp',
      width: 2560,
      height: 1280,
      name: 'wide.png',
      store: 'local',
    });
    expect(result.id).toMatch(/^[0-9a-f]{64}$/);
    expect(result.ref).toBe(result.id);
    expect(kept).toEqual([result.id]);
    expect(await d.store.get(result.id)).not.toBeNull();
  });

  test('the same file again is neither processed nor stored again', async () => {
    const processor = fakeProcessor();
    const store = memoryAssetStore();
    let puts = 0;
    const counting = {
      ...store,
      put: (f: Blob, m: Parameters<typeof store.put>[1]) => {
        puts += 1;
        return store.put(f, m);
      },
    };
    const assets = new Map<string, Asset>();
    const d = { processor, store: counting, known: (id: string) => assets.get(id) };
    const first = await importImage(picture(100, 50, 'a.png'), d);
    assets.set(first.id, first);
    const again = await importImage(picture(100, 50, 'copy.png'), d);
    expect(again).toEqual(first);
    expect(processor.processed).toBe(1);
    expect(puts).toBe(1);
  });

  test('a store keeps one copy of a hash it already has', async () => {
    const store = memoryAssetStore();
    const meta = { hash: 'h', mime: 'image/webp', width: 1, height: 1 };
    const one = new Blob(['one']);
    await store.put(one, meta);
    await store.put(new Blob(['two']), meta);
    expect(await store.get('h')).toBe(one);
  });

  test('SVG is refused without a sanitizer, and sanitized, sized and checked for one colour with one', async () => {
    await expect(importImage(svgFile(), deps())).rejects.toMatchObject({ problem: 'no-sanitizer' });
    const seen: string[] = [];
    const result = await importImage(
      svgFile(),
      deps({
        sanitizeSvg: (text) => {
          seen.push(text);
          return text.replace('<path', '<path data-clean=""');
        },
      }),
    );
    expect(seen).toEqual([SVG_ICON]);
    expect(result).toMatchObject({ kind: 'svg', mime: 'image/svg+xml', width: 24, height: 12 });
    expect(result.monochrome).toBe(true);
  });

  test('size, one-colour check and the stored file come from the sanitized SVG', async () => {
    const store = memoryAssetStore();
    const clean =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 40"><path fill="red"/><path fill="blue"/></svg>';
    const result = await importImage(svgFile(), deps({ store, sanitizeSvg: () => clean }));
    expect(result).toMatchObject({ width: 10, height: 40 });
    expect(result.monochrome).toBeUndefined();
    expect(await ((await store.get(result.ref)) as Blob).text()).toBe(clean);
  });

  test("a sanitizer's refusal keeps its problem", async () => {
    const refuse = () => {
      throw new ImageImportError('svg-unusable');
    };
    await expect(importImage(svgFile(), deps({ sanitizeSvg: refuse }))).rejects.toMatchObject({
      problem: 'svg-unusable',
    });
  });

  test("a processor's own reason is kept, from either of its steps", async () => {
    const refuse = () => Promise.reject(new ImageImportError('no-processor'));
    for (const step of ['hash', 'process']) {
      const processor = { ...fakeProcessor(), [step]: refuse };
      await expect(importImage(picture(10, 10), deps({ processor }))).rejects.toMatchObject({
        problem: 'no-processor',
      });
    }
  });

  test('a hash that is no asset id is refused before anything is kept (#357)', async () => {
    const real = await assetIdOf(picture(10, 10));
    for (const hash of [real.toUpperCase(), real.slice(1), `${real}\n`, '', undefined]) {
      const processor = { ...fakeProcessor(), hash: async () => hash as string };
      const given = deps({ processor, sanitizeSvg: (text) => text });
      const put = vi.spyOn(given.store, 'put');
      const known = vi.spyOn(given, 'known');
      for (const file of [picture(10, 10), svgFile()]) {
        await expect(importImage(file, given)).rejects.toMatchObject({
          problem: 'no-processor',
          cause: expect.any(TypeError),
        });
      }
      expect(known).not.toHaveBeenCalled();
      expect(put).not.toHaveBeenCalled();
    }
  });

  test('what cannot be read or is not a picture fails with its reason', async () => {
    await expect(
      importImage(new File(['x'], 'a.txt', { type: 'text/plain' }), deps()),
    ).rejects.toBeInstanceOf(ImageImportError);
    await expect(
      importImage(new File(['{}'], 'broken.png', { type: 'image/png' }), deps()),
    ).rejects.toMatchObject({ problem: 'unreadable' });
  });
});

describe('SVG helpers', () => {
  test('svgSize: width and height, else the view box, else 300 × 300', () => {
    expect(svgSize('<svg width="40" height="20px"></svg>')).toEqual({ width: 40, height: 20 });
    expect(svgSize('<svg width="100" viewBox="0 0 50 25"></svg>')).toEqual({
      width: 100,
      height: 50,
    });
    expect(svgSize('<svg width="100%" viewBox="0,0,30,60"></svg>')).toEqual({
      width: 30,
      height: 60,
    });
    expect(svgSize('<svg></svg>')).toEqual({ width: 300, height: 300 });
  });

  test('isMonochrome: one paint colour (or none) is; two, gradients or pictures are not', () => {
    expect(isMonochrome(SVG_ICON)).toBe(true);
    expect(isMonochrome('<svg><path d="M0 0"/></svg>')).toBe(true);
    expect(isMonochrome('<svg><path fill="#000" stroke="#000000"/></svg>')).toBe(true);
    expect(isMonochrome('<svg><path fill="currentColor"/><path fill="none"/></svg>')).toBe(true);
    expect(isMonochrome('<svg><path fill="#000"/><path style="fill: #f00"/></svg>')).toBe(false);
    expect(isMonochrome('<svg><linearGradient/></svg>')).toBe(false);
  });
});

describe('image blocks', () => {
  test('a new picture fits 480 px, a small icon grows to 96 px, a page keeps it inside its margins', () => {
    expect(initialImageSize({ width: 2560, height: 1280 })).toEqual({ width: 480, height: 240 });
    expect(initialImageSize({ width: 40, height: 20 })).toEqual({ width: 96, height: 48 });
    expect(initialImageSize({ width: 300, height: 200 })).toEqual({ width: 300, height: 200 });
    expect(initialImageSize({ width: 2000, height: 1000 }, { width: 300, height: 600 })).toEqual({
      width: 252,
      height: 126,
    });
  });

  test('addImages: centred on the point, cascading, on the page under each, one undo step', () => {
    const store = storeWith();
    store.change((draft) => {
      draft.addSheet({
        id: 'sheet',
        name: 'Page',
        x: 1000,
        y: 0,
        width: 400,
        height: 300,
        paper: { color: '#fff', template: 'blank', spacing: 24, lineColor: '#ddd' },
        order: 0,
      });
    });
    let ids: string[] = [];
    store.change((draft) => {
      ids = addImages(draft, [asset('a', 200, 100), asset('b', 100, 100)], { x: 100, y: 100 });
    });
    const [a, b] = ids.map((id) => store.document.elements.find((el) => el.id === id));
    expect(a).toMatchObject({ type: 'image', assetId: 'a', parentId: null, x: 0, y: 50, z: 1 });
    expect(b).toMatchObject({ assetId: 'b', x: 78, y: 78, width: 100, height: 100 });
    expect(Object.keys(store.document.assets)).toEqual(['a', 'b']);

    // Dropped near a page's corner: kept 24 px inside it.
    store.change((draft) => {
      ids = addImages(draft, [asset('c', 200, 100)], { x: 1010, y: 10 });
    });
    expect(store.document.elements.find((el) => el.id === ids[0])).toMatchObject({
      parentId: 'sheet',
      x: 24,
      y: 24,
    });
    store.undo();
    store.undo();
    expect(store.document.elements.filter((el) => el.type === 'image')).toHaveLength(0);
  });

  test('replace keeps place and width, takes the new proportions and drops unused metadata', () => {
    const store = storeWith({
      assets: { old: asset('old'), kept: asset('kept') },
      elements: [image('p', 'old', { x: 5, y: 6, tint: '#f00' }), image('q', 'kept')],
    });
    store.change((draft) => replaceImageAsset(draft, 'p', asset('new', 300, 300)));
    expect(store.document.elements[0]).toMatchObject({
      assetId: 'new',
      x: 5,
      y: 6,
      width: 200,
      height: 200,
      tint: '#f00',
    });
    expect(Object.keys(store.document.assets).sort()).toEqual(['kept', 'new']);
  });

  test('caption, tint (one-colour SVG only) and Original shape; locked pictures stay', () => {
    const store = storeWith({
      assets: {
        photo: asset('photo', 400, 200),
        icon: asset('icon', 24, 24, { kind: 'svg', mime: 'image/svg+xml', monochrome: true }),
      },
      elements: [
        image('p', 'photo', { height: 300 }),
        image('i', 'icon'),
        image('l', 'photo', { locked: true }),
      ],
    });
    const el = (id: string) => store.document.elements.find((e) => e.id === id) as ImageElement;
    store.change((d) => setImageCaption(d, ['p', 'l'], 'Holiday'));
    expect(el('p').caption).toMatchObject({
      text: 'Holiday',
      style: { fontSize: 18, align: 'center' },
    });
    expect(el('l').caption).toBeUndefined();
    store.change((d) => setImageCaption(d, ['p'], null));
    expect(el('p').caption).toBeUndefined();

    let tinted: string[] = [];
    store.change((d) => {
      tinted = setImageTint(d, ['p', 'i'], '#e5484d');
    });
    expect(tinted).toEqual(['i']);
    expect(el('i').tint).toBe('#e5484d');
    store.change((d) => setImageTint(d, ['i'], null));
    expect(el('i').tint).toBeUndefined();

    store.change((d) => restoreImageShape(d, ['p', 'l']));
    expect([el('p').width, el('p').height]).toEqual([200, 100]);
  });

  test('the box takes the caption in; Shift stretches, a corner keeps proportions, the caption does not scale', () => {
    const plain = image('p', 'a');
    expect(localBox(plain)).toEqual({ x: 0, y: 0, width: 200, height: 100 });
    const captioned = image('p', 'a', {
      caption: { text: 'Hi', style: { ...captionStyle } },
    });
    const box = imageBox(captioned);
    expect(box.height).toBeGreaterThan(100 + 6);

    const target = structuredClone(captioned);
    applyResize(target, captioned, 'se', 200, 0, { shift: false });
    expect([target.width, target.height]).toEqual([400, 200]);
    const stretched = structuredClone(captioned);
    applyResize(stretched, captioned, 'e', 200, 0, { shift: true });
    expect([stretched.width, stretched.height]).toEqual([400, 100]);
  });

  test('documents with picture metadata (and monochrome) still validate as schema 2', () => {
    const doc = {
      ...createEmptyDocument('x'),
      assets: { icon: asset('icon', 24, 24, { kind: 'svg', monochrome: true }) },
      elements: [image('p', 'icon', { tint: '#000', caption: { text: 'a', style: captionStyle } })],
    };
    expect(() => validateDocument(doc)).not.toThrow();
    expect(loadDocument(doc).schemaVersion).toBe(2);
  });
});

const captionStyle = {
  font: 'Patrick Hand',
  fontSize: 18,
  color: 'auto',
  align: 'center' as const,
  lineHeight: 1.3,
};

describe('drawing pictures', () => {
  const ctx = (href: string | null | undefined) => ({
    idPrefix: 't',
    t: (key: string) => key,
    images: { href: () => href },
  });

  test('a picture is an <image>, stretched to its block, tinted with a filter', () => {
    const svg = toSvgString(renderElement(image('p', 'a', { tint: '#e5484d' }), ctx('blob:x')));
    expect(svg).toContain(
      '<image data-image="a" href="blob:x" x="0" y="0" width="200" height="100"',
    );
    expect(svg).toContain('preserveAspectRatio="none"');
    expect(svg).toContain('filter="url(#t-tint-p)"');
    expect(svg).toContain('<feFlood flood-color="#e5484d"/>');
  });

  test('the automatic tint paints in the ink of the surface under it (#259)', () => {
    const svg = toSvgString(renderElement(image('p', 'a', { tint: 'auto' }), ctx('blob:x')));
    expect(svg).toContain('<feFlood style="flood-color:var(--devella-ink,#2b2840)"/>');
  });

  test('loading and missing files show the placeholder; its words only where files can load', () => {
    expect(toSvgString(renderElement(image('p', 'a'), ctx(undefined)))).toContain('image.loading');
    const missing = toSvgString(renderElement(image('p', 'a'), ctx(null)));
    expect(missing).toContain('data-image-placeholder="missing"');
    expect(missing).toContain('image.missing');
    // Kept on a server or in a vault: which browser this is has nothing to do with it.
    const kept = ctx(null);
    const elsewhere = { ...kept, images: { href: () => null, elsewhere: () => true } };
    expect(toSvgString(renderElement(image('p', 'a'), elsewhere))).toContain('image.unavailable');
    const thumbnail = toSvgString(renderElement(image('p', 'a'), { idPrefix: 't' }));
    expect(thumbnail).toContain('data-image-placeholder');
    expect(thumbnail).not.toContain('<text');
  });

  test('a caption is drawn under the picture, and the block turns around its whole box', () => {
    const el = image('p', 'a', { rotation: 90, caption: { text: 'Hi', style: captionStyle } });
    const svg = toSvgString(renderElement(el, ctx('blob:x')));
    expect(svg).toContain('>Hi</tspan>');
    const c = imageBox(el);
    expect(svg).toContain(`rotate(90 100 ${Math.round((c.height / 2) * 100) / 100})`);
  });
});

describe('files for the canvas and exports', () => {
  test('the cache loads a file once, holds an object URL and reports what is missing', async () => {
    const store = memoryAssetStore();
    await store.put(new Blob(['x'], { type: 'image/webp' }), {
      hash: 'a',
      mime: 'image/webp',
      width: 1,
      height: 1,
    });
    let changed = 0;
    let made = 0;
    const document = createEmptyDocument('x');
    const cache = new AssetCache({
      store,
      document: () => document,
      urls: {
        createObjectURL: () => `blob:${++made}`,
        revokeObjectURL: () => {},
      },
      changed: () => changed++,
    });
    expect(cache.href('a')).toBeUndefined();
    expect(cache.href('b')).toBeUndefined();
    await cache.file('a');
    await cache.file('b');
    await Promise.resolve();
    expect(cache.href('a')).toBe('blob:1');
    expect(cache.href('b')).toBeNull();
    expect(changed).toBe(2);
    cache.keep('b', new Blob(['y']), { ref: 'b', doc: document.id });
    expect(cache.href('b')).toBe('blob:2');
    cache.destroy();
  });

  test('exports get data URLs', async () => {
    const sources = await exportSources(['a', 'gone'], async (id) =>
      id === 'a' ? new Blob(['hi'], { type: 'image/webp' }) : null,
    );
    expect(sources.href('a')).toBe('data:image/webp;base64,aGk=');
    expect(sources.href('gone')).toBeNull();
  });
});
