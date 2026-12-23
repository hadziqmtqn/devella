// Touch targets (#152): on a touch screen (pointer: coarse) the controls grow to 44 px and their
// bars to 54, with nothing overlapping at tablet widths and on a phone.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const bar = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tools' });

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

// Firefox can't emulate a phone or tablet (isMobile), so it can't match pointer: coarse here.
test.skip(({ browserName }) => browserName === 'firefox', 'no touch emulation in Firefox');
test.use({ hasTouch: true, isMobile: true });

async function open(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await expect(bar(page)).toBeVisible();
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
}

const size = async (page: Page, selector: string) =>
  (await canvas(page).locator(selector).first().boundingBox()) as Box;

for (const width of [1024, 768]) {
  test(`${width} px: 44 px buttons in 54 px bars, nothing overlapping`, async ({ page }) => {
    await open(page, width, 1100);
    for (const button of await bar(page).locator('button:visible').all()) {
      const box = (await button.boundingBox()) as Box;
      expect(box.width).toBe(44);
      expect(box.height).toBe(44);
    }
    expect((await size(page, '.devella-toolbar')).height).toBe(54);
    expect((await size(page, '.devella-brand')).height).toBe(54);
    expect((await size(page, '.devella-pages-toggle')).height).toBe(44);
    expect((await size(page, '.devella-actions')).height).toBe(54);
    // Under 780 px (an iPad held upright) the toolbar is in its narrow size: Export is in ⋯.
    if (width >= 780) expect((await size(page, '.devella-export-button')).height).toBe(44);
    expect((await size(page, '.devella-zoom')).height).toBe(46);
    expect((await size(page, '.devella-zoom-label')).height).toBe(40);

    const parts = ['.devella-toolbar', '.devella-brand', '.devella-actions', '.devella-zoom'];
    const boxes = await Promise.all(parts.map((p) => size(page, p)));
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) expect(overlaps(a, b)).toBe(false);
    }

    // The Pages panel opens under the taller bar.
    await canvas(page).locator('.devella-pages-toggle').click();
    expect((await size(page, '.devella-pages')).y).toBe(78);
  });
}

test('on a phone the toolbar stays at the top, clear of the corner bars (#187)', async ({
  page,
}) => {
  await open(page, 390, 844);
  await expect(bar(page)).toHaveAttribute('data-size', 'mobile');
  const toolbar = await size(page, '.devella-toolbar');
  expect(toolbar.y).toBeLessThan(20);
  expect(overlaps(toolbar, await size(page, '.devella-brand'))).toBe(false);
  expect(overlaps(toolbar, await size(page, '.devella-actions'))).toBe(false);
  const zoom = await size(page, '.devella-zoom');
  const mark = await size(page, '[data-devella-watermark]');
  expect(toolbar.height).toBe(54);
  expect(overlaps(toolbar, zoom)).toBe(false);
  expect(overlaps(toolbar, mark)).toBe(false);
});

test('the zoom bar’s tab at the left edge answers a finger 44 px in (#281)', async ({ page }) => {
  await open(page, 390, 844);
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const parent = el.parentElement;
    el.remove();
    el.ui = { zoom: 'collapsed' };
    parent?.append(el);
  });
  // In its place: above the watermark's row, where the open bar goes.
  await expect(canvas(page).locator('.devella-zoom[data-lifted]')).toBeAttached();
  const tab = await size(page, '.devella-zoom-tab');
  expect(tab.height).toBeGreaterThanOrEqual(44);
  await page.touchscreen.tap(43, tab.y + tab.height / 2);
  await expect(canvas(page).locator('.devella-zoom')).toBeVisible();
});
