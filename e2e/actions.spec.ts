// The actions bar top-right (#168): Page adds a page, Export opens the dialog, and the More menu
// has Keyboard shortcuts (a dialog) and Clear all elements (undone with one undo).

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const bar = (page: Page) => canvas(page).locator('.devella-actions');
const more = (page: Page) => bar(page).getByRole('button', { name: 'More' });
const menu = (page: Page) => canvas(page).getByRole('menu', { name: 'More' });

const count = (page: Page, what: 'sheets' | 'elements') =>
  canvas(page).evaluate((el: DevellaCanvas, what) => el.editor?.getDocument()[what].length, what);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 800 });
  await page.goto('/');
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    const doc = editor.getDocument();
    const box = (id: string, x: number) => ({
      id,
      type: 'shape',
      shape: 'rect',
      parentId: null,
      x,
      y: 300,
      rotation: 0,
      z: 0,
      locked: false,
      width: 120,
      height: 70,
      stroke: '#2f6fd6',
      fill: null,
      strokeStyle: 'neat',
      wobble: 0,
      seed: 1,
    });
    editor.load({ ...doc, elements: [box('a', 100), box('b', 300)] });
  });
});

test('Page adds a page; Export opens the dialog', async ({ page }) => {
  const before = await count(page, 'sheets');
  await bar(page).getByRole('button', { name: 'Add page' }).click();
  expect(await count(page, 'sheets')).toBe((before ?? 0) + 1);
  await bar(page).getByRole('button', { name: 'Export' }).click();
  await expect(canvas(page).getByRole('dialog', { name: 'Export' })).toBeVisible();
});

test('More → Keyboard shortcuts: search it; Esc clears the search, then closes', async ({
  page,
}) => {
  await more(page).click();
  await expect(menu(page)).toBeVisible();
  await menu(page).getByRole('menuitem', { name: 'Keyboard shortcuts' }).click();
  const dialog = canvas(page).getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(dialog).toBeVisible();
  // One column, at most 460 px wide; only the list scrolls.
  const box = await dialog.boundingBox();
  expect(box?.width).toBeLessThanOrEqual(460);
  await expect(dialog.getByText('Washi tape')).toBeVisible();
  const search = dialog.getByRole('searchbox', { name: 'Search shortcuts' });
  await expect(search).toBeFocused();
  // Typing goes to the search, not to the tools.
  await page.keyboard.type('ctrl shift z');
  await expect(dialog.locator('.devella-keys-row:visible')).toHaveCount(1);
  await expect(dialog.locator('.devella-keys-row:visible span')).toHaveText('Redo');
  await search.fill('nothing like this');
  await expect(dialog.getByText('No shortcuts match.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(search).toHaveValue('');
  await expect(dialog.getByText('Washi tape')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('More → Clear all elements, by keyboard; one undo brings them back', async ({ page }) => {
  await more(page).focus();
  await page.keyboard.press('Enter');
  await expect(menu(page).getByRole('menuitem', { name: 'Keyboard shortcuts' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeHidden();
  expect(await count(page, 'elements')).toBe(0);
  await expect(canvas(page).getByRole('status')).toContainText('All elements deleted.');
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.undo());
  expect(await count(page, 'elements')).toBe(2);
});

test('a press outside closes the menu; a narrow editor shows icons', async ({ page }) => {
  await more(page).click();
  await expect(menu(page)).toBeVisible();
  await page.mouse.click(700, 500);
  await expect(menu(page)).toBeHidden();
  await page.setViewportSize({ width: 1000, height: 800 });
  await expect(bar(page).locator('.devella-action-label')).toBeHidden();
  await expect(bar(page).getByRole('button', { name: 'Add page' })).toBeVisible();
  // Beside the grouped toolbar Page stays, as an icon (#196); on a narrow screen Page (an icon)
  // and ⋯ stay, and ⋯'s menu has Export (#187, #194).
  await page.setViewportSize({ width: 760, height: 800 });
  await expect(bar(page).getByRole('button', { name: 'Add page' })).toBeVisible();
  await expect(bar(page).locator('.devella-action-label')).toBeHidden();
  await page.setViewportSize({ width: 500, height: 800 });
  await expect(bar(page).getByRole('button', { name: 'Add page' })).toBeVisible();
  await expect(bar(page).locator('.devella-action-label')).toBeHidden();
  await expect(bar(page).getByRole('button', { name: 'Export', exact: true })).toBeHidden();
  await more(page).click();
  await expect(menu(page).getByRole('menuitem', { name: 'Add page' })).toHaveCount(0);
  await expect(menu(page).getByRole('menuitem', { name: 'Export', exact: true })).toBeVisible();
});
