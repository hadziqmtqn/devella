// The settings panel's colour rows (#151): one line each, the fixed swatch first and the colour in
// use never hidden; an arrow unfolds every colour with "+" for favourites and Edit / Done, and the
// row is remembered unfolded.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const panel = (page: Page) => canvas(page).getByRole('complementary', { name: 'Settings' });
const bubble = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Quick settings' });
const row = (page: Page, id: string) => panel(page).locator(`[data-row="${id}"]`);
const swatches = (page: Page, id: string) =>
  row(page, id).locator('.devella-sp-items > .devella-bb-swatch');

const base = { parentId: null, rotation: 0, z: 0, locked: false };
const note = (color: string) => ({
  ...base,
  id: 'n1',
  type: 'note',
  x: 400,
  y: 300,
  text: 'Remember',
  style: { font: 'Patrick Hand', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 },
  width: 230,
  minHeight: 160,
  color,
  padding: 18,
});

async function load(page: Page, elements: unknown[], favColors?: string[]) {
  await canvas(page).evaluate(
    (el: DevellaCanvas, { elements, favColors }) => {
      el.document = {
        schemaVersion: 2,
        id: 'doc_colors',
        title: 'Colours',
        layout: { mode: 'free', notebookGap: 48 },
        viewport: { x: 0, y: 0, zoom: 1 },
        canvas: { color: null, template: 'blank' },
        sheets: [],
        elements,
        assets: {},
        ...(favColors ? { favColors } : {}),
      } as never;
    },
    { elements, favColors },
  );
}

async function open(page: Page) {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setSelection(['n1']));
  await bubble(page).getByRole('button', { name: 'More settings' }).click();
  await expect(panel(page)).toBeVisible();
}

const doc = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => JSON.parse(JSON.stringify(el.getDocument())));

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(svg(page)).toBeVisible();
});

test('folded: one line of six; the colour in use is never hidden', async ({ page }) => {
  // Favourites push the sticky note's own colours past six; the one in use is the last preset.
  await load(page, [note('#dcecfb')], ['#111111', '#222222', '#333333']);
  await open(page);
  await expect(swatches(page, 'note-color')).toHaveCount(6);
  const tops = await swatches(page, 'note-color').evaluateAll((els) =>
    els.map((el) => Math.round(el.getBoundingClientRect().top)),
  );
  expect(new Set(tops).size).toBe(1);
  await expect(row(page, 'note-color').locator('[aria-pressed="true"]')).toHaveAttribute(
    'data-id',
    'note-color-#dcecfb',
  );
  await expect(
    row(page, 'note-color').getByRole('button', { name: 'Show all colors' }),
  ).toHaveAttribute('aria-expanded', 'false');
});

test('the arrow unfolds every colour, with "+" and Edit; the row stays unfolded', async ({
  page,
}) => {
  await load(page, [note('#fff2b8')], ['#111111']);
  await open(page);
  await row(page, 'note-color').getByRole('button', { name: 'Show all colors' }).click();
  // Every preset (six) and the favourite.
  await expect(swatches(page, 'note-color')).toHaveCount(7);
  await expect(row(page, 'note-color').locator('.devella-sp-swfoot')).toContainText('Favorites');

  // "+" saves a favourite, applies it and says so.
  await row(page, 'note-color')
    .locator('.devella-sp-swfoot input[type="color"]')
    .evaluate((input: HTMLInputElement) => {
      input.value = '#abcdef';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  await expect(canvas(page).getByRole('status')).toHaveText('Saved to favorites');
  let after = await doc(page);
  expect(after.favColors).toEqual(['#111111', '#abcdef']);
  expect(after.elements[0].color).toBe('#abcdef');

  // Edit: favourites get a minus; presets don't. Pressing one removes it.
  await row(page, 'note-color').getByRole('button', { name: 'Edit' }).click();
  await expect(row(page, 'note-color').locator('.devella-fav-del')).toHaveCount(2);
  await row(page, 'note-color')
    .getByRole('button', { name: 'Remove #111111 from favorites' })
    .click();
  after = await doc(page);
  expect(after.favColors).toEqual(['#abcdef']);
  await row(page, 'note-color').getByRole('button', { name: 'Done' }).click();
  await expect(row(page, 'note-color').locator('.devella-fav-del')).toHaveCount(0);

  // Unfolded stays unfolded for the next time the panel shows this row.
  await page.reload();
  await expect(svg(page)).toBeVisible();
  await load(page, [note('#fff2b8')]);
  await open(page);
  await expect(
    row(page, 'note-color').getByRole('button', { name: 'Show fewer colors' }),
  ).toHaveAttribute('aria-expanded', 'true');
});

test('the old rainbow picker is gone: "+" is the way to add a colour', async ({ page }) => {
  await load(page, [note('#fff2b8')]);
  await open(page);
  await expect(panel(page).locator('.devella-dot-pick')).toHaveCount(0);
});
