// In a low, wide editor, as on a phone held sideways, the reading bar stands at the left edge, so
// that the page gets nearly the full height (#325). At the bottom the bar and its margin took 84 px
// of the 219 px such a phone has left under Obsidian's bars.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { canvas, type Insets, measure, open, PAGE, settled } from './reading-helpers';

const cases: { size: readonly [number, number]; insets: Insets }[] = [
  // The phone the page was tried on, in Obsidian.
  { size: [773, 281], insets: { bottom: 62 } },
  { size: [844, 390], insets: {} },
  { size: [844, 390], insets: { bottom: 60 } },
  { size: [844, 390], insets: { left: 47, right: 47, bottom: 21 } },
  // The smallest phone, and a wide embed.
  { size: [568, 320], insets: {} },
];
for (const { size, insets } of cases) {
  const [width, height] = size;
  const { left = 0, right = 0, bottom = 0 } = insets;
  test(`${width} × ${height} px, insets ${JSON.stringify(insets)}: the bar stands beside the page`, async ({
    page,
  }) => {
    await open(page, size, { insets });
    const first = await measure(page, 'enter');
    expect(first.side).toBe(true);
    expect(first.lifted).toBe(false);
    // The page has the full height but for 12 px at each end, and stands in the middle.
    expect(first.top).toBeCloseTo(12, 1);
    expect(first.bottom).toBeCloseTo(height - bottom - 12, 1);
    expect((first.left + first.right) / 2).toBeCloseTo((left + width - right) / 2, 1);
    // The bar is whole, halfway up, and clear of the page and the watermark.
    const { bar } = first;
    if (!bar) throw new Error('no bar');
    expect(bar.left).toBeCloseTo(left + 12, 0);
    expect(bar.top).toBeGreaterThan(8);
    expect((bar.top + bar.bottom) / 2).toBeCloseTo((height - bottom) / 2, 0);
    expect(bar.right).toBeLessThanOrEqual(first.left - 11);
    expect(bar.right).toBeLessThan(first.watermark.left);
    // Nothing moves once the observers have had their turn, nor on a page with a longer name.
    expect(await settled(page)).toEqual(first);
    await canvas(page).locator('.devella-read').getByRole('button', { name: 'Next page' }).click();
    const next = await settled(page);
    expect(next.bar).toEqual(bar);
    expect(next.bottom).toBeCloseTo(first.bottom, 1);
  });
}

const sized = (page: Page, width: number, height: number) =>
  canvas(page).evaluate(
    (el: DevellaCanvas, size) => {
      const doc = el.editor?.getDocument();
      if (doc) el.document = { ...doc, sheets: doc.sheets.map((s) => ({ ...s, ...size })) };
    },
    { width, height },
  );

test('a page too wide for the middle starts beside the bar', async ({ page }) => {
  await open(page, [844, 390]);
  await sized(page, 3000, 1123);
  const fit = await measure(page, 'enter');
  expect(fit.left - (fit.bar?.right ?? 0)).toBeCloseTo(12, 0);
  expect(fit.right).toBeCloseTo(844 - 16, 1);
  expect(fit.bottom).toBeLessThan(fit.watermark.top);
});

// The watermark lies over the page, and a press on it opens its link.
test('a page that would reach the watermark ends above it', async ({ page }) => {
  await open(page, [600, 350]);
  await sized(page, 1123, 794);
  const fit = await measure(page, 'enter');
  expect(fit.side).toBe(true);
  expect(fit.right).toBeGreaterThan(fit.watermark.left);
  expect(fit.watermark.top - fit.bottom).toBeCloseTo(8, 0);
  expect(fit.left).toBeGreaterThan(fit.bar?.right ?? 600);
  expect(await settled(page)).toEqual(fit);
});

test('a message shows beside the bar, not over it', async ({ page }) => {
  await open(page, [568, 320]);
  const { bar } = await measure(page, 'enter');
  const message = canvas(page).locator('.devella-toast');
  await message.evaluate((el) => {
    el.textContent = 'A message that is long enough to take all the width it can get. '.repeat(3);
  });
  const box = await message.boundingBox();
  expect(box?.x).toBeGreaterThan(bar?.right ?? 568);
  expect((box?.x ?? 0) + (box?.width ?? 568)).toBeLessThan(568);
  // In the middle again once the bar is gone.
  await canvas(page).getByRole('button', { name: 'Done' }).click();
  await expect
    .poll(async () => {
      const after = await message.boundingBox();
      return after && after.x + after.width / 2;
    })
    .toBeCloseTo(284, 0);
});

test('a phone turned while reading: the bar changes sides and its buttons go on working', async ({
  page,
}) => {
  await open(page, [390, 844]);
  const upright = await measure(page, 'enter');
  expect(upright.side).toBe(false);
  const bar = canvas(page).getByRole('toolbar', { name: 'Reading mode' });
  await expect(bar).toHaveAttribute('aria-orientation', 'horizontal');

  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(async () => (await measure(page)).side).toBe(true);
  const turned = await settled(page);
  expect(turned.bottom).toBeCloseTo(390 - 12, 1);
  expect(turned.zoom).toBeCloseTo((390 - 24) / PAGE.height, 6);
  await expect(bar).toHaveAttribute('aria-orientation', 'vertical');
  await bar.getByRole('button', { name: 'Next page' }).click();
  await expect(bar.locator('.devella-read-position')).toHaveText('2 / 2');
  // The name has no room, but screen readers still get it.
  await expect(bar).toContainText('A page with a name too long for the bar');
  await bar.getByRole('button', { name: 'Previous page' }).click();
  await expect(bar.locator('.devella-read-position')).toHaveText('1 / 2');

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await measure(page)).side).toBe(false);
  expect(await settled(page)).toEqual(upright);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(async () => (await measure(page)).side).toBe(true);
  await bar.getByRole('button', { name: 'Done' }).click();
  await expect(bar).toBeHidden();
});

test('without the bar, or where it would not fit at the side, the margins stay', async ({
  page,
}) => {
  await open(page, [844, 390], { ui: { reading: false } });
  expect((await measure(page, 'enter')).bottom).toBeCloseTo(390 - 84, 1);

  // Too low for the bar to stand, and embeds in which it would take width the page needs.
  for (const [width, height] of [
    [844, 180],
    [480, 420],
    [190, 185],
  ] as const) {
    await open(page, [width, height]);
    expect(await measure(page, 'enter')).toMatchObject({ side: false });
    await expect(canvas(page).locator('.devella-read')).toBeVisible();
  }
});
