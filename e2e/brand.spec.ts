// The brand bar top-left (#166): the Pages button, the Devella wordmark and the document's title;
// it shrinks to the Pages button where the toolbar needs the room.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const bar = (page: Page) => canvas(page).locator('.devella-brand');
const toolbar = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tools' });

async function setTitle(page: Page, title: string) {
  await canvas(page).evaluate((el: DevellaCanvas, title) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    editor.load({ ...editor.getDocument(), title });
  }, title);
}

test('the Pages button, the wordmark and the title, which follows the document', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 800 });
  await page.goto('/');
  await setTitle(page, 'Trip notes');
  await expect(bar(page).getByRole('button', { name: 'Pages' })).toBeVisible();
  await expect(bar(page).locator('.devella-brand-mark')).toHaveText('Devella');
  await expect(bar(page).locator('.devella-brand-title')).toHaveText('Trip notes');
  await setTitle(page, 'Week 3');
  await expect(bar(page).locator('.devella-brand-title')).toHaveText('Week 3');

  // The Pages button still opens the panel, under the bar.
  await bar(page).getByRole('button', { name: 'Pages' }).click();
  const panel = canvas(page).getByRole('complementary', { name: 'Pages' });
  await expect(panel).toBeVisible();
  const [b, p] = [await bar(page).boundingBox(), await panel.boundingBox()];
  expect(p && b && p.y >= b.y + b.height).toBe(true);
});

test('a long title never reaches the toolbar; a narrow editor shows only the button', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1110, height: 800 });
  await page.goto('/');
  await setTitle(page, 'A very long notebook title for the whole semester');
  await expect(bar(page).locator('.devella-brand-mark')).toBeHidden();
  await page.setViewportSize({ width: 1600, height: 800 });
  await expect(bar(page).locator('.devella-brand-mark')).toBeVisible();
  const [b, t] = [await bar(page).boundingBox(), await toolbar(page).boundingBox()];
  expect(b && t && b.x + b.width + 10 <= t.x).toBe(true);
  await page.setViewportSize({ width: 800, height: 800 });
  await expect(bar(page).locator('.devella-brand-mark')).toBeHidden();
  await expect(bar(page).getByRole('button', { name: 'Pages' })).toBeVisible();
});
