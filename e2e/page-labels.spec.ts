// Page names above the pages (#172): a tap or click selects the page (blue name and outline) and
// opens its settings; a drag moves it with its blocks, one undo step, and opens nothing (#266; the
// prototype selects on the press); a finger needs 10 px to drag; a double click renames it; a long
// press opens the page menu only; reading mode hides the names; other tools ignore them.

import { type CDPSession, expect, type Page, test } from '@playwright/test';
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

test('the names sit above each page; a click selects the page and opens its settings', async ({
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
  // Moving a page opens nothing (#266).
  await expect(label(page, 'Habits')).toHaveAttribute('aria-pressed', 'false');
  await expect(canvas(page).locator('.devella-settings')).not.toContainText('Paper template');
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

test.describe('with a finger', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'touch input by CDP: Chromium only');
  test.use({ hasTouch: true });

  const touch = (
    cdp: CDPSession,
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    points: { x: number; y: number }[],
  ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });

  async function fingerOn(page: Page, name: string) {
    const box = await label(page, name).boundingBox();
    if (!box) throw new Error('no label');
    const cdp = await page.context().newCDPSession(page);
    return { cdp, x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  test('a tap that wobbles under 10 px selects the page and moves nothing', async ({ page }) => {
    const { cdp, x, y } = await fingerOn(page, 'Habits');
    await touch(cdp, 'touchStart', [{ x, y }]);
    await touch(cdp, 'touchMove', [{ x: x + 4, y: y + 3 }]);
    await touch(cdp, 'touchMove', [{ x: x + 6, y: y + 5 }]);
    await touch(cdp, 'touchEnd', []);
    await expect(label(page, 'Habits')).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas(page).locator('.devella-settings')).toContainText('Paper template');
    const still = await sheetAt(page, 's2');
    expect([still?.x, still?.y]).toEqual([900, 0]);
  });

  test('a drag moves the page and opens nothing', async ({ page }) => {
    const { cdp, x, y } = await fingerOn(page, 'Habits');
    await touch(cdp, 'touchStart', [{ x, y }]);
    for (let i = 1; i <= 8; i += 1)
      await touch(cdp, 'touchMove', [{ x: x + i * 5, y: y + i * 10 }]);
    await touch(cdp, 'touchEnd', []);
    const moved = await sheetAt(page, 's2');
    expect(moved?.x).toBeCloseTo(900 + 40 / 0.4, 0);
    expect(moved?.y).toBeCloseTo(80 / 0.4, 0);
    await expect(label(page, 'Habits')).toHaveAttribute('aria-pressed', 'false');
    await expect(canvas(page).locator('.devella-settings')).not.toContainText('Paper template');
  });

  test('a long press opens the page menu and not the settings', async ({ page }) => {
    const { cdp, x, y } = await fingerOn(page, 'Habits');
    await touch(cdp, 'touchStart', [{ x, y }]);
    await expect(canvas(page).locator('.devella-ctx')).toHaveCount(1, { timeout: 2000 });
    await touch(cdp, 'touchEnd', []);
    await page.waitForTimeout(400);
    await expect(label(page, 'Habits')).toHaveAttribute('aria-pressed', 'false');
    await expect(canvas(page).locator('.devella-settings')).not.toContainText('Paper template');
  });
});
