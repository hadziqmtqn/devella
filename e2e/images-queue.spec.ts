// Image imports and the command queue (#37), with an artificially slow pipeline: the page's
// image worker is sent no `process` request until the test releases it, so the test can delete,
// undo and export while a picture is still processing. Files in IndexedDB are checked directly.

import { createHash } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const pictures = (page: Page) => svg(page).locator('image[data-image]');
const bar = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tools' });

const empty = {
  schemaVersion: 2,
  id: 'doc_queue',
  title: 'Queue',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [],
  assets: {},
};

interface SlowImages {
  waiting(): number;
  release(): void;
}

const documentOf = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => JSON.parse(JSON.stringify(el.getDocument())));

const waiting = (page: Page) =>
  page.evaluate(() => (window as unknown as { slowImages: SlowImages }).slowImages.waiting());

const release = (page: Page) =>
  page.evaluate(() => (window as unknown as { slowImages: SlowImages }).slowImages.release());

/** The asset ids IndexedDB keeps files for. */
const storedFiles = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const open = indexedDB.open('devella-assets');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('files')) {
            db.close();
            resolve([]);
            return;
          }
          const keys = db.transaction('files').objectStore('files').getAllKeys();
          keys.onsuccess = () => {
            db.close();
            resolve(keys.result as string[]);
          };
          keys.onerror = () => reject(keys.error);
        };
      }),
  );

/** A PNG of one colour, made by the browser. */
async function png(page: Page, width: number, height: number, color: string, name = 'pic.png') {
  const base64 = await page.evaluate(
    ([w, h, c]) => {
      const el = document.createElement('canvas');
      el.width = w as number;
      el.height = h as number;
      const ctx = el.getContext('2d') as CanvasRenderingContext2D;
      ctx.fillStyle = c as string;
      ctx.fillRect(0, 0, w as number, h as number);
      return el.toDataURL('image/png').split(',')[1] as string;
    },
    [width, height, color] as const,
  );
  return { name, mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') };
}

type Upload = Awaited<ReturnType<typeof png>>;

const assetIdOf = (file: Upload) => createHash('sha256').update(file.buffer).digest('hex');

/** Picks `files` through Insert → Image. */
async function insert(page: Page, files: Upload[]) {
  const chooser = page.waitForEvent('filechooser');
  await bar(page).locator('[data-slot="insert"]').click();
  await canvas(page)
    .locator('.devella-tool-menu')
    .getByRole('menuitem', { name: /^Image/ })
    .click();
  await (await chooser).setFiles(files);
}

test.beforeEach(async ({ page }) => {
  // The slow pipeline: `process` requests to the image worker wait for `slowImages.release()`.
  await page.addInitScript(() => {
    const held: (() => void)[] = [];
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
      const send = () => (post as (...a: unknown[]) => void).apply(this, args);
      if ((args[0] as { op?: string } | null)?.op === 'process') held.push(send);
      else send();
    };
    (window as unknown as { slowImages: SlowImages }).slowImages = {
      waiting: () => held.length,
      release: () => {
        for (const send of held.splice(0)) send();
      },
    };
  });
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, empty);
});

test('a picture still processing is not on the canvas; undo meanwhile undoes the step before', async ({
  page,
}) => {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setCanvas({ color: '#fdf6e3' }));
  const file = await png(page, 300, 200, '#e5484d');
  await insert(page, [file]);
  await expect.poll(() => waiting(page)).toBe(1);
  expect((await documentOf(page)).elements).toHaveLength(0);
  await svg(page).focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await documentOf(page)).canvas.color).toBeNull();

  await release(page);
  await expect(pictures(page)).toHaveCount(1);
  await expect(pictures(page)).toHaveAttribute('href', /^blob:/);
  expect((await documentOf(page)).elements[0].assetId).toBe(assetIdOf(file));
  // Its own undo step: undo takes it away, redo brings it back with its file.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(pictures(page)).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(pictures(page)).toHaveCount(1);
  await expect(pictures(page)).toHaveAttribute('href', /^blob:/);
  expect(await storedFiles(page)).toContain(assetIdOf(file));
});

test('an export started while a picture is processing waits for it', async ({ page }) => {
  await insert(page, [await png(page, 200, 100, '#3b7fc4')]);
  await expect.poll(() => waiting(page)).toBe(1);
  const exported = canvas(page).evaluate((el: DevellaCanvas) =>
    el.editor?.exportSvg({ scope: 'canvas' }),
  );
  // Give the export time to start before the picture lands.
  await page.waitForTimeout(100);
  await release(page);
  const [svgText] = (await exported) as string[];
  expect(svgText).toContain('href="data:image/');
  expect(svgText).toContain('Devella');
});

test('a picture deleted while its replacement processes: nothing lands, and the new file is cleaned up', async ({
  page,
}) => {
  const first = await png(page, 400, 200, '#c4861a');
  await insert(page, [first]);
  await expect.poll(() => waiting(page)).toBe(1);
  await release(page);
  await expect(pictures(page)).toHaveCount(1);
  const id = (await documentOf(page)).elements[0].id as string;

  const second = await png(page, 300, 300, '#30a46c', 'square.png');
  const replaced = canvas(page).evaluate(
    (el: DevellaCanvas, [id, base64]) => {
      const bytes = Uint8Array.from(atob(base64 as string), (c) => c.charCodeAt(0));
      const file = new File([bytes], 'square.png', { type: 'image/png' });
      return el.editor?.replaceImage(id as string, file);
    },
    [id, second.buffer.toString('base64')] as const,
  );
  await expect.poll(() => waiting(page)).toBe(1);
  await svg(page).focus();
  await page.keyboard.press('Delete');
  await expect(pictures(page)).toHaveCount(0);
  await release(page);
  expect(await replaced).toBe(false);
  await expect(pictures(page)).toHaveCount(0);

  // The replacement was stored before its result was dropped; the next cleanup removes it. The
  // deleted picture's own file stays, since undo brings the picture back.
  await expect.poll(() => storedFiles(page)).not.toContain(assetIdOf(second));
  expect(await storedFiles(page)).toContain(assetIdOf(first));
  await page.keyboard.press('ControlOrMeta+z');
  await expect(pictures(page)).toHaveCount(1);
  await expect(pictures(page)).toHaveAttribute('href', /^blob:/);
});

test('an undone picture whose redo is gone loses its file; after a reload nothing is missing', async ({
  page,
}) => {
  const kept = await png(page, 200, 200, '#8e4ec6', 'kept.png');
  const dropped = await png(page, 200, 100, '#e5484d', 'dropped.png');
  await insert(page, [kept]);
  await expect.poll(() => waiting(page)).toBe(1);
  await release(page);
  await expect(pictures(page)).toHaveCount(1);
  await insert(page, [dropped]);
  await expect.poll(() => waiting(page)).toBe(1);
  await release(page);
  await expect(pictures(page)).toHaveCount(2);

  await svg(page).focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(pictures(page)).toHaveCount(1);
  // A new change ends redo: nothing can bring the dropped picture back.
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setCanvas({ color: '#fdf6e3' }));
  await expect.poll(() => storedFiles(page)).not.toContain(assetIdOf(dropped));
  expect(await storedFiles(page)).toContain(assetIdOf(kept));

  // Autosave has written the document with the new colour: the reload restores it.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<string | null>((resolve) => {
            const open = indexedDB.open('devella-autosave', 1);
            open.onsuccess = () => {
              const db = open.result;
              const get = db.transaction('documents').objectStore('documents').get('playground');
              get.onsuccess = () => {
                db.close();
                resolve(get.result?.document?.canvas?.color ?? null);
              };
            };
          }),
      ),
    )
    .toBe('#fdf6e3');
  await page.reload();
  await expect(pictures(page)).toHaveCount(1);
  await expect(pictures(page)).toHaveAttribute('href', /^blob:/);
  await expect(svg(page).locator('[data-image-placeholder]')).toHaveCount(0);
});
