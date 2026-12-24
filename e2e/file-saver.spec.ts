// A host that saves files itself (the `fileSaver` option, #298), as an app does whose web view
// ignores downloads (Obsidian on Android). The export dialog and Save as .devella file hand it the
// file, and say that the file is saved only once the host is done.

import { type Download, expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const dialog = (page: Page) => canvas(page).locator('.devella-export');
const go = (page: Page) => dialog(page).locator('.devella-export-go');
const status = (page: Page) => dialog(page).locator('.devella-export-status');
const toast = (page: Page) => canvas(page).locator('.devella-toast');

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47];
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];

/** The host in the page: the files it was handed, and how the test ends the save under way. */
interface Host {
  files: { name: string; type: string; magic: number[] }[];
  saved(): void;
  failed(): void;
}
type HostWindow = Window & { host: Host };

const received = (page: Page) => page.evaluate(() => (window as unknown as HostWindow).host.files);
const finish = (page: Page, how: 'saved' | 'failed') =>
  page.evaluate((end) => (window as unknown as HostWindow).host[end](), how);

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas) => {
    el.document = {
      schemaVersion: 2,
      id: 'doc_saver',
      title: 'Project Plan',
      layout: { mode: 'free', notebookGap: 48 },
      viewport: { x: 40, y: 80, zoom: 1 },
      canvas: { color: null, template: 'blank' },
      sheets: [
        {
          id: 'p1',
          name: 'Page 1',
          x: 0,
          y: 0,
          width: 400,
          height: 300,
          paper: { color: '#fffdf9', template: 'lined', spacing: 32, lineColor: '#d8d4e8' },
          order: 0,
        },
      ],
      elements: [],
      assets: {},
    };
    const host: Host = { files: [], saved: () => {}, failed: () => {} };
    (window as unknown as HostWindow).host = host;
    // Set with the element on the page already.
    el.fileSaver = async (file) => {
      const magic = [...new Uint8Array(await file.arrayBuffer()).subarray(0, 4)];
      await new Promise<void>((resolve, reject) => {
        host.saved = resolve;
        host.failed = () => reject(new Error('disk full'));
        host.files.push({ name: file.name, type: file.type, magic });
      });
    };
  });
});

async function openDialog(page: Page) {
  await canvas(page).locator('.devella-export-button').click();
  await expect(dialog(page)).toBeVisible();
}

async function saveArchive(page: Page) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.click(box.x + 600, box.y + 500, { button: 'right' });
  await canvas(page).getByRole('menuitem', { name: 'Save as .devella file' }).click();
}

test('the export goes to the host, and the dialog closes once it is saved', async ({ page }) => {
  const downloads: Download[] = [];
  page.on('download', (download) => downloads.push(download));

  await openDialog(page);
  await go(page).click();
  await expect.poll(() => received(page)).toHaveLength(1);
  expect(await received(page)).toEqual([
    { name: 'project-plan-page-1.png', type: 'image/png', magic: PNG_MAGIC },
  ]);
  // The host is still at it.
  await expect(dialog(page)).toBeVisible();
  await expect(go(page)).toBeDisabled();
  await finish(page, 'saved');
  await expect(dialog(page)).toBeHidden();
  await expect(svg(page)).toBeFocused();

  // Without the host, the browser downloads the next one, the first download there is.
  await canvas(page).evaluate((el: DevellaCanvas) => {
    el.fileSaver = null;
  });
  await openDialog(page);
  const download = page.waitForEvent('download');
  await go(page).click();
  expect((await download).suggestedFilename()).toBe('project-plan-page-1.png');
  await expect(dialog(page)).toBeHidden();
  expect(downloads).toHaveLength(1);
  expect(await received(page)).toHaveLength(1);
});

test('when the host fails, the dialog stays open, says so and can try again', async ({ page }) => {
  await openDialog(page);
  await go(page).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => received(page)).toHaveLength(1);
  await finish(page, 'failed');
  await expect(status(page)).toHaveText('Export failed. Try a lower quality.');
  await expect(dialog(page)).toBeVisible();

  // The keyboard is still in the dialog.
  await page.keyboard.press('Enter');
  await expect.poll(() => received(page)).toHaveLength(2);
  await expect(status(page)).toBeEmpty();
  await finish(page, 'failed');
  await expect(status(page)).toHaveText('Export failed. Try a lower quality.');

  // Closed before the host is done: a message says that it failed.
  await page.keyboard.press('Enter');
  await expect.poll(() => received(page)).toHaveLength(3);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  await expect(toast(page)).toBeEmpty();
  await finish(page, 'failed');
  await expect(toast(page)).toHaveText('Export failed. Try a lower quality.');

  // The same with the dialog open again: the message is in front of it.
  await openDialog(page);
  await go(page).click();
  await expect.poll(() => received(page)).toHaveLength(4);
  await page.keyboard.press('Escape');
  await openDialog(page);
  await expect(toast(page)).toBeEmpty();
  await finish(page, 'failed');
  await expect
    .poll(() =>
      toast(page).evaluate((el) => {
        el.style.pointerEvents = 'auto';
        const { left, top, width, height } = el.getBoundingClientRect();
        const root = el.getRootNode() as ShadowRoot;
        const inFront = root.elementFromPoint(left + width / 2, top + height / 2) === el;
        return inFront && el.textContent;
      }),
    )
    .toBe('Export failed. Try a lower quality.');
  await expect(dialog(page)).toBeVisible();
  await expect(status(page)).toBeEmpty();
});

test('the canvas gets the focus back, but not from a field elsewhere on the page', async ({
  page,
}) => {
  // The editor in a slot of a host's pane that can have the focus, next to a field of the host's.
  await canvas(page).evaluate((el) => {
    const pane = document.createElement('div');
    pane.style.height = '100%';
    pane.attachShadow({ mode: 'open' }).innerHTML =
      '<div id="pane" tabindex="-1" style="height: 100%"><slot></slot></div>';
    const field = document.createElement('input');
    field.id = 'search';
    field.style.cssText = 'position: fixed; left: 8px; bottom: 8px; z-index: 10';
    el.replaceWith(pane);
    pane.append(el, field);
  });
  await openDialog(page);
  await go(page).click();
  await expect.poll(() => received(page)).toHaveLength(1);
  await page.locator('#search').click();
  await page.keyboard.type('to');
  await finish(page, 'saved');
  await expect(dialog(page)).toBeHidden();
  await page.keyboard.type('fu');
  await expect(page.locator('#search')).toHaveValue('tofu');

  // A click in the dialog, beside its buttons, puts the focus on the pane.
  await openDialog(page);
  await go(page).click();
  await expect.poll(() => received(page)).toHaveLength(2);
  await dialog(page).locator('h2').click();
  await expect(page.locator('#pane')).toBeFocused();
  await finish(page, 'saved');
  await expect(dialog(page)).toBeHidden();
  await expect(svg(page)).toBeFocused();
});

test('a save that fails while the user is reading is told too', async ({ page }) => {
  await openDialog(page);
  await go(page).click();
  await expect.poll(() => received(page)).toHaveLength(1);
  await page.keyboard.press('Escape');
  await canvas(page).locator('.devella-read-open').click();
  await expect(canvas(page).locator('.devella-read')).toBeVisible();
  await finish(page, 'failed');
  await expect(toast(page).filter({ hasText: 'Export failed.' })).toBeVisible();
});

test('Save as .devella file waits for the host too', async ({ page }) => {
  await saveArchive(page);
  await expect.poll(() => received(page)).toHaveLength(1);
  expect(await received(page)).toEqual([
    { name: 'project-plan.devella', type: 'application/zip', magic: ZIP_MAGIC },
  ]);
  await expect(toast(page)).toBeEmpty();
  await finish(page, 'saved');
  await expect(toast(page)).toHaveText('project-plan.devella saved');

  await saveArchive(page);
  await expect.poll(() => received(page)).toHaveLength(2);
  await finish(page, 'failed');
  await expect(toast(page)).toHaveText('Could not save the .devella file');
});
