// One file through the import pipeline (src/image/import.ts).

import { describe, expect, test, vi } from 'vitest';
import { type Asset, ImageImportError, importImage, memoryAssetStore } from '../src';
import { assetIdOf, fakeProcessor, picture, SVG_ICON, svgFile } from './image-helpers';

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
