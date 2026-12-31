// While a `.devella` file is being opened, its pictures go to the store, which may be slow (#345).
// A card covers the editor until then: nothing behind it can be used, and Cancel or Esc gives it up.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import {
  add,
  archiveOf,
  documentOf,
  drop,
  el,
  inBrowser,
  openArchive,
  openAsHost,
  openPage,
  pictures,
  type Server,
  toast,
  WIDE,
} from './host-assets-helpers';

let server: Server;
let errors: string[];

test.beforeEach(async ({ page }) => {
  ({ server, errors } = await openPage(page));
});

test.afterEach(() => expect(errors).toEqual([]));

/** A file with one picture, and the left canvas empty again, its server holding uploads back. */
async function ready(page: Page) {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  const file = await archiveOf(page, 'left');
  await add(page, 'left', 'ws2');
  server.hold();
  return file;
}

const cardOf = (page: Page, name: string) =>
  el(page, 'left').getByRole('dialog', { name: `Opening ${name}…` });

/** The left canvas in the middle of opening that file from its menu. */
async function opening(page: Page) {
  const file = await ready(page);
  await openArchive(page, file);
  await expect.poll(() => server.waiting).toBe(1);
  const card = cardOf(page, 'notes.devella');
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

test('a picture still being stored does not hold up a .devella file, nor end up in it', async ({
  page,
}) => {
  await add(page, 'left', 'ws1');
  const file = await archiveOf(page, 'left');
  server.hold();
  await drop(page, 'left', '#e5484d');
  await expect.poll(() => server.waiting).toBe(1);
  await openArchive(page, file);
  await expect(toast(page, 'left')).toContainText('Opened notes.devella');
  await expect(cardOf(page, 'notes.devella')).toHaveCount(0);
  expect(server.waiting).toBe(1);
  const answered = page.waitForResponse((response) => response.url().includes('/ws1/'));
  server.answer();
  await (await answered).finished();
  await page.waitForTimeout(200);
  expect(await documentOf(page, 'left')).toMatchObject({ elements: [], title: 'Pictures' });
  await expect(pictures(page, 'left')).toHaveCount(0);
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
  const file = await ready(page);
  await el(page, 'left').locator('.devella-brand-title').dblclick();
  await el(page, 'left').locator('.devella-brand-field').fill('Budget');
  const result = openAsHost(page, file);
  const card = cardOf(page, 'a .devella file');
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
  const file = await ready(page);
  await page.mouse.dblclick(200, 300);
  await page.keyboard.type('Groceries');
  const result = openAsHost(page, file, 'trip.devella');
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
  const file = await ready(page);
  await page.evaluate(() => {
    const field = document.createElement('input');
    field.id = 'chat';
    field.style.cssText = 'position: fixed; right: 0; top: 0';
    document.body.append(field);
    field.focus();
  });
  const result = openAsHost(page, file, 'trip.devella');
  await expect(cardOf(page, 'trip.devella')).toBeVisible();
  await page.keyboard.type('hello');
  await expect.poll(() => server.waiting).toBe(1);
  server.answer();
  expect(await result).toMatchObject({ ok: true });
  await expect(page.locator('#chat')).toBeFocused();
  await expect(page.locator('#chat')).toHaveValue('hello');
});

const OPEN = {
  'the canvas background': [/^Canvas background/, '.devella-bg'],
  'the More menu': [/^More/, '.devella-more'],
  'the Insert menu': [/^Insert/, '.devella-tool-menu'],
} as const;

for (const [what, [button, part]] of Object.entries(OPEN)) {
  test(`the card covers ${what} left open, and gets the first Esc`, async ({ page }) => {
    const file = await ready(page);
    await el(page, 'left').getByRole('button', { name: button }).click();
    const left = el(page, 'left').locator(part);
    await expect(left).toBeVisible();
    const result = openAsHost(page, file, 'trip.devella');
    await expect(cardOf(page, 'trip.devella')).toBeFocused();
    // Whatever can be pressed in it is behind the card.
    const reached = await left.evaluate((node) => {
      const root = node.getRootNode() as ShadowRoot;
      const buttons = [...node.querySelectorAll('button')].filter((b) => b.offsetParent);
      const covered = buttons.map((b) => {
        const { x, y, width, height } = b.getBoundingClientRect();
        const top = root.elementFromPoint(x + width / 2, y + height / 2);
        return !!top?.closest('.devella-opening');
      });
      return { count: covered.length, open: covered.filter((c) => !c).length };
    });
    expect(reached.count).toBeGreaterThan(1);
    expect(reached.open).toBe(0);
    await page.keyboard.press('Escape');
    expect(await result).toMatchObject({ ok: false, problem: 'cancelled' });
    server.answer();
  });
}

test('a dialog that was open has the focus again afterwards', async ({ page }) => {
  const file = await ready(page);
  await el(page, 'left').getByRole('button', { name: 'More', exact: true }).click();
  await el(page, 'left').getByRole('menuitem', { name: 'Keyboard shortcuts' }).click();
  const keys = el(page, 'left').getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(keys).toBeVisible();
  const result = openAsHost(page, file, 'trip.devella');
  await expect(cardOf(page, 'trip.devella')).toBeFocused();
  await page.keyboard.press('Escape');
  await result;
  await expect(keys).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(keys).toBeHidden();
  server.answer();
});

test("this browser keeps nothing of a file that was cancelled, and the pictures of one that's open", async ({
  page,
}) => {
  await add(page, 'left', null);
  for (const [i, color] of ['#e5484d', '#3b7fc4'].entries()) {
    await drop(page, 'left', color);
    await expect(pictures(page, 'left')).toHaveCount(i + 1);
  }
  const file = await archiveOf(page, 'left');
  // They go with the last document that shows them.
  await el(page, 'left').evaluate((node: DevellaCanvas) => {
    node.editor?.load({ ...node.editor.getDocument(), elements: [], assets: {} });
  });
  await expect.poll(() => inBrowser(page)).toEqual([]);

  // The database gets the second picture only when the test says so.
  await page.evaluate(() => {
    const { arrayBuffer } = Blob.prototype;
    let pictures = 0;
    Blob.prototype.arrayBuffer = async function () {
      if (this.type.startsWith('image/') && ++pictures === 2) {
        await new Promise<void>((resolve) => Object.assign(window, { release: resolve }));
      }
      return arrayBuffer.call(this);
    };
  });
  const result = openAsHost(page, file, 'trip.devella');
  await expect.poll(() => inBrowser(page)).toHaveLength(1);
  await cardOf(page, 'trip.devella').getByRole('button', { name: 'Cancel' }).click();
  expect(await result).toMatchObject({ problem: 'cancelled' });
  await page.evaluate(() => (window as unknown as { release(): void }).release());
  await expect.poll(() => inBrowser(page)).toEqual([]);

  expect(await openAsHost(page, file, 'trip.devella')).toMatchObject({ ok: true, missing: 0 });
  await expect(pictures(page, 'left')).toHaveCount(2);
  const { id } = await documentOf(page, 'left');
  await expect.poll(() => inBrowser(page, 'owners')).toEqual([{ owners: [id] }, { owners: [id] }]);
  expect(await inBrowser(page)).toHaveLength(2);
});

test('what a closed tab left of a file in this browser goes a day later', async ({ page }) => {
  await add(page, 'left', null);
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  const file = await archiveOf(page, 'left');
  await el(page, 'left').evaluate((node: DevellaCanvas) => {
    node.editor?.load({ ...node.editor.getDocument(), elements: [], assets: {} });
  });
  await expect.poll(() => inBrowser(page)).toEqual([]);

  /** Closes the tab in the middle of opening the file, `hours` ago, and comes back. */
  const leave = async (hours: number) => {
    await page.evaluate((hours) => {
      const now = Date.now() - hours * 3_600_000;
      Date.now = () => now;
      // The database has the picture, but says so to nobody.
      const { transaction } = IDBDatabase.prototype;
      IDBDatabase.prototype.transaction = function (...args) {
        const tx = transaction.apply(this, args);
        if (args[1] === 'readwrite') Object.defineProperty(tx, 'oncomplete', { set() {} });
        return tx;
      };
    }, hours);
    void openAsHost(page, file, 'trip.devella').catch(() => {});
    await expect.poll(() => inBrowser(page)).toHaveLength(1);
    await page.reload();
    await expect(page.locator('devella-canvas svg.devella-canvas')).toHaveCount(1);
    await page.evaluate(() => document.querySelector('devella-canvas')?.remove());
    await add(page, 'left', null);
  };
  await leave(25);
  await expect.poll(() => inBrowser(page)).toEqual([]);
  await leave(23);
  await page.waitForTimeout(500);
  expect(await inBrowser(page)).toHaveLength(1); // another tab may still be at it
});
