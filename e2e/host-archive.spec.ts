// `.devella` files into and out of a store on the app's own server (#345), which may be slow or
// down: what the user does meanwhile stays, and they are told how it went.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import {
  add,
  documentOf,
  drop,
  el,
  openPage,
  pictures,
  placeholder,
  type Server,
  toast,
} from './host-assets-helpers';

let server: Server;
let errors: string[];

test.beforeEach(async ({ page }) => {
  ({ server, errors } = await openPage(page));
});

test.afterEach(() => expect(errors).toEqual([]));

test('a .devella file goes from one slow store to another', async ({ page }) => {
  await add(page, 'left', 'ws1');
  await add(page, 'right', 'ws2');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  // A canvas that has to ask for the file first.
  await add(page, 'left', 'ws1', await documentOf(page, 'left'));
  server.hold();
  const moving = page.evaluate(async () => {
    const at = (id: string) => (document.getElementById(id) as DevellaCanvas).editor;
    const file = await at('left')?.exportArchive();
    return file && at('right')?.importArchive(file);
  });
  // First the file is asked for, then sent to where it goes.
  await expect.poll(() => server.waiting).toBe(1);
  server.answer();
  expect(await moving).toEqual({ ok: true, missing: 0, notStored: 0 });
  await expect(pictures(page, 'right')).toHaveCount(1);
  expect([...server.files.keys()].map((key) => key.split('/')[0])).toEqual(['ws1', 'ws2']);
});

/** The document of canvas `id` as a `.devella` file for the file picker. */
async function archiveOf(page: Page, id: string) {
  const base64 = await el(page, id).evaluate(async (node: DevellaCanvas) => {
    const file = await node.editor?.exportArchive();
    const bytes = new Uint8Array((await file?.arrayBuffer()) ?? new ArrayBuffer(0));
    return btoa(String.fromCharCode(...bytes));
  });
  const buffer = Buffer.from(base64, 'base64');
  return { name: 'notes.devella', mimeType: 'application/zip', buffer };
}

/** Opens `file` from the context menu of the left canvas, which is empty: nothing is asked first. */
async function openArchive(page: Page, file: Awaited<ReturnType<typeof archiveOf>>) {
  await page.mouse.click(150, 300, { button: 'right' });
  const chooser = page.waitForEvent('filechooser');
  await el(page, 'left').getByRole('menuitem', { name: 'Open .devella file…' }).click();
  await (await chooser).setFiles(file);
}

test('a note saved from a slow store has its own name, also when another one is shown meanwhile', async ({
  page,
}) => {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  const trip = { ...(await documentOf(page, 'left')), title: 'Trip' };
  server.hold();
  await add(page, 'left', 'ws1', trip);
  await page.mouse.click(150, 300, { button: 'right' });
  const download = page.waitForEvent('download');
  await el(page, 'left').getByRole('menuitem', { name: 'Save as .devella file' }).click();
  await expect.poll(() => server.waiting).toBe(1);
  await el(page, 'left').evaluate(
    (node: DevellaCanvas, doc) => {
      node.document = doc;
    },
    { ...trip, id: 'budget', title: 'Budget', elements: [], assets: {} },
  );
  server.answer();
  expect((await download).suggestedFilename()).toBe('trip.devella');
  await expect(toast(page, 'left')).toContainText('trip.devella');
});

test('a canvas that goes while a .devella file is being stored leaves no error', async ({
  page,
}) => {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  const file = await archiveOf(page, 'left');
  await add(page, 'left', 'ws2');
  server.hold();
  await openArchive(page, file);
  await expect.poll(() => server.waiting).toBe(1);
  await el(page, 'left').evaluate((node) => node.remove());
  const answered = page.waitForResponse((response) => response.url().includes('/ws2/'));
  server.answer();
  await (await answered).finished();
  // An error would come a few turns after the answer.
  await page.waitForTimeout(200);
});

test('what the user writes while a .devella file is being stored stays', async ({ page }) => {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  const file = await archiveOf(page, 'left');
  await add(page, 'left', 'ws2');
  server.hold();
  await openArchive(page, file);
  await expect.poll(() => server.waiting).toBe(1);

  // Still typing when the file is ready.
  await el(page, 'left').locator('svg.devella-canvas').focus();
  await page.keyboard.press('t');
  await page.mouse.click(200, 200);
  await page.keyboard.type('Shop');
  server.answer();
  await expect(toast(page, 'left')).toContainText('notes.devella was not opened');
  await page.keyboard.type('ping');
  await page.keyboard.press('Escape');
  const { elements } = await documentOf(page, 'left');
  expect(elements).toMatchObject([{ type: 'text', text: 'Shopping' }]);
});

test('a stroke being drawn when a .devella file is ready is finished, and stays', async ({
  page,
}) => {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  const file = await archiveOf(page, 'left');
  await add(page, 'left', 'ws2');
  server.hold();
  await openArchive(page, file);
  await expect.poll(() => server.waiting).toBe(1);

  await el(page, 'left').locator('svg.devella-canvas').focus();
  await page.keyboard.press('p');
  await page.mouse.move(150, 300);
  await page.mouse.down();
  await page.mouse.move(200, 320, { steps: 4 });
  server.answer();
  await expect.poll(() => server.files.size).toBe(2);
  await page.waitForTimeout(300);
  await expect(toast(page, 'left')).toBeHidden();
  await page.mouse.move(260, 300, { steps: 4 });
  await page.mouse.up();
  await expect(toast(page, 'left')).toContainText('notes.devella was not opened');
  const { elements } = await documentOf(page, 'left');
  expect(elements).toMatchObject([{ type: 'stroke' }]);
});

test('a .devella file whose pictures the server does not take says so', async ({ page }) => {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  const file = await archiveOf(page, 'left');
  await add(page, 'left', 'ws2');
  server.down = true;
  await openArchive(page, file);
  await expect(toast(page, 'left')).toContainText('Opened. Could not save 1 picture.');
  await expect(placeholder(page, 'left', 'missing')).toHaveCount(1);

  // The server is back: opened again, the file is whole.
  server.down = false;
  await el(page, 'left').evaluate(async (node: DevellaCanvas, base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    await node.editor?.importArchive(new Blob([bytes]));
  }, file.buffer.toString('base64'));
  await expect(pictures(page, 'left')).toHaveCount(1);
});

test('the message counts all pictures that are missing, and those that could not be saved', async ({
  page,
}) => {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  // A second picture, whose file the server has lost: it is not in the .devella file.
  const doc = await documentOf(page, 'left');
  const [picture] = doc.elements;
  const lost = 'f'.repeat(64);
  doc.elements.push({ ...picture, id: 'lost', assetId: lost, x: picture.x + 40 });
  doc.assets[lost] = { ...doc.assets[picture.assetId], id: lost, ref: `ws1/${lost}` };
  await add(page, 'left', 'ws1', doc);
  const file = await archiveOf(page, 'left');
  await add(page, 'left', 'ws2');
  server.down = true;
  await openArchive(page, file);
  await expect(toast(page, 'left')).toContainText(
    'Opened. 2 pictures are missing. Could not save 1 of them',
  );
  await expect(placeholder(page, 'left', 'missing')).toHaveCount(2);
});

test('a .devella file that fails to open because of an error says so, and the error is reported', async ({
  page,
}) => {
  await add(page, 'left', 'ws1');
  const file = await archiveOf(page, 'left');
  await el(page, 'left').evaluate((node: DevellaCanvas) => {
    const { editor } = node;
    if (!editor) throw new Error('no editor');
    editor.importArchive = async () => {
      throw new Error('a bug');
    };
  });
  await openArchive(page, file);
  await expect(toast(page, 'left')).toContainText('Could not open notes.devella');
  // WebKit puts "Error: " in front.
  await expect.poll(() => errors).toEqual([expect.stringContaining('a bug')]);
  errors.length = 0;
});
