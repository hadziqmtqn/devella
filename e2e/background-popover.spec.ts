// The Canvas background popover in an editor too low for it, such as a phone in landscape (#293): it
// stays inside the editor and scrolls. Where there is room it is as tall as what it holds.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const pop = (page: Page) => canvas(page).getByRole('dialog', { name: 'Canvas background' });
/** The last colour, at the very bottom. */
const last = (page: Page) => pop(page).locator('.devella-bg-swatch').last();
const color = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getDocument().canvas.color);

type Insets = { top?: number; right?: number; bottom?: number; left?: number };

/** Opens the popover in an editor of this size. */
async function open(page: Page, width: number, height: number, insets?: Insets) {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  const button = canvas(page).getByRole('button', { name: 'Canvas background' });
  await expect(button).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  if (insets) {
    await canvas(page).evaluate(
      (el: DevellaCanvas, value) => el.editor?.setUiInsets(value),
      insets,
    );
  }
  await button.click();
  await expect(pop(page)).toBeVisible();
}

/** Where the popover is in the window, which the editor fills, and how far it scrolls, px. */
const place = (page: Page) =>
  pop(page).evaluate((el) => {
    const { top, right, bottom, left, width, height } = el.getBoundingClientRect();
    const bar = (el.getRootNode() as ShadowRoot).querySelector('.devella-zoom');
    // To a tenth: the engines lay out in fractions of a px of their own.
    const round = (px: number) => Math.round(px * 10) / 10;
    return {
      top: round(top),
      right: round(innerWidth - right),
      left: round(left),
      width: round(width),
      height: round(height),
      aboveBar: round((bar?.getBoundingClientRect().top ?? 0) - bottom),
      hidden: el.scrollHeight - el.clientHeight,
      scrolled: el.scrollTop,
    };
  });

/** It is inside the editor, just above the zoom bar, and all of it can be reached. */
async function expectReachable(page: Page, insets: Insets = {}) {
  const at = await place(page);
  expect(at.top).toBeGreaterThanOrEqual((insets.top ?? 0) + 8);
  expect(at.left).toBeGreaterThanOrEqual(insets.left ?? 0);
  expect(at.right).toBeGreaterThanOrEqual(insets.right ?? 0);
  expect(at.aboveBar).toBeGreaterThanOrEqual(8);
  expect(at.aboveBar).toBeLessThanOrEqual(16);
  expect(at.hidden).toBeGreaterThan(0);
  // It opens at its title and the pattern in use, and scrolls to the last colour.
  expect(at.scrolled).toBe(0);
  await expect(pop(page).locator('.devella-bg-title')).toBeInViewport({ ratio: 0.95 });
  await last(page).scrollIntoViewIfNeeded();
  await expect(last(page)).toBeInViewport({ ratio: 0.95 });
}

/** A press on the last colour picks it, and the popover stays scrolled to it. */
async function expectPicks(page: Page, press: 'click' | 'tap') {
  const { scrolled } = await place(page);
  expect(scrolled).toBeGreaterThan(0);
  const value = await last(page).getAttribute('data-color');
  await last(page)[press]();
  await expect.poll(() => color(page)).toBe(value);
  await expect(last(page)).toHaveAttribute('aria-pressed', 'true');
  expect((await place(page)).scrolled).toBe(scrolled);
}

for (const [width, height] of [
  [800, 240],
  // The zoom bar stands above the watermark here, and the popover above the zoom bar.
  [325, 280],
] as const) {
  test(`${width} × ${height}: it stays inside the editor and scrolls`, async ({ page }) => {
    await open(page, width, height);
    await expectReachable(page);
    await expectPicks(page, 'click');
  });
}

test('the insets count', async ({ page }) => {
  const insets = { top: 40, right: 10, bottom: 30, left: 20 };
  await open(page, 350, 310, insets);
  await expectReachable(page, insets);
  await expectPicks(page, 'click');
});

test('the mouse wheel scrolls it, and the canvas stays where it is', async ({ page }) => {
  await open(page, 800, 240);
  const view = () => canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getViewport());
  const before = await view();
  await pop(page).locator('.devella-bg-title').hover();
  // More than there is to scroll: what is left over does not reach the canvas either.
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 60);
  await expect.poll(async () => (await place(page)).scrolled).toBeGreaterThan(20);
  await expect(last(page)).toBeInViewport({ ratio: 0.95 });
  expect(await view()).toEqual(before);
});

test('opened again after scrolling, it starts at the top', async ({ page }) => {
  await open(page, 800, 240);
  await last(page).scrollIntoViewIfNeeded();
  expect((await place(page)).scrolled).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(pop(page)).toBeHidden();
  await canvas(page).getByRole('button', { name: 'Canvas background' }).click();
  await expect(pop(page)).toBeVisible();
  await expectReachable(page);
});

test('a window made lower while it is open keeps it inside', async ({ page }) => {
  await open(page, 800, 600);
  expect((await place(page)).hidden).toBe(0);
  await page.setViewportSize({ width: 800, height: 240 });
  await expect.poll(async () => (await place(page)).top).toBe(8);
  await expectReachable(page);
});

test('with room for it, it is as tall as what it holds', async ({ page }) => {
  await open(page, 1200, 800);
  const roomy = await place(page);
  expect(roomy).toMatchObject({ width: 304, left: 12, hidden: 0 });
  // Down to the editor it only just fits in, nothing changes.
  const low = Math.ceil(800 - roomy.top + 8);
  await page.setViewportSize({ width: 1200, height: low });
  await expect.poll(async () => (await place(page)).top).toBeLessThan(10);
  expect(await place(page)).toMatchObject({
    width: roomy.width,
    height: roomy.height,
    aboveBar: roomy.aboveBar,
    hidden: 0,
  });
});

test('an editor narrower than the popover: it narrows, and its colours wrap', async ({ page }) => {
  await open(page, 280, 400);
  const at = await place(page);
  expect(at).toMatchObject({ left: 12, right: 4, hidden: 0 });
  expect(await pop(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

test.describe('on a touch screen', () => {
  // Firefox can't emulate a phone (isMobile).
  test.skip(({ browserName }) => browserName === 'firefox', 'no touch emulation in Firefox');
  test.use({ hasTouch: true, isMobile: true });

  for (const [width, height] of [
    [800, 300],
    [667, 320],
    [325, 340],
  ] as const) {
    test(`${width} × ${height}: it stays inside the editor and scrolls`, async ({ page }) => {
      await open(page, width, height);
      await expectReachable(page);
      await expectPicks(page, 'tap');
    });
  }

  test('a swipe that starts on a colour scrolls it, and picks nothing', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'touch input by CDP: Chromium only');
    await open(page, 800, 300);
    const box = await pop(page).locator('.devella-bg-swatch').nth(2).boundingBox();
    if (!box) throw new Error('not laid out');
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: object[]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints } as never);
    await touch('touchStart', [{ x, y }]);
    for (let i = 1; i <= 10; i++) await touch('touchMove', [{ x, y: y - i * 10 }]);
    await touch('touchEnd', []);
    await expect(last(page)).toBeInViewport({ ratio: 0.95 });
    expect((await place(page)).scrolled).toBeGreaterThan(20);
    expect(await color(page)).toBe(null);
    await expect(pop(page)).toBeVisible();
  });
});
