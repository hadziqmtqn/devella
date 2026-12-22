// The room the built-in UI keeps clear at the editor's edges (#265): with a host's bar over the
// bottom, the zoom bar, its popover, the toast and the watermark sit above it and answer clicks,
// while the canvas keeps filling the editor. The other edges move the bars and panels there.

import { expect, type Locator, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

type Box = { x: number; y: number; width: number; height: number };
type Insets = {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
  safeArea?: boolean;
};

const canvas = (page: Page) => page.locator('devella-canvas');
const part = (page: Page, selector: string) => canvas(page).locator(selector);
const zoomBar = (page: Page) => part(page, '.devella-zoom');
const watermark = (page: Page) => part(page, '[data-devella-watermark]');

const setInsets = (page: Page, insets: Insets) =>
  canvas(page).evaluate((el: DevellaCanvas, value) => el.editor?.setUiInsets(value), insets);

async function boxOf(target: Locator): Promise<Box> {
  const box = await target.boundingBox();
  if (!box) throw new Error('not shown');
  return box;
}
// Room between `target` and each edge of the window, which the editor fills.
async function gaps(page: Page, target: Locator) {
  const b = await boxOf(target);
  const { width, height } = page.viewportSize() as { width: number; height: number };
  return {
    top: Math.round(b.y),
    right: Math.round(width - b.x - b.width),
    bottom: Math.round(height - b.y - b.height),
    left: Math.round(b.x),
  };
}

async function open(page: Page, width = 1280, height = 800) {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await expect(zoomBar(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

// A host's bar over the bottom `height` px, taking every press there.
const addHostBar = (page: Page, height: number) =>
  page.evaluate((h) => {
    const bar = document.createElement('div');
    bar.id = 'host-bar';
    bar.style.cssText = `position:fixed;inset:auto 0 0 0;height:${h}px;z-index:9999;background:#8888`;
    document.body.append(bar);
  }, height);

for (const width of [375, 1280]) {
  test(`${width} px: above a 60 px host bar the zoom bar and the watermark show and work`, async ({
    page,
  }) => {
    await open(page, width);
    const before = await gaps(page, zoomBar(page));
    const size = await boxOf(watermark(page));
    await addHostBar(page, 60);
    await setInsets(page, { bottom: 60 });

    await expect
      .poll(async () => (await gaps(page, zoomBar(page))).bottom)
      .toBe(before.bottom + 60);
    const mark = await gaps(page, watermark(page));
    expect(mark).toMatchObject({ right: 16, bottom: 76 });
    // It moved, and nothing else about it changed (rule 8).
    const moved = await boxOf(watermark(page));
    expect(moved.width).toBeCloseTo(size.width, 1);
    expect(moved.height).toBeCloseTo(size.height, 1);

    // Playwright clicks only what is on top there, so the host bar covers neither.
    await canvas(page).evaluate((el: DevellaCanvas) =>
      el.editor?.setViewport({ x: 0, y: 0, zoom: 1 }),
    );
    await zoomBar(page).getByRole('button', { name: 'Zoom in' }).click();
    await expect(zoomBar(page).getByRole('button', { name: 'Actual size' })).toHaveText('120%');
    const m = await boxOf(watermark(page));
    const hit = await page.evaluate(
      ([x, y]) => {
        const host = document.elementFromPoint(x as number, y as number);
        return host?.shadowRoot
          ?.elementFromPoint(x as number, y as number)
          ?.hasAttribute('data-devella-watermark');
      },
      [m.x + m.width / 2, m.y + m.height / 2],
    );
    expect(hit).toBe(true);

    await zoomBar(page).getByRole('button', { name: 'Canvas background' }).click();
    const popover = await boxOf(part(page, '.devella-bg'));
    expect(popover.y + popover.height).toBeLessThanOrEqual((await boxOf(zoomBar(page))).y);

    // The canvas still runs under the host's bar.
    expect((await boxOf(part(page, 'svg[role]').first())).height).toBe(800);

    await setInsets(page, {});
    await expect.poll(async () => gaps(page, zoomBar(page))).toEqual(before);
    expect((await gaps(page, watermark(page))).bottom).toBe(16);
  });
}

test('every edge: bars, panels and menus move in; the toolbar centres in what is left', async ({
  page,
}) => {
  await open(page);
  await setInsets(page, { top: 30, right: 100, bottom: 50, left: 200 });
  await expect
    .poll(async () => gaps(page, part(page, '.devella-brand')))
    .toMatchObject({ top: 42, left: 212 });
  expect(await gaps(page, part(page, '.devella-actions'))).toMatchObject({ top: 42, right: 112 });
  const toolbar = await boxOf(part(page, '.devella-toolbar'));
  expect(toolbar.y).toBe(42);
  expect(toolbar.x).toBeGreaterThan(212);
  expect(toolbar.x + toolbar.width).toBeLessThan(1280 - 112);

  await part(page, '.devella-pages-toggle').click();
  const pages = await gaps(page, part(page, '.devella-pages'));
  expect(pages).toMatchObject({ top: 100, left: 212 });
  expect(pages.bottom).toBeGreaterThanOrEqual(50);

  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setSelection([]));
  await page.keyboard.press('Escape');
  await page.mouse.click(1275, 700, { button: 'right' });
  const menu = await gaps(page, part(page, '.devella-ctx').first());
  expect(menu.right).toBeGreaterThanOrEqual(108);
  expect(menu.bottom).toBeGreaterThanOrEqual(58);
  expect(menu.top).toBeGreaterThanOrEqual(38);
});

test('insets that swap edges without changing their sum place everything again', async ({
  page,
}) => {
  await open(page, 375);
  await setInsets(page, { top: 40 });
  await expect.poll(async () => (await gaps(page, part(page, '.devella-toolbar'))).top).toBe(52);
  await setInsets(page, { bottom: 40 });
  await expect.poll(async () => (await gaps(page, part(page, '.devella-toolbar'))).top).toBe(12);
  const [bar, mark] = [await boxOf(zoomBar(page)), await boxOf(watermark(page))];
  expect(bar.y + bar.height <= mark.y || bar.x + bar.width <= mark.x).toBe(true);
});

test('no inset pushes the watermark out of the editor', async ({ page }) => {
  await open(page, 375);
  await setInsets(page, { bottom: 5000, right: 5000 });
  const mark = await gaps(page, watermark(page));
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    expect(mark[side]).toBeGreaterThanOrEqual(0);
  }
});

test('setting `ui` on the element applies its insets without a rebuild', async ({ page }) => {
  await open(page);
  const same = await canvas(page).evaluate((el: DevellaCanvas) => {
    const { editor } = el;
    el.ui = { insets: { bottom: 56 } };
    return el.editor === editor;
  });
  expect(same).toBe(true);
  await expect.poll(async () => (await gaps(page, zoomBar(page))).bottom).toBe(68);
});

// Only Chromium can pretend to have system bars. The values are what a phone's gesture bar gives.
test('the system’s safe areas are added, unless turned off', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'safe areas can only be emulated in Chromium');
  await open(page, 375);
  const before = (await gaps(page, zoomBar(page))).bottom;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 34 } });

  await expect.poll(async () => (await gaps(page, zoomBar(page))).bottom).toBe(before + 34);
  expect((await gaps(page, watermark(page))).bottom).toBe(50);
  expect((await gaps(page, part(page, '.devella-toolbar'))).top).toBe(59);

  await setInsets(page, { bottom: 56 });
  await expect.poll(async () => (await gaps(page, watermark(page))).bottom).toBe(106);
  await setInsets(page, { bottom: 56, safeArea: false });
  await expect.poll(async () => (await gaps(page, watermark(page))).bottom).toBe(72);
  expect((await gaps(page, part(page, '.devella-toolbar'))).top).toBe(12);
});
