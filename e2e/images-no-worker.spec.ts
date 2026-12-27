// Pictures on a page whose Content Security Policy does not let the image worker start (#317):
// an import fails each time it is tried, and never holds up an export, which waits for imports.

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

test.beforeEach(async ({ page }) => {
  await page.route('/', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), 'content-security-policy': POLICY },
    });
  });
  await page.goto('/');
  await expect(canvas(page).locator('svg.devella-canvas')).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, doc) => {
    el.document = doc;
  }, note);
});

test('without its worker, every import fails and exports go on working', async ({ page }) => {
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
});
