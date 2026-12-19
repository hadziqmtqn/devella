// Delete page from where people look for it (#249): the page's name above it and its row in the
// Pages panel open the page menu with a right click, a long press or Shift + F10, as an empty spot
// on the page does. Deleting says in a toast how to undo it, and undo brings the page and its
// blocks back.

import { expect, type Locator, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const label = (page: Page, name: string) =>
  canvas(page).locator('.devella-page-label', { hasText: name });
const row = (page: Page, id: string) => canvas(page).locator(`.devella-page[data-page="${id}"]`);
const menus = (page: Page) => canvas(page).locator('.devella-ctx');
const item = (page: Page, name: string): Locator =>
  canvas(page).getByRole('menuitem', { name, exact: true });
const toast = (page: Page) => canvas(page).locator('.devella-toast');

const sheet = (id: string, order: number, x: number, name: string) => ({
  id,
  name,
  order,
  x,
  y: 0,
  width: 794,
  height: 1123,
  paper: { color: '#ffffff', template: 'blank', spacing: 32, lineColor: '#d8dde6' },
});

const note = {
  id: 'n1',
  type: 'shape',
  shape: 'rect',
  parentId: 's1',
  x: 100,
  y: 100,
  width: 200,
  height: 120,
  rotation: 0,
  z: 0,
  locked: false,
  stroke: '#2f6fd6',
  fill: null,
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto('/');
  const sheets = [sheet('s1', 0, 0, 'Weekly journal'), sheet('s2', 1, 900, 'Habits')];
  await canvas(page).evaluate(
    (el: DevellaCanvas, { sheets, note }) => {
      const editor = el.editor;
      if (!editor) throw new Error('no editor');
      editor.load({
        ...editor.getDocument(),
        layout: { mode: 'free', notebookGap: 48 },
        sheets: sheets as never,
        elements: [note as never],
      });
      editor.setViewport({ x: 150, y: 140, zoom: 0.4 });
    },
    { sheets, note },
  );
});

const doc = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => {
    const d = el.editor?.getDocument();
    return {
      sheets: d?.sheets.map((s) => s.id) ?? [],
      elements: d?.elements.map((e) => e.id) ?? [],
    };
  });

/** Deletes with the menu's item, then checks the toast and that one undo brings it all back. */
async function deleteAndUndo(page: Page, tap = false) {
  await expect(item(page, 'Delete page')).toBeVisible();
  if (tap) await item(page, 'Delete page').tap();
  else await item(page, 'Delete page').click();
  await expect(menus(page)).toHaveCount(0);
  expect(await doc(page)).toEqual({ sheets: ['s2'], elements: [] });
  await expect(toast(page)).toHaveText(/^Weekly journal deleted\. Press (⌘Z|Ctrl\+Z) to undo\.$/);
  await expect(label(page, 'Weekly journal')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await doc(page)).toEqual({ sheets: ['s1', 's2'], elements: ['n1'] });
  await expect(label(page, 'Weekly journal')).toBeVisible();
}

async function openPanel(page: Page) {
  await canvas(page).locator('.devella-pages-toggle').click();
  await expect(row(page, 's1')).toBeVisible();
}

test('a right click on the page name opens the page menu; Delete page, then undo', async ({
  page,
}) => {
  await label(page, 'Weekly journal').click({ button: 'right' });
  await expect(menus(page)).toHaveCount(1);
  // The same menu as on an empty spot of the page.
  await expect(item(page, 'Duplicate page')).toBeVisible();
  await expect(item(page, 'Rename…')).toBeVisible();
  await deleteAndUndo(page);
});

test('a right click on a row of the Pages panel opens that page menu', async ({ page }) => {
  await openPanel(page);
  await row(page, 's1').click({ button: 'right' });
  await expect(menus(page)).toHaveCount(1);
  await deleteAndUndo(page);
  // The panel stays open, with the page back in it.
  await expect(row(page, 's1')).toBeVisible();
});

test('Shift + F10 on a focused row opens the menu from the keyboard', async ({ page }) => {
  await openPanel(page);
  await row(page, 's2').focus();
  await page.keyboard.press('Shift+F10');
  await expect(menus(page)).toHaveCount(1);
  await expect(item(page, 'Delete page')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menus(page)).toHaveCount(0);
  expect((await doc(page)).sheets).toEqual(['s1', 's2']);
});

test.describe('long press', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'touch input by CDP: Chromium only');
  test.use({ hasTouch: true });

  async function longPress(page: Page, target: Locator) {
    const box = await target.boundingBox();
    if (!box) throw new Error('not laid out');
    const p = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
    await expect(menus(page)).toHaveCount(1, { timeout: 2000 });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // Lifting the finger runs nothing and keeps the menu open.
    await page.waitForTimeout(400);
    await expect(menus(page)).toHaveCount(1);
  }

  test('on the page name', async ({ page }) => {
    await longPress(page, label(page, 'Weekly journal'));
    await deleteAndUndo(page, true);
  });

  test('on a row of the Pages panel', async ({ page }) => {
    await openPanel(page);
    await longPress(page, row(page, 's1'));
    await deleteAndUndo(page, true);
  });
});
