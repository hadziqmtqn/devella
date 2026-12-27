// Pictures on a page where the image worker cannot do its work (#317): its Content Security Policy
// does not let the worker start, or it has no HTTPS, so the worker cannot hash. An import fails each
// time it is tried, without blaming the file, and never holds up an export, which waits for imports.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');

// No `worker-src blob:`. Styles are inline in the editor's shadow root, pictures blob: and data:.
const POLICY =
  "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:";

// A text block on a free canvas: something to export.
const note = {
  schemaVersion: 2,
  id: 'doc_no_worker',
  title: 'No worker',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [
    {
      id: 'text-1',
      parentId: null,
      type: 'text',
      x: 200,
      y: 200,
      rotation: 0,
      z: 0,
      locked: false,
      text: 'Still here',
      style: { font: 'Patrick Hand', fontSize: 20, color: 'auto', align: 'left', lineHeight: 1.3 },
      width: 220,
      autoWidth: false,
    },
  ],
  assets: {},
};

/** Imports a new picture through the API; `hangs` when that has not ended after 10 s. */
const insert = (page: Page, name: string) =>
  canvas(page).evaluate(async (el: DevellaCanvas, fileName) => {
    const source = document.createElement('canvas');
    source.width = source.height = 20;
    source.getContext('2d')?.fillRect(0, 0, 20, 20);
    const blob = await new Promise<Blob | null>((resolve) => source.toBlob(resolve));
    const file = new File([blob as Blob], fileName, { type: 'image/png' });
    const late = new Promise<'hangs'>((resolve) => setTimeout(() => resolve('hangs'), 10_000));
    return Promise.race([el.editor?.insertImages([file]), late]);
  }, name);

/** Exports the canvas as PNG and gives the file's type; `hangs` as above. */
const exported = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => {
    const late = new Promise<'hangs'>((resolve) => setTimeout(() => resolve('hangs'), 10_000));
    const file = el.editor?.export({ scope: 'canvas' }).then((f) => f.size > 0 && f.type);
    return Promise.race([file, late]);
  });

/** Opens the playground at `url` with the note on its canvas. */
const open = async (page: Page, url: string) => {
  await page.goto(url);
  await expect(canvas(page).locator('svg.devella-canvas')).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, doc) => {
    el.document = doc;
  }, note);
};

/** Imports three pictures, one after the other, with an export after each. */
const importsFail = async (page: Page) => {
  for (const name of ['first.png', 'second.png', 'third.png']) {
    expect(await insert(page, name)).toEqual({
      ids: [],
      failed: [{ name, problem: 'no-processor' }],
      skipped: 0,
    });
    expect(await exported(page)).toBe('image/png');
  }
  const elements = await canvas(page).evaluate((el: DevellaCanvas) => el.getDocument()?.elements);
  expect(elements).toHaveLength(1);
};

test('where no worker may start, every import fails and exports go on working', async ({
  page,
}) => {
  await page.route('/', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), 'content-security-policy': POLICY },
    });
  });
  await open(page, '/');
  await importsFail(page);
});

test('without HTTPS, every import fails and exports go on working', async ({ page, baseURL }) => {
  // The dev server under an address that is not localhost, which browsers do not count as secure.
  // One kept for documentation, not a made-up name: Firefox looks a name up before the route.
  const site = 'http://192.0.2.1';
  await page.route(`${site}/**`, async (route) => {
    const path = route.request().url().slice(site.length);
    await route.fulfill({ response: await route.fetch({ url: `${baseURL}${path}` }) });
  });
  await open(page, `${site}/`);
  expect(await page.evaluate(() => isSecureContext)).toBe(false);
  await importsFail(page);
});
