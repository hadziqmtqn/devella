// The zoom bar keeps clear of the watermark (#239). In a narrow editor the bar would reach the
// watermark at the bottom-right; the watermark may not move, so the bar rises above its row. In a
// wide editor the bar stays at the bottom. The watermark keeps its corner either way.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

type Box = { x: number; y: number; width: number; height: number };

const canvas = (page: Page) => page.locator('devella-canvas');
const bar = (page: Page) => canvas(page).locator('.devella-zoom');
const watermark = (page: Page) => canvas(page).locator('[data-devella-watermark]');
const boxOf = async (page: Page, part: 'bar' | 'watermark' | 'host') => {
  const target = part === 'bar' ? bar(page) : part === 'watermark' ? watermark(page) : canvas(page);
  const box = await target.boundingBox();
  if (!box) throw new Error(`no box for ${part}`);
  return box as Box;
};
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

// `width` is the editor's width; the window is `viewport` wide (the editor sits at its left).
async function open(page: Page, viewport: number, width = viewport) {
  await page.setViewportSize({ width: viewport, height: 812 });
  await page.goto('/');
  await canvas(page).evaluate((el: HTMLElement, w) => {
    el.style.display = 'block';
    el.style.width = `${w}px`;
  }, width);
  await expect(bar(page)).toBeVisible();
  await expect(watermark(page)).toBeVisible();
  // The watermark's font may land late and widen it.
  await page.evaluate(() => document.fonts.ready);
}

// The watermark stays 16 px in from the editor's right and bottom edges.
async function expectWatermarkInCorner(page: Page) {
  const [host, mark] = [await boxOf(page, 'host'), await boxOf(page, 'watermark')];
  expect(host.x + host.width - (mark.x + mark.width)).toBeCloseTo(16, 0);
  expect(host.y + host.height - (mark.y + mark.height)).toBeCloseTo(16, 0);
}

for (const [label, viewport, width] of [
  ['a 375 px window', 375, 375],
  ['a 325 px editor in a 375 px window (the site’s hero)', 375, 325],
  ['a 375 px editor in a wide window ("made with" shown)', 1280, 375],
] as const) {
  test(`${label}: the zoom bar does not cover the watermark and still works`, async ({ page }) => {
    await open(page, viewport, width);
    await expect
      .poll(async () => overlaps(await boxOf(page, 'bar'), await boxOf(page, 'watermark')))
      .toBe(false);
    await expectWatermarkInCorner(page);

    // Every button of the bar is inside the editor and answers.
    const host = await boxOf(page, 'host');
    const b = await boxOf(page, 'bar');
    expect(b.x).toBeGreaterThanOrEqual(host.x);
    expect(b.x + b.width).toBeLessThanOrEqual(host.x + host.width);
    await canvas(page).evaluate((el: DevellaCanvas) =>
      el.editor?.setViewport({ x: 0, y: 0, zoom: 1 }),
    );
    await bar(page).getByRole('button', { name: 'Zoom in' }).click();
    await expect(bar(page).getByRole('button', { name: 'Actual size' })).toHaveText('120%');

    // The Canvas background popover opens above the bar, clear of it and of the watermark.
    await bar(page).getByRole('button', { name: 'Canvas background' }).click();
    const popover = canvas(page).locator('.devella-bg');
    await expect(popover).toBeVisible();
    const p = (await popover.boundingBox()) as Box;
    expect(p.y + p.height).toBeLessThanOrEqual((await boxOf(page, 'bar')).y);
    expect(overlaps(p, await boxOf(page, 'watermark'))).toBe(false);
  });
}

test('a 325 px editor: the bar rises just above the watermark', async ({ page }) => {
  await open(page, 375, 325);
  await expect(bar(page)).toHaveAttribute('data-lifted', '');
  const [b, mark] = [await boxOf(page, 'bar'), await boxOf(page, 'watermark')];
  expect(b.y + b.height).toBeLessThanOrEqual(mark.y);
  expect(mark.y - (b.y + b.height)).toBeLessThanOrEqual(10);
  // Widened, it goes back down to the bottom edge.
  await page.setViewportSize({ width: 1280, height: 812 });
  await canvas(page).evaluate((el: HTMLElement) => {
    el.style.width = '1280px';
  });
  await expect(bar(page)).not.toHaveAttribute('data-lifted', '');
  const host = await boxOf(page, 'host');
  await expect
    .poll(async () => {
      const r = await boxOf(page, 'bar');
      return Math.round(host.y + host.height - (r.y + r.height));
    })
    .toBe(12);
});

for (const width of [768, 1280]) {
  test(`at ${width} px the bar stays at the bottom edge, clear of the watermark`, async ({
    page,
  }) => {
    await open(page, width);
    await expect(bar(page)).not.toHaveAttribute('data-lifted', '');
    const [host, b, mark] = [
      await boxOf(page, 'host'),
      await boxOf(page, 'bar'),
      await boxOf(page, 'watermark'),
    ];
    expect(Math.round(host.y + host.height - (b.y + b.height))).toBe(12);
    expect(overlaps(b, mark)).toBe(false);
    await expectWatermarkInCorner(page);
  });
}

// On a phone the bar's buttons grow to 40 px (touch.ts), so it reaches further right: a 325 px
// editor on a 375 px phone is the case the site's hero showed.
test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });

  test('a 325 px editor in a 375 px window: the bar rises clear of the watermark', async ({
    page,
  }) => {
    await open(page, 375, 325);
    test.skip(
      !(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)),
      'this engine does not emulate a coarse pointer',
    );
    await expect(bar(page)).toHaveAttribute('data-lifted', '');
    expect(overlaps(await boxOf(page, 'bar'), await boxOf(page, 'watermark'))).toBe(false);
    await expectWatermarkInCorner(page);
    await bar(page).getByRole('button', { name: 'Zoom in' }).tap();
    await expect(bar(page).getByRole('button', { name: 'Actual size' })).toHaveText('120%');
  });
});
