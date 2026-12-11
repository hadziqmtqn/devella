// The brand bar top-left (#166): the Pages button, the Devella wordmark and the document's title;
// the title gives way where the toolbar needs the room, the wordmark stays (#175).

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

test('a long title never reaches the toolbar; a narrow editor keeps the wordmark', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1110, height: 800 });
  await page.goto('/');
  await setTitle(page, 'A very long notebook title for the whole semester');
  const mark = bar(page).locator('.devella-brand-mark');
  const title = bar(page).locator('.devella-brand-title');
  // As in the prototype, the toolbar moves off the centre to make room for the title.
  await expect(title).toBeVisible();
  const clear = async () => {
    const [b, t] = [await bar(page).boundingBox(), await toolbar(page).boundingBox()];
    return Boolean(b && t && b.x + b.width + 10 <= t.x + 0.5);
  };
  await expect.poll(clear).toBe(true);
  await page.setViewportSize({ width: 1600, height: 800 });
  await expect(title).toBeVisible();
  await expect.poll(clear).toBe(true);
  // Below the full width only the title gives way.
  await page.setViewportSize({ width: 800, height: 800 });
  await expect(title).toBeHidden();
  await expect(mark).toBeVisible();
  await expect(bar(page).getByRole('button', { name: 'Pages' })).toBeVisible();
});

test('double-click the title to rename the document; Esc keeps the old name', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 800 });
  await page.goto('/');
  await setTitle(page, 'Trip notes');
  const title = bar(page).locator('.devella-brand-title');
  await title.dblclick();
  const field = bar(page).getByRole('textbox', { name: 'Document name' });
  await expect(field).toBeFocused();
  await field.fill('Road trip');
  await page.keyboard.press('Enter');
  await expect(title).toHaveText('Road trip');
  const titleNow = () =>
    canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getDocument().title);
  expect(await titleNow()).toBe('Road trip');

  await title.dblclick();
  await field.fill('Nope');
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await expect(title).toHaveText('Road trip');
  // One undo step brings the old name back.
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.undo());
  await expect(title).toHaveText('Trip notes');
});
