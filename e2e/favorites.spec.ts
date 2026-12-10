// Favourite colours (#153): "+" under a colour chip's presets saves a colour from the picker and
// applies it; the list is one for every palette and lives in the document; Edit / Done removes
// favourites; adding and removing are undoable.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const bubble = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Quick settings' });
const sub = (page: Page) => bubble(page).locator('.devella-bar-sub');
const favs = (page: Page) => sub(page).getByRole('group', { name: 'Favorites' });
const chip = (page: Page, name: string) => bubble(page).getByRole('button', { name, exact: true });
const toast = (page: Page) =>
  canvas(page)
    .getByRole('status')
    .filter({ hasText: /favorites/ });

const base = { parentId: null, rotation: 0, z: 0, locked: false };
const shape = {
  ...base,
  id: 's1',
  type: 'shape',
  shape: 'rect',
  x: 400,
  y: 300,
  width: 160,
  height: 100,
  stroke: '#2f6fd6',
  fill: null,
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
};
const note = {
  ...base,
  id: 'n1',
  type: 'note',
  x: 400,
  y: 480,
  text: 'Remember',
  style: { font: 'Patrick Hand', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 },
  width: 230,
  minHeight: 160,
  color: '#fff2b8',
  padding: 18,
};

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

async function load(page: Page, favColors?: string[]) {
  await canvas(page).evaluate(
    (el: DevellaCanvas, { elements, favColors }) => {
      el.document = {
        schemaVersion: 2,
        id: 'doc_fav',
        title: 'Favourites',
        layout: { mode: 'free', notebookGap: 48 },
        viewport: { x: 0, y: 0, zoom: 1 },
        canvas: { color: null, template: 'blank' },
        sheets: [],
        elements,
        assets: {},
        ...(favColors ? { favColors } : {}),
      } as never;
    },
    { elements: [shape, note], favColors },
  );
  await frame(page);
}

async function select(page: Page, id: string) {
  await canvas(page).evaluate((el: DevellaCanvas, id) => el.editor?.setSelection([id]), id);
  await frame(page);
  await frame(page);
  await expect(bubble(page)).toBeVisible();
}

const doc = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => JSON.parse(JSON.stringify(el.getDocument())));

/** Sets the colour picker's value and fires `change`, as closing the browser's picker does. */
async function pickColor(page: Page, hex: string) {
  await favs(page)
    .locator('input[type="color"]')
    .evaluate((input: HTMLInputElement, hex) => {
      input.value = hex;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, hex);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(canvas(page)).toBeVisible();
});

test('"+" saves a colour, applies it, and shows it in every palette', async ({ page }) => {
  await load(page);
  await select(page, 's1');
  await chip(page, 'Stroke').click();
  await expect(favs(page)).toBeVisible();
  await expect(favs(page).getByRole('button', { name: 'Edit' })).toHaveCount(0);

  await pickColor(page, '#123abc');
  await expect(toast(page)).toHaveText('Saved to favorites');
  const saved = favs(page).locator('[data-id="stroke-fav-#123abc"]');
  await expect(saved).toBeVisible();
  await expect(saved).toHaveAttribute('data-flash', '');
  await expect(saved).not.toHaveAttribute('data-flash', '', { timeout: 4000 });
  const after = await doc(page);
  expect(after.favColors).toEqual(['#123abc']);
  expect(after.elements.find((e: { id: string }) => e.id === 's1').stroke).toBe('#123abc');

  // Saving it again says so, and keeps one copy.
  await pickColor(page, '#123ABC');
  await expect(toast(page)).toHaveText('Already in your favorites');
  expect((await doc(page)).favColors).toEqual(['#123abc']);

  // The sticky note's palette shows the same favourite; picking it applies it.
  await select(page, 'n1');
  await chip(page, 'Sticky note color').click();
  await favs(page).getByRole('button', { name: '#123abc', exact: true }).click();
  expect((await doc(page)).elements.find((e: { id: string }) => e.id === 'n1').color).toBe(
    '#123abc',
  );
});

test('Edit puts a minus on each favourite; pressing one removes it; undo brings it back', async ({
  page,
}) => {
  await load(page, ['#111111', '#222222']);
  await select(page, 's1');
  await chip(page, 'Background').click();
  const edit = favs(page).getByRole('button', { name: 'Edit' });
  await edit.click();
  await expect(favs(page)).toHaveAttribute('data-editing', '');
  await expect(favs(page).locator('.devella-fav-del')).toHaveCount(2);
  // Presets never get a badge.
  await expect(sub(page).locator('.devella-sub-row .devella-fav-del')).toHaveCount(0);

  await favs(page).getByRole('button', { name: 'Remove #111111 from favorites' }).click();
  await expect(favs(page).locator('.devella-fav')).toHaveCount(1);
  expect((await doc(page)).favColors).toEqual(['#222222']);
  // Still in Edit mode until Done.
  await expect(favs(page).getByRole('button', { name: 'Done' })).toBeVisible();
  await favs(page).getByRole('button', { name: 'Done' }).click();
  await expect(favs(page)).not.toHaveAttribute('data-editing', '');

  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.undo());
  expect((await doc(page)).favColors).toEqual(['#111111', '#222222']);
});
