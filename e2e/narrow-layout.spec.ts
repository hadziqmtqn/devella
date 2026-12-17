// A narrow window (#187, the prototype's mobile mode, 11 Dec): the toolbar stays in the top row
// between the brand bar (only Pages left) and the actions bar (Add page as an icon and ⋯, #194), scrolling sideways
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

test('at 375 px: one row at the top; the toolbar scrolls between the corner bars', async ({
  page,
}) => {
  await open(page, 375);
  await expect(toolbar(page)).toHaveAttribute('data-size', 'mobile');
  const brand = canvas(page).locator('.devella-brand');
  await expect(brand.locator('.devella-pages-toggle')).toBeVisible();
  await expect(brand.locator('.devella-brand-mark')).toBeHidden();
  const actions = canvas(page).locator('.devella-actions');
  await expect(actions.locator('button:visible')).toHaveCount(2);
  await expect(actions.locator('[data-action="page"]')).toBeVisible();
  await expect(actions.locator('[data-action="page"] .devella-action-label')).toBeHidden();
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

test('at 740 and 780 px and on a desktop the toolbar fits between the corner bars, no scrolling', async ({
  page,
}) => {
  for (const width of [740, 780, 1280]) {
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
  // Add page is beside ⋯ there, not in its menu (#194).
  await expect(items).toHaveText(['Export', 'Keyboard shortcuts', 'Clear all elements']);
  // Export from the menu opens the export dialog.
  await items.nth(0).click();
  await expect(canvas(page).getByRole('dialog', { name: 'Export' })).toBeVisible();
});

test('the actions bar: labels on a desktop, icons on a tablet, Page and ⋯ on a phone (#196)', async ({
  page,
}) => {
  const actions = canvas(page).locator('.devella-actions');
  const shown = () =>
    actions.locator(':scope > button:visible').evaluateAll((els) =>
      els.map((el) => {
        const label = el.querySelector('.devella-action-label, .devella-export-button-label');
        const labelled = !!label && label.getBoundingClientRect().width > 0;
        return `${el.getAttribute('data-action') ?? el.className.split(' ')[0]}${labelled ? '+label' : ''}`;
      }),
    );
  await open(page, 1280);
  await expect
    .poll(shown)
    .toEqual(['page+label', 'devella-export-button+label', 'devella-action-more']);
  for (const width of [1000, 820, 780]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(shown).toEqual(['page', 'devella-export-button', 'devella-action-more']);
  }
  await page.setViewportSize({ width: 375, height: 800 });
  await expect.poll(shown).toEqual(['page', 'devella-action-more']);
});
