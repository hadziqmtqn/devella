// `.devella` files into and out of a store on the app's own server (#345), which may be slow or
// down: the editor waits for the file, which can be given up, and the user is told how it went.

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

/** The left canvas has half of it, and room for the document's name. */
const WIDE = { width: 2800, height: 800 };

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

/** The left canvas in the middle of opening a file with one picture, which the server holds back. */
async function opening(page: Page) {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  const file = await archiveOf(page, 'left');
  await add(page, 'left', 'ws2');
  server.hold();
  await openArchive(page, file);
  await expect.poll(() => server.waiting).toBe(1);
  const card = el(page, 'left').getByRole('dialog', { name: 'Opening notes.devella…' });
  await expect(card).toBeVisible();
  return { file, card };
}

test('the editor cannot be used while a .devella file is being stored', async ({ page }) => {
  const { card } = await opening(page);
  await expect(card).toBeFocused();
  const canvas = el(page, 'left').locator('svg.devella-canvas');
  const text = el(page, 'left').locator('[data-tool="text"]');

  // Not by the keyboard: shortcuts, Tab, a paste, or the host that hands it the focus.
  await page.keyboard.press('t');
  await expect(text).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('ControlOrMeta+f');
  await expect(el(page, 'left').getByRole('search')).toBeHidden();
  await card.evaluate((node) => {
    const data = new DataTransfer();
    data.setData('text/plain', 'pasted');
    const init = { bubbles: true, cancelable: true, composed: true, clipboardData: data };
    node.dispatchEvent(new ClipboardEvent('paste', init));
  });
  for (const _ of [1, 2]) {
    await page.keyboard.press('Tab');
    await expect(card.getByRole('button', { name: 'Cancel' })).toBeFocused();
  }
  await el(page, 'left').evaluate((node: DevellaCanvas) => node.editor?.focus());
  await expect(card).toBeFocused();
  await expect(canvas).not.toBeFocused();

  // Nor by the mouse, and a press beside the card does not take the focus out of it.
  await page.mouse.dblclick(120, 200);
  const box = await text.boundingBox();
  if (!box) throw new Error('no toolbar');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(text).toHaveAttribute('aria-pressed', 'false');
  await expect(card).toBeFocused();
  expect((await documentOf(page, 'left')).elements).toEqual([]);

  server.answer();
  await expect(toast(page, 'left')).toContainText('Opened notes.devella');
  await expect(card).toHaveCount(0);
  await expect(pictures(page, 'left')).toHaveCount(1);
  await expect(canvas).toBeFocused();
  await page.keyboard.press('t');
  await expect(text).toHaveAttribute('aria-pressed', 'true');
});

for (const how of ['Cancel', 'Esc'] as const) {
  test(`${how} gives up opening a .devella file at once, whatever the server does`, async ({
    page,
  }) => {
    const { file, card } = await opening(page);
    if (how === 'Esc') await page.keyboard.press('Escape');
    else await card.getByRole('button', { name: 'Cancel' }).click();
    await expect(card).toHaveCount(0);
    await expect(el(page, 'left').locator('svg.devella-canvas')).toBeFocused();
    const answered = page.waitForResponse((response) => response.url().includes('/ws2/'));
    server.answer();
    await (await answered).finished();
    await page.waitForTimeout(200);
    await expect(toast(page, 'left')).toBeHidden();
    expect((await documentOf(page, 'left')).elements).toEqual([]);

    await openArchive(page, file);
    await expect(pictures(page, 'left')).toHaveCount(1);
  });
}

test('a file the host opens covers the editor too, and ends what was being typed there', async ({
  page,
}) => {
  await page.setViewportSize(WIDE);
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  const file = (await archiveOf(page, 'left')).buffer.toString('base64');
  await add(page, 'left', 'ws2');
  await el(page, 'left').locator('.devella-brand-title').dblclick();
  await el(page, 'left').locator('.devella-brand-field').fill('Budget');
  server.hold();
  const result = el(page, 'left').evaluate(async (node: DevellaCanvas, base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return node.editor?.importArchive(new Blob([bytes]));
  }, file);
  const card = el(page, 'left').getByRole('dialog', { name: 'Opening a .devella file…' });
  await expect(card).toBeFocused();
  await expect(el(page, 'left').locator('.devella-brand-field')).toHaveCount(0);
  expect((await documentOf(page, 'left')).title).toBe('Budget');
  await expect.poll(() => server.waiting).toBe(1);
  server.answer();
  // The name was typed before: it does not keep the file from opening, nor end up on it.
  expect(await result).toMatchObject({ ok: true });
  expect((await documentOf(page, 'left')).title).toBe('Pictures');
});

test('text being typed on the canvas is kept when the host opens a file, and Cancel leaves it', async ({
  page,
}) => {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  const file = (await archiveOf(page, 'left')).buffer.toString('base64');
  await add(page, 'left', 'ws2');
  await page.mouse.dblclick(200, 300);
  await page.keyboard.type('Groceries');
  server.hold();
  const result = el(page, 'left').evaluate(async (node: DevellaCanvas, base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return node.editor?.importArchive(new File([bytes], 'trip.devella'));
  }, file);
  const card = el(page, 'left').getByRole('dialog');
  await expect(card).toHaveCount(1);
  await expect(card).toBeFocused();
  await expect.poll(() => server.waiting).toBe(1);
  await page.keyboard.press('Escape');
  expect(await result).toMatchObject({ ok: false, problem: 'cancelled' });
  await expect(card).toHaveCount(0);
  expect(JSON.stringify((await documentOf(page, 'left')).elements)).toContain('Groceries');
  server.answer();
});

test('it does not take the focus from a field of the page', async ({ page }) => {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  const file = (await archiveOf(page, 'left')).buffer.toString('base64');
  await add(page, 'left', 'ws2');
  server.hold();
  const result = el(page, 'left').evaluate(async (node: DevellaCanvas, base64) => {
    const field = document.createElement('input');
    field.id = 'chat';
    field.style.cssText = 'position: fixed; right: 0; top: 0';
    document.body.append(field);
    field.focus();
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return node.editor?.importArchive(new File([bytes], 'trip.devella'));
  }, file);
  await expect(
    el(page, 'left').getByRole('dialog', { name: 'Opening trip.devella…' }),
  ).toBeVisible();
  await page.keyboard.type('hello');
  await expect.poll(() => server.waiting).toBe(1);
  server.answer();
  expect(await result).toMatchObject({ ok: true });
  await expect(page.locator('#chat')).toBeFocused();
  await expect(page.locator('#chat')).toHaveValue('hello');
});

test('a name being typed is not given to another note the host shows', async ({ page }) => {
  await page.setViewportSize(WIDE);
  await add(page, 'left', 'ws1');
  const other = { ...(await documentOf(page, 'left')), id: 'other', title: 'Other' };
  await el(page, 'left').locator('.devella-brand-title').dblclick();
  await el(page, 'left').locator('.devella-brand-field').fill('Budget');
  await el(page, 'left').evaluate((node: DevellaCanvas, doc) => {
    node.document = doc;
  }, other);
  await page.keyboard.press('Enter');
  await expect(el(page, 'left').locator('.devella-brand-field')).toHaveCount(0);
  expect((await documentOf(page, 'left')).title).toBe('Other');
});

test('a note saved without its pictures says so', async ({ page }) => {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  const doc = await documentOf(page, 'left');
  server.down = true;
  await add(page, 'left', 'ws1', doc);
  await page.mouse.click(150, 300, { button: 'right' });
  const download = page.waitForEvent('download');
  await el(page, 'left').getByRole('menuitem', { name: 'Save as .devella file' }).click();
  await download;
  await expect(toast(page, 'left')).toContainText(
    'pictures.devella saved without 1 picture that could not be loaded.',
  );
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
