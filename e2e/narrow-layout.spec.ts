// A narrow window (#187, the prototype's mobile mode, 11 Dec): the toolbar stays in the top row
// between the brand bar (only Pages left) and the actions bar (only ⋯ left), scrolling sideways
// when its buttons do not fit; its menus open below it; the zoom bar stays bottom-left; there is
// no page indicator at any size.

import { expect, type Page, test } from '@playwright/test';

const canvas = (page: Page) => page.locator('devella-canvas');
const toolbar = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tools' });
type Box = { x: number; y: number; width: number; height: number };
const box = async (page: Page, selector: string) =>
  (await canvas(page).locator(selector).first().boundingBox()) as Box;
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function open(page: Page, width: number, height = 800) {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await expect(toolbar(page)).toBeVisible();
}

test('at 375 px: one row at the top; the toolbar scrolls between Pages and ⋯', async ({ page }) => {
  await open(page, 375);
  await expect(toolbar(page)).toHaveAttribute('data-size', 'mobile');
  const brand = canvas(page).locator('.devella-brand');
  await expect(brand.locator('.devella-pages-toggle')).toBeVisible();
  await expect(brand.locator('.devella-brand-mark')).toBeHidden();
  const actions = canvas(page).locator('.devella-actions');
  await expect(actions.locator('button:visible')).toHaveCount(1);
  await expect(actions.locator('.devella-action-more')).toBeVisible();

  const [b, t, a] = [
    await box(page, '.devella-brand'),
    await box(page, '.devella-toolbar'),
    await box(page, '.devella-actions'),
  ];
  // One row, in order, not touching.
  for (const r of [b, t, a]) expect(r.y).toBeLessThan(20);
  expect(t.x).toBeGreaterThanOrEqual(b.x + b.width);
  expect(t.x + t.width).toBeLessThanOrEqual(a.x);
  // It scrolls sideways, without a scrollbar taking room (only its 0.5 px borders).
  await expect(toolbar(page)).toHaveAttribute('data-scrolls', '');
  const scroll = await toolbar(page).evaluate((el: HTMLElement) => ({
    scrolls: el.scrollWidth > el.clientWidth,
    bar: el.offsetHeight - el.clientHeight,
  }));
  expect(scroll.scrolls).toBe(true);
  expect(scroll.bar).toBeLessThanOrEqual(2);

  // The zoom bar stays bottom-left.
  const zoom = await box(page, '.devella-zoom');
  expect(zoom.x).toBeLessThan(20);
  expect(zoom.y).toBeGreaterThan(700);

  // A group menu opens below the toolbar.
  await toolbar(page).locator('[data-slot="shape"]').focus();
  await page.keyboard.press('ArrowDown');
  const menu = await box(page, '.devella-tool-menu');
  expect(menu.y).toBeGreaterThan(t.y + t.height);
});

test('at 700 px and on a desktop the toolbar fits between the corner bars, no scrolling', async ({
  page,
}) => {
  for (const width of [700, 1280]) {
    await open(page, width);
    await expect(toolbar(page)).not.toHaveAttribute('data-scrolls', '');
    const t = await box(page, '.devella-toolbar');
    expect(overlaps(t, await box(page, '.devella-brand'))).toBe(false);
    expect(overlaps(t, await box(page, '.devella-actions'))).toBe(false);
  }
});

test('no page indicator at any size', async ({ page }) => {
  for (const width of [375, 1280]) {
    await open(page, width);
    await expect(canvas(page).locator('.devella-page-ind')).toHaveCount(0);
  }
});

test('the More menu items have icons; Export has no ellipsis', async ({ page }) => {
  await open(page, 1280);
  await canvas(page).locator('.devella-action-more').click();
  const items = canvas(page).locator('.devella-more [role="menuitem"]:visible');
  await expect(items).toHaveText(['Keyboard shortcuts', 'Clear all elements']);
  for (const item of await items.all()) await expect(item.locator('svg')).toHaveCount(1);
  await page.keyboard.press('Escape');

  await open(page, 375);
  await canvas(page).locator('.devella-action-more').click();
  await expect(items).toHaveText([
    'Add page',
    'Export',
    'Keyboard shortcuts',
    'Clear all elements',
  ]);
  // Add page from the menu adds one.
  const sheets = () =>
    canvas(page).evaluate(
      (el) =>
        (el as unknown as { editor: { getDocument(): { sheets: unknown[] } } }).editor.getDocument()
          .sheets.length,
    );
  const before = await sheets();
  await items.nth(0).click();
  expect(await sheets()).toBe(before + 1);
  // Export from the menu opens the export dialog.
  await canvas(page).locator('.devella-action-more').click();
  await items.nth(1).click();
  await expect(canvas(page).getByRole('dialog', { name: 'Export' })).toBeVisible();
});
