// Pictures that could not be imported (#319): the built-in UI says so in a short message, whichever
// way they came (the picker, a drop, a paste, Replace, the Library), and says nothing when all went
// in. With the UI turned off nothing shows; the editor's `imageproblem` event still tells the host.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { bar, canvas, frame, openLibrary, panel, pictures, svg, tiles } from './library-helpers';

const toast = (page: Page) => canvas(page).locator('.devella-toast');
const bubble = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Quick settings' });

const empty = {
  schemaVersion: 2,
  id: 'doc_image_problems',
  title: 'Pictures',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [],
  assets: {},
};

const POLICY =
  "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:";

async function open(page: Page) {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, doc) => {
    el.document = doc;
  }, empty);
  await frame(page);
}

/** A file a test hands over: `good` is a PNG the browser draws, `text` what any other one holds. */
interface Given {
  name: string;
  type: string;
  text?: string;
}
const good = (name = 'good.png'): Given => ({ name, type: 'image/png' });
const broken = (name = 'photo.png'): Given => ({ name, type: 'image/png', text: 'not a picture' });
const pdf = (name = 'notes.pdf'): Given => ({ name, type: 'application/pdf', text: '%PDF-1.7' });

/** Hands `files` to the canvas as a drop or a paste. */
async function handOver(page: Page, how: 'drop' | 'paste', files: Given[]) {
  await svg(page).evaluate(
    async (node, [how, files]) => {
      const data = new DataTransfer();
      for (const [i, { name, type, text }] of files.entries()) {
        const source = document.createElement('canvas');
        source.width = 60 + i;
        source.height = 40;
        source.getContext('2d')?.fillRect(0, 0, 60, 40);
        const drawn = new Promise<Blob | null>((resolve) => source.toBlob(resolve));
        data.items.add(new File([text ?? ((await drawn) as Blob)], name, { type }));
      }
      const event = (type: string) => {
        const e = new Event(type, { bubbles: true, cancelable: true, composed: true });
        Object.assign(e, { clientX: 400, clientY: 300 });
        Object.defineProperty(e, how === 'drop' ? 'dataTransfer' : 'clipboardData', {
          value: data,
        });
        return e;
      };
      if (how === 'drop') node.dispatchEvent(event('dragover'));
      else (node as SVGElement).focus();
      node.dispatchEvent(event(how));
    },
    [how, files] as const,
  );
}

/** Opens the picker with `open` and picks `files`. */
async function pick(page: Page, open: () => Promise<void>, files: Given[]) {
  const chooser = page.waitForEvent('filechooser');
  await open();
  await (await chooser).setFiles(
    files.map(({ name, type, text }) => ({
      name,
      mimeType: type,
      buffer: Buffer.from(text ?? ''),
    })),
  );
}

const fromMenu = (page: Page) => async () => {
  await bar(page).locator('[data-slot="insert"]').click();
  await canvas(page)
    .locator('.devella-tool-menu')
    .getByRole('menuitem', { name: /^Image/ })
    .click();
};

test('a drop: one file by its name, several by their number, none when all went in', async ({
  page,
}) => {
  await open(page);
  await handOver(page, 'drop', [good()]);
  await expect(pictures(page)).toHaveCount(1);
  await expect(toast(page)).toBeEmpty();

  await handOver(page, 'drop', [broken()]);
  await expect(toast(page)).toHaveText('Could not add “photo.png”. The file may be damaged.');
  await expect(toast(page)).toBeVisible();
  await handOver(page, 'drop', [broken('a.png'), broken('b.png')]);
  await expect(toast(page)).toHaveText('Could not add 2 files. They may be damaged.');
  // Different reasons, and a picture that does go in.
  await handOver(page, 'drop', [good('next.png'), pdf(), broken()]);
  await expect(toast(page)).toHaveText('Could not add 2 files.');
  await expect(pictures(page)).toHaveCount(2);
});

test('more than 12 files: 12 go in, and the message says how many did not', async ({ page }) => {
  await open(page);
  const files = Array.from({ length: 15 }, (_, i) => good(`${i + 1}.png`));
  await handOver(page, 'drop', files);
  await expect(toast(page)).toHaveText('3 files left out: 12 pictures can be added at a time.');
  await expect(pictures(page)).toHaveCount(12);
});

test('a paste of a file that is no picture', async ({ page }) => {
  await open(page);
  await handOver(page, 'paste', [pdf()]);
  await expect(toast(page)).toHaveText(
    'Could not add “notes.pdf”. Use PNG, JPEG, WebP, GIF or SVG.',
  );
});

test('the picker: an SVG with nothing to show', async ({ page }) => {
  await open(page);
  const svgText = '<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>';
  await pick(page, fromMenu(page), [{ name: 'logo.svg', type: 'image/svg+xml', text: svgText }]);
  await expect(toast(page)).toHaveText('Could not add “logo.svg”. It has nothing to show.');
  await expect(pictures(page)).toHaveCount(0);
});

test('Replace: the picture stays, and the message says why', async ({ page }) => {
  await open(page);
  await handOver(page, 'drop', [good()]);
  await expect(pictures(page)).toHaveCount(1);
  const href = await pictures(page).getAttribute('href');
  const replace = () =>
    bubble(page).getByRole('button', { name: 'Choose another picture' }).click();
  await pick(page, replace, [broken('new.png')]);
  await expect(toast(page)).toHaveText('Could not add “new.png”. The file may be damaged.');
  await expect(pictures(page)).toHaveAttribute('href', href as string);
});

test('the storage is full: the file is not blamed', async ({ page }) => {
  await open(page);
  // From here on this browser's database takes no more files.
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await handOver(page, 'drop', [good('photo.png')]);
  await expect(toast(page)).toHaveText(
    'Could not save “photo.png”. The storage may be full or out of reach.',
  );
  await expect(pictures(page)).toHaveCount(0);
});

test('a page where pictures cannot be processed', async ({ page }) => {
  await page.route('/', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), 'content-security-policy': POLICY },
    });
  });
  await open(page);
  await handOver(page, 'drop', [good()]);
  await expect(toast(page)).toHaveText('Pictures can’t be added on this page.');
});

test('the Library: an icon with nothing to show, and a source that cannot be reached', async ({
  page,
}) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await openLibrary(page);
  await canvas(page).evaluate((el: DevellaCanvas) => {
    el.editor?.registerIconPack({
      prefix: 'hollow',
      icons: { hollow: { body: '<script>1</script>' } },
    });
    el.editor?.registerIconSource({
      id: 'far',
      label: 'Far away',
      search: async () => [{ id: '1', name: 'comet' }],
      load: () => Promise.reject(new Error('offline')),
    });
  });
  await tiles(page)
    .and(page.getByRole('button', { name: 'house' }))
    .click();
  await expect(pictures(page)).toHaveCount(1);
  await expect(toast(page)).toBeEmpty();

  await tiles(page)
    .and(page.getByRole('button', { name: 'hollow' }))
    .click();
  await expect(toast(page)).toHaveText('Could not add “hollow.svg”. It has nothing to show.');

  await panel(page).getByRole('searchbox').fill('comet');
  await panel(page).getByRole('button', { name: 'Search Far away' }).click();
  await tiles(page)
    .and(page.getByRole('button', { name: 'comet' }))
    .click();
  await expect(toast(page)).toHaveText('Far away could not be reached.');
  await expect(pictures(page)).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('on a phone the whole message can be read', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page);
  await handOver(page, 'drop', [pdf('Screenshot 2026-12-27 at 10.59.09 on the laptop.pdf')]);
  await expect(toast(page)).toHaveText(
    'Could not add “Screenshot 2026-12-27…laptop.pdf”. Use PNG, JPEG, WebP, GIF or SVG.',
  );
  const box = await toast(page).evaluate(async (el) => {
    // Until its first frame, WebKit puts the message where it is without the animation's transform.
    await Promise.all(el.getAnimations().map((animation) => animation.finished));
    const { left, right, bottom } = el.getBoundingClientRect();
    const cut = el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight;
    return { left, right, bottom, cut };
  });
  expect(box.cut).toBe(false);
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(360);
  // It grows upwards, clear of the zoom bar.
  const zoom = await canvas(page).locator('.devella-zoom').boundingBox();
  expect(box.bottom).toBeLessThanOrEqual(zoom?.y ?? 0);
});

test('with the UI turned off nothing shows; the event tells the host', async ({ page }) => {
  await open(page);
  const told = await canvas(page).evaluate(async (el: DevellaCanvas) => {
    // A second editor, as a host without the built-in UI makes it.
    const bare = document.createElement('devella-canvas') as DevellaCanvas;
    bare.toolbar = false;
    bare.style.cssText = 'position: fixed; inset: 0; z-index: 9';
    el.after(bare);
    const event = new Promise((resolve) => bare.editor?.on('imageproblem', resolve));
    const data = new DataTransfer();
    data.items.add(new File(['%PDF'], 'notes.pdf', { type: 'application/pdf' }));
    const drop = new Event('drop', { bubbles: true, cancelable: true, composed: true });
    Object.assign(drop, { clientX: 100, clientY: 100 });
    Object.defineProperty(drop, 'dataTransfer', { value: data });
    bare.shadowRoot?.querySelector('svg.devella-canvas')?.dispatchEvent(drop);
    return {
      event: await event,
      toasts: bare.shadowRoot?.querySelectorAll('.devella-toast').length,
    };
  });
  expect(told).toEqual({
    event: { files: [{ name: 'notes.pdf', problem: 'format' }] },
    toasts: 0,
  });
});
