// Leaving reading mode (#330). The bars across the top show again and have to be fitted: in a narrow
// editor the toolbar is narrowed to the room between the other two, on a tablet the brand bar goes
// down to the Pages button. Fitted only once the browser had told their sizes, that was a page
// error, "ResizeObserver loop completed with undelivered notifications": nothing to see on the
// screen, but a host's error monitoring logs it.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { canvas, open, settled } from './reading-helpers';

const toolbar = (page: Page) => canvas(page).locator('.devella-toolbar');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const errors: string[] = [];
    (window as unknown as { pageErrors: string[] }).pageErrors = errors;
    window.addEventListener('error', (event) => errors.push(event.message));
  });
});

/** The page errors since the page was opened. */
const pageErrors = (page: Page) =>
  page.evaluate(() => (window as unknown as { pageErrors: string[] }).pageErrors);

/** Where the bars across the top stand, px, and whether and how far the toolbar is scrolled. */
const topBars = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => {
    const bar = (name: string) => {
      const found = el.shadowRoot?.querySelector(`.devella-${name}`);
      if (!found) throw new Error(`no ${name} bar`);
      return found;
    };
    const box = (name: string) => {
      const { left, top, width, height } = bar(name).getBoundingClientRect();
      return { left, top, width, height };
    };
    return {
      brand: box('brand'),
      toolbar: box('toolbar'),
      actions: box('actions'),
      scrolls: bar('toolbar').hasAttribute('data-scrolls'),
      scrolled: bar('toolbar').scrollLeft,
    };
  });

for (const width of [340, 390, 480, 600]) {
  test(`${width} px: Done brings the top bars back as they were, without a page error`, async ({
    page,
  }) => {
    await open(page, [width, 800]);
    await settled(page);
    await toolbar(page).evaluate((el) => {
      el.scrollLeft = 20;
    });
    const before = await topBars(page);
    expect(before).toMatchObject({ scrolls: true, scrolled: 20 });

    await canvas(page).getByRole('button', { name: 'Read page by page' }).click();
    await expect(toolbar(page)).toBeHidden();
    await settled(page);
    await canvas(page).getByRole('button', { name: 'Done' }).click();
    await expect(toolbar(page)).toBeVisible();
    await settled(page);
    expect(await topBars(page)).toEqual(before);
    expect(await pageErrors(page)).toEqual([]);
  });
}

const enter = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => el.editor?.enterReadingMode());
const leave = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => el.editor?.exitReadingMode());

test('the same without the reading bar, where the host ends reading mode', async ({ page }) => {
  await open(page, [390, 800], { ui: { reading: false } });
  await settled(page);
  const before = await topBars(page);
  await enter(page);
  await settled(page);
  await leave(page);
  await settled(page);
  expect(await topBars(page)).toEqual(before);
  expect(await pageErrors(page)).toEqual([]);
});

test('the same in an editor that got narrow while reading', async ({ page }) => {
  await open(page, [390, 800]);
  await settled(page);
  const narrow = await topBars(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(toolbar(page)).toHaveAttribute('data-size', 'full');
  await enter(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(toolbar(page)).toHaveAttribute('data-size', 'mobile');
  await settled(page);
  await leave(page);
  await settled(page);
  expect(await topBars(page)).toEqual(narrow);
  expect(await pageErrors(page)).toEqual([]);
});

// Firefox can't emulate a tablet (isMobile), so it can't match pointer: coarse here.
test.describe('on a touch screen', () => {
  test.skip(({ browserName }) => browserName === 'firefox', 'no isMobile in Firefox');
  test.use({ hasTouch: true, isMobile: true });

  test('the same on a tablet, where the brand bar gives up its wordmark', async ({ page }) => {
    await open(page, [820, 1180]);
    await settled(page);
    await expect(canvas(page).locator('.devella-brand')).toHaveAttribute('data-size', 'mini');
    const before = await topBars(page);
    expect(before.scrolls).toBe(false);
    await enter(page);
    await settled(page);
    await leave(page);
    await settled(page);
    expect(await topBars(page)).toEqual(before);
    expect(await pageErrors(page)).toEqual([]);
  });
});
