// In a low, wide editor, as on a phone held sideways, the reading bar stands at the left edge, so
// that the page gets nearly the full height (#325). At the bottom the bar and its margin took 84 px
// of the 219 px such a phone has left under Obsidian's bars.

import { expect, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { canvas, type Insets, measure, open, PAGE, settled } from './reading-helpers';

const cases: { size: readonly [number, number]; insets: Insets }[] = [
  // The phone the page was tried on, in Obsidian.
  { size: [773, 281], insets: { bottom: 62 } },
  { size: [844, 390], insets: {} },
  { size: [844, 390], insets: { bottom: 60 } },
  { size: [844, 390], insets: { left: 47, right: 47, bottom: 21 } },
  // An embed not much wider than it is high.
  { size: [480, 420], insets: {} },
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

test('a page too wide for the middle starts beside the bar', async ({ page }) => {
  await open(page, [844, 390]);
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const doc = el.editor?.getDocument();
    if (doc) el.document = { ...doc, sheets: doc.sheets.map((s) => ({ ...s, width: 3000 })) };
  });
  const fit = await measure(page, 'enter');
  expect(fit.left - (fit.bar?.right ?? 0)).toBeCloseTo(12, 0);
  expect(fit.right).toBeCloseTo(844 - 16, 1);
  expect((fit.top + fit.bottom) / 2).toBeCloseTo(195, 1);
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

test('without the bar, or where it would not fit standing up, the margins stay', async ({
  page,
}) => {
  await open(page, [844, 390], { ui: { reading: false } });
  expect((await measure(page, 'enter')).bottom).toBeCloseTo(390 - 84, 1);

  await open(page, [844, 180]);
  const low = await measure(page, 'enter');
  expect(low.side).toBe(false);
  expect(low.bar?.bottom).toBeCloseTo(180 - 18, 0);
});
