import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// The playground's <devella-canvas> has autosave="playground".
const KEY = 'playground';

const example = JSON.parse(
  readFileSync(new URL('../packages/core/test/fixtures/example-v2.json', import.meta.url), 'utf8'),
);

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');

/** Collects autosave events from page load on; they do not bubble, so listen while capturing. */
async function recordAutosaveEvents(page: Page) {
  await page.addInitScript(() => {
    const seen: { type: string; title?: string; step?: string; error?: string }[] = [];
    (window as unknown as { autosaveEvents: typeof seen }).autosaveEvents = seen;
    for (const type of ['devella-restore', 'devella-save', 'devella-autosave-error']) {
      window.addEventListener(
        type,
        (e) => {
          const d = (e as CustomEvent).detail;
          seen.push({
            type,
            title: d.document?.title,
            step: d.step,
            error: d.error ? String(d.error.name) : undefined,
          });
        },
        true,
      );
    }
  });
}

const autosaveEvents = (page: Page) =>
  page.evaluate(() => (window as unknown as { autosaveEvents: unknown[] }).autosaveEvents);

/** Reads or writes the autosave database directly, as another tab or an old build would. */
function idb(page: Page, op: 'get' | 'put', key: string, value?: unknown) {
  return page.evaluate(
    ([op, key, value]) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('devella-autosave', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('documents');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction('documents', op === 'get' ? 'readonly' : 'readwrite');
          const store = tx.objectStore('documents');
          const request = op === 'get' ? store.get(key as string) : store.put(value, key as string);
          tx.oncomplete = () => {
            db.close();
            resolve(op === 'get' ? request.result : undefined);
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    [op, key, value] as const,
  );
}

test.beforeEach(async ({ page }) => {
  await recordAutosaveEvents(page);
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
});

test('an edited document and its viewport come back after a reload', async ({ page }) => {
  const saved = await canvas(page).evaluate(async (el: DevellaCanvas, doc) => {
    const written = new Promise<void>((resolve) => {
      el.addEventListener('devella-save', (e) => {
        if (e.detail.document.title === 'Autosaved') resolve();
      });
    });
    el.load({ ...doc, title: 'Autosaved', viewport: { x: 40, y: 10, zoom: 2 } });
    await written;
    return JSON.stringify(el.getDocument());
  }, example);

  await page.reload();
  await expect(svg(page)).toHaveCount(1);
  await expect
    .poll(() => canvas(page).evaluate((el: DevellaCanvas) => el.document?.title))
    .toBe('Autosaved');

  expect(await canvas(page).evaluate((el: DevellaCanvas) => JSON.stringify(el.getDocument()))).toBe(
    saved,
  );
  await expect(svg(page).locator('[data-layer="world"]')).toHaveAttribute(
    'transform',
    'translate(40 10) scale(2)',
  );
  await expect(svg(page).locator('[data-id]')).toHaveCount(example.elements.length);
  // Restored, and not written back just for having been restored.
  await page.waitForTimeout(400);
  expect(await autosaveEvents(page)).toEqual([{ type: 'devella-restore', title: 'Autosaved' }]);
});

test('a burst of changes is saved once, with the latest document', async ({ page }) => {
  await canvas(page).evaluate(async (el: DevellaCanvas, doc) => {
    const written = new Promise<void>((resolve) => {
      el.addEventListener('devella-save', (e) => {
        if (e.detail.document.title === 'Third') resolve();
      });
    });
    for (const title of ['First', 'Second', 'Third']) el.load({ ...doc, title });
    await written;
  }, example);
  const record = (await idb(page, 'get', KEY)) as { document: { title: string } };
  expect(record.document.title).toBe('Third');
  expect(await autosaveEvents(page)).toEqual([{ type: 'devella-save', title: 'Third' }]);
});

test('a document the host sets is not replaced by the stored one', async ({ page }) => {
  await idb(page, 'put', KEY, { document: { ...example, title: 'Stored' }, savedAt: 1 });

  const titles = await page.evaluate(async (doc) => {
    const host = document.createElement('devella-canvas');
    host.autosave = 'playground';
    host.document = { ...doc, title: 'From host' };
    // A second element on the same key, with no document of its own, shows the stored one;
    // once it has, the host's element has had the same chance to read storage.
    const plain = document.createElement('devella-canvas');
    plain.autosave = 'playground';
    const restored = new Promise<string>((resolve) =>
      plain.addEventListener('devella-restore', (e) => resolve(e.detail.document.title)),
    );
    document.body.append(host, plain);
    return { plain: await restored, host: host.document?.title };
  }, example);

  expect(titles).toEqual({ plain: 'Stored', host: 'From host' });
});

test('a corrupt stored record leaves the page working and is kept aside', async ({ page }) => {
  const bad = { document: { ...example, title: 'Broken', schemaVersion: 99 }, savedAt: 1 };
  await idb(page, 'put', KEY, bad);

  await page.reload();
  await expect(svg(page)).toHaveCount(1);
  await expect
    .poll(() => autosaveEvents(page))
    .toEqual([{ type: 'devella-autosave-error', step: 'restore', error: 'DocumentError' }]);

  // The default empty document is shown, and the bad record was copied before anything replaced it.
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.document?.elements.length)).toBe(0);
  await expect(svg(page).locator('[data-id]')).toHaveCount(0);
  expect(await idb(page, 'get', `${KEY}:corrupt`)).toEqual(bad);

  // Editing works and saves over the bad record.
  await canvas(page).evaluate(async (el: DevellaCanvas, doc) => {
    const written = new Promise((resolve) => el.addEventListener('devella-save', resolve));
    el.load({ ...doc, title: 'Fixed' });
    await written;
  }, example);
  const record = (await idb(page, 'get', KEY)) as { document: { title: string } };
  expect(record.document.title).toBe('Fixed');
});
