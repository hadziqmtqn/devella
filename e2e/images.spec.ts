import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const pictures = (page: Page) => svg(page).locator('image[data-image]');
const bar = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tools' });
const bubble = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Quick settings' });
const textarea = (page: Page) => canvas(page).locator('textarea[data-devella-text-editor]');

// Free layout, no sheets, viewport at the origin: a canvas point is a world point.
const empty = {
  schemaVersion: 2,
  id: 'doc_images',
  title: 'Pictures',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [],
  assets: {},
};

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const documentOf = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => JSON.parse(JSON.stringify(el.getDocument())));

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

/** Opens the picker with `open` and picks `files`. */
async function pick(page: Page, open: () => Promise<void>, files: Upload[]) {
  const chooser = page.waitForEvent('filechooser');
  await open();
  await (await chooser).setFiles(files);
}

const fromMenu = (page: Page) => async () => {
  await bar(page).locator('[data-slot="insert"]').click();
  await canvas(page)
    .locator('.devella-tool-menu')
    .getByRole('menuitem', { name: /^Image/ })
    .click();
};

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, empty);
  await frame(page);
});

test('the Insert menu imports pictures: scaled to 2,560 px, re-encoded, the same file stored once', async ({
  page,
  browserName,
}) => {
  const big = await png(page, 3000, 1500, '#e5484d', 'big.png');
  const icon = await png(page, 40, 20, '#3b7fc4', 'icon.png');
  await pick(page, fromMenu(page), [big, { ...big, name: 'again.png' }, icon]);
  await expect(pictures(page)).toHaveCount(3);

  const doc = await documentOf(page);
  const images = doc.elements.filter((el: { type: string }) => el.type === 'image');
  expect(images).toHaveLength(3);
  expect(images[0].assetId).toBe(images[1].assetId);
  const assets = Object.values(doc.assets) as {
    id: string;
    width: number;
    height: number;
    mime: string;
  }[];
  expect(assets).toHaveLength(2);
  const large = doc.assets[images[0].assetId];
  expect([large.width, large.height]).toEqual([2560, 1280]);
  expect(large.id).toMatch(/^[0-9a-f]{64}$/);
  // WebKit has no WebP encoder: there the picture is re-encoded as PNG.
  expect(large.mime).toBe(browserName === 'webkit' ? large.mime : 'image/webp');
  expect(large.mime).toMatch(/^image\/(webp|png)$/);
  // Fitted to 480 px; a small icon is scaled up to 96 px.
  expect([images[0].width, images[0].height]).toEqual([480, 240]);
  expect([images[2].width, images[2].height]).toEqual([96, 48]);
  const selection = await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getSelection());
  expect(selection).toEqual(images.map((el: { id: string }) => el.id));
});

test('I opens the picker; the picture shows from its local copy', async ({ page }) => {
  await svg(page).click({ position: { x: 600, y: 400 } });
  await pick(page, () => page.keyboard.press('i'), [await png(page, 200, 100, '#2f8a72')]);
  await expect(pictures(page)).toHaveCount(1);
  await expect(pictures(page)).toHaveAttribute('href', /^blob:/);
});

test('after a reload the picture comes back from IndexedDB', async ({ page }) => {
  await pick(page, fromMenu(page), [await png(page, 300, 200, '#c4861a')]);
  await expect(pictures(page)).toHaveCount(1);
  // Autosave writes once the change settles.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const open = indexedDB.open('devella-autosave', 1);
            open.onsuccess = () => {
              const db = open.result;
              const get = db.transaction('documents').objectStore('documents').get('playground');
              get.onsuccess = () => {
                db.close();
                resolve(get.result?.document?.elements?.length ?? 0);
              };
            };
          }),
      ),
    )
    .toBe(1);
  await page.reload();
  await expect(pictures(page)).toHaveCount(1);
  await expect(pictures(page)).toHaveAttribute('href', /^blob:/);
  await expect(svg(page).locator('[data-image-placeholder]')).toHaveCount(0);
});

test('Replace swaps the file; the picture keeps its width and takes the new proportions', async ({
  page,
}) => {
  await pick(page, fromMenu(page), [await png(page, 800, 400, '#e5484d')]);
  await expect(pictures(page)).toHaveCount(1);
  const before = (await documentOf(page)).elements[0];
  await pick(
    page,
    () => bubble(page).getByRole('button', { name: 'Choose another picture' }).click(),
    [await png(page, 300, 300, '#3b7fc4', 'square.png')],
  );
  await expect
    .poll(async () => (await documentOf(page)).elements[0].assetId)
    .not.toBe(before.assetId);
  const doc = await documentOf(page);
  const after = doc.elements[0];
  expect(doc.elements).toHaveLength(1);
  expect([after.id, after.x, after.width, after.height]).toEqual([
    before.id,
    before.x,
    before.width,
    before.width,
  ]);
  // The old file's metadata goes with the last picture that used it.
  expect(Object.keys(doc.assets)).toEqual([after.assetId]);
  await canvas(page).evaluate((el: DevellaCanvas) => el.undo());
  expect((await documentOf(page)).elements[0].assetId).toBe(before.assetId);
});

/** Hands `files` (made in the page) to the canvas as a drop at `x`, `y` or as a paste. */
async function handOver(page: Page, how: 'drop' | 'paste', x = 0, y = 0) {
  await svg(page).evaluate(
    async (node, [how, x, y]) => {
      const el = document.createElement('canvas');
      el.width = 120;
      el.height = 60;
      (el.getContext('2d') as CanvasRenderingContext2D).fillRect(0, 0, 120, 60);
      const blob = await new Promise<Blob>((resolve) => el.toBlob((b) => resolve(b as Blob)));
      const data = new DataTransfer();
      data.items.add(new File([blob], 'shot.png', { type: 'image/png' }));
      const rect = node.getBoundingClientRect();
      const at = { clientX: rect.left + (x as number), clientY: rect.top + (y as number) };
      const event = (type: string) => {
        const e = new Event(type, { bubbles: true, cancelable: true, composed: true });
        Object.assign(e, at);
        Object.defineProperty(e, how === 'drop' ? 'dataTransfer' : 'clipboardData', {
          value: data,
        });
        return e;
      };
      if (how === 'drop') {
        node.dispatchEvent(event('dragover'));
        node.dispatchEvent(event('drop'));
      } else {
        (node as SVGElement).focus();
        node.dispatchEvent(event('paste'));
      }
    },
    [how, x, y] as const,
  );
}

test('a picture dropped on the canvas lands where it was let go', async ({ page }) => {
  await handOver(page, 'drop', 400, 300);
  await expect(pictures(page)).toHaveCount(1);
  const el = (await documentOf(page)).elements[0];
  expect(el.x + el.width / 2).toBeCloseTo(400, 0);
  expect(el.y + el.height / 2).toBeCloseTo(300, 0);
});

test('a pasted picture is imported', async ({ page }) => {
  await handOver(page, 'paste');
  await expect(pictures(page)).toHaveCount(1);
});

test('a double-click types a caption under the picture', async ({ page }) => {
  await pick(page, fromMenu(page), [await png(page, 200, 200, '#2f8a72')]);
  await expect(pictures(page)).toHaveCount(1);
  await pictures(page).dblclick();
  await expect(textarea(page)).toBeVisible();
  await page.keyboard.type('Our garden');
  await page.keyboard.press('Escape');
  const el = (await documentOf(page)).elements[0];
  expect(el.caption.text).toBe('Our garden');
  await expect(svg(page).locator('text[data-text]')).toHaveText('Our garden');
});

test('a picture whose file is not in this browser shows a placeholder', async ({ page }) => {
  const id = 'a'.repeat(64);
  await canvas(page).evaluate(
    (el: DevellaCanvas, [doc, id]) => {
      el.document = {
        ...(doc as object),
        elements: [
          {
            id: 'el_missing',
            type: 'image',
            parentId: null,
            x: 100,
            y: 100,
            rotation: 0,
            z: 1,
            locked: false,
            assetId: id,
            width: 200,
            height: 120,
          },
        ],
        assets: {
          [id as string]: {
            id,
            kind: 'raster',
            mime: 'image/webp',
            width: 400,
            height: 240,
            bytes: 1000,
            name: 'elsewhere.webp',
            store: 'local',
            ref: id,
          },
        },
      };
    },
    [empty, id] as const,
  );
  const placeholder = svg(page).locator('[data-image-placeholder="missing"]');
  await expect(placeholder).toHaveCount(1);
  await expect(placeholder).toContainText('Image not in this browser');
});

test('exports draw the picture and keep the watermark', async ({ page }) => {
  await pick(page, fromMenu(page), [await png(page, 200, 100, '#e5484d')]);
  await expect(pictures(page)).toHaveCount(1);
  const [exported] = (await canvas(page).evaluate((el: DevellaCanvas) =>
    el.editor?.exportSvg({ scope: 'canvas' }),
  )) as string[];
  expect(exported).toContain('href="data:image/');
  expect(exported).toContain('Devella');
  const file = await canvas(page).evaluate(async (el: DevellaCanvas) => {
    const png = await el.editor?.export({ scope: 'canvas', format: 'png', scale: 1 });
    return png ? { type: png.type, size: png.size } : null;
  });
  expect(file?.type).toBe('image/png');
  expect(file?.size).toBeGreaterThan(0);
});

const ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 12"><path d="M0 0h24v12H0z" fill="#111"/></svg>';

test('SVG is refused without a sanitizer; with one it imports and a one-colour icon can be tinted', async ({
  page,
}) => {
  const insert = () =>
    canvas(page).evaluate(async (el: DevellaCanvas, text) => {
      const file = new File([text], 'icon.svg', { type: 'image/svg+xml' });
      return el.editor?.insertImages([file]);
    }, ICON);
  const refused = await insert();
  expect(refused?.ids).toEqual([]);
  expect(refused?.failed).toEqual([{ name: 'icon.svg', problem: 'no-sanitizer' }]);

  await canvas(page).evaluate((el: DevellaCanvas) => {
    // Test only: the icon above is harmless. #38 passes DOMPurify here.
    el.svgSanitizer = (text) => text;
  });
  const done = await insert();
  expect(done?.ids).toHaveLength(1);
  const doc = await documentOf(page);
  const asset = Object.values(doc.assets)[0] as {
    kind: string;
    monochrome?: boolean;
    width: number;
  };
  expect(asset).toMatchObject({ kind: 'svg', monochrome: true, width: 24 });
  // Shown as an image, never as SVG elements in the canvas.
  await expect(pictures(page)).toHaveCount(1);
  await expect(svg(page).locator('[data-id] path[fill="#111"]')).toHaveCount(0);
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setImageTint('#e5484d'));
  await expect(svg(page).locator('filter feFlood')).toHaveAttribute('flood-color', '#e5484d');
});
