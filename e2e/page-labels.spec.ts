// Page names above the pages (#172), as the prototype's: a press selects the page (blue name and
// outline) and opens its settings; a drag moves it with its blocks, one undo step; a double click
// renames it; reading mode hides the names; other tools ignore them.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const label = (page: Page, name: string) =>
  canvas(page).locator('.devella-page-label', { hasText: name });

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

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto('/');
  const sheets = [sheet('s1', 0, 0, 'Weekly journal'), sheet('s2', 1, 900, 'Habits')];
  await canvas(page).evaluate((el: DevellaCanvas, sheets) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    editor.load({
      ...editor.getDocument(),
      layout: { mode: 'free', notebookGap: 48 },
      sheets: sheets as never,
      elements: [],
    });
    editor.setViewport({ x: 150, y: 140, zoom: 0.4 });
  }, sheets);
});

const sheetAt = (page: Page, id: string) =>
  canvas(page).evaluate(
    (el: DevellaCanvas, id) => el.editor?.getDocument().sheets.find((s) => s.id === id),
    id,
  );

test('the names sit above each page; a press selects the page and opens its settings', async ({
  page,
}) => {
  const name = label(page, 'Weekly journal');
  await expect(name).toBeVisible();
  const box = await name.boundingBox();
  // Above the page's top-left corner (150, 140 on screen).
  expect(box?.y ?? 0).toBeLessThan(140);
  expect(Math.abs((box?.x ?? 0) - 146)).toBeLessThan(2);
  await name.click();
  await expect(name).toHaveAttribute('aria-pressed', 'true');
  // A mouse press draws no focus ring around the name.
  await expect(name).toHaveCSS('outline-style', 'none');
  await expect(canvas(page).locator('.devella-page-outline')).toBeVisible();
  const panel = canvas(page).locator('.devella-settings');
  await expect(panel).toContainText('Paper template');
  await expect(panel).toContainText('Weekly journal');
  // A press on the empty canvas lets go of the page.
  await page.mouse.click(1000, 760);
  await expect(name).toHaveAttribute('aria-pressed', 'false');
  await expect(canvas(page).locator('.devella-page-outline')).toBeHidden();
});

test('dragging a name moves the page; one undo puts it back', async ({ page }) => {
  const box = await label(page, 'Habits').boundingBox();
  if (!box) throw new Error('no label');
  await page.mouse.move(box.x + 10, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + 30, box.y + 48, { steps: 4 });
  await page.mouse.move(box.x + 50, box.y + 88, { steps: 4 });
  await page.mouse.up();
  const moved = await sheetAt(page, 's2');
  expect(moved?.x).toBeCloseTo(900 + 40 / 0.4, 0);
  expect(moved?.y).toBeCloseTo(80 / 0.4, 0);
  await page.keyboard.press('ControlOrMeta+z');
  const back = await sheetAt(page, 's2');
  expect([back?.x, back?.y]).toEqual([900, 0]);
});

test('double-click renames; Esc keeps the name', async ({ page }) => {
  // From the keyboard the name takes focus and shows its ring.
  await label(page, 'Habits').focus();
  await page.keyboard.press('Enter');
  await expect(label(page, 'Habits')).toHaveAttribute('aria-pressed', 'true');
  await label(page, 'Habits').dblclick();
  const field = canvas(page).getByRole('textbox', { name: 'Page name' });
  await expect(field).toBeFocused();
  await field.fill('Habit tracker');
  await page.keyboard.press('Enter');
  await expect(label(page, 'Habit tracker')).toBeVisible();
  expect((await sheetAt(page, 's2'))?.name).toBe('Habit tracker');
  await label(page, 'Habit tracker').dblclick();
  await canvas(page).getByRole('textbox', { name: 'Page name' }).fill('Nope');
  await page.keyboard.press('Escape');
  expect((await sheetAt(page, 's2'))?.name).toBe('Habit tracker');
});

test('other tools draw over the names; reading mode hides them', async ({ page }) => {
  const name = label(page, 'Weekly journal');
  await page.keyboard.press('Escape');
  await canvas(page).locator('svg.devella-canvas').focus();
  await page.keyboard.press('p');
  await expect(name).toHaveCSS('pointer-events', 'none');
  await page.keyboard.press('v');
  await expect(name).toHaveCSS('pointer-events', 'auto');
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.enterReadingMode());
  await expect(name).toBeHidden();
});
