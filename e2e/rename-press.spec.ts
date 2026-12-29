// A press elsewhere while the document is being renamed (#333). It takes the focus out of the field,
// which closes, and the toolbar moves back to the middle. That has to wait until the press is over:
// moved from under the finger or the mouse, the button that was pressed gets no click.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import {
  canvas,
  expectClear,
  field,
  nameNow,
  open,
  pageErrors,
  row,
  settled,
  title,
} from './rename-helpers';

const tool = (page: Page) => canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getTool());
const slot = (page: Page, id: string) => canvas(page).locator(`.devella-toolbar [data-slot=${id}]`);

/** The middle of a button. */
async function middle(page: Page, selector: string) {
  const box = await canvas(page).locator(selector).boundingBox();
  if (!box) throw new Error(`no ${selector}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Opens the field and types `name`. The toolbar then stands beside the middle, where it was. */
async function rename(page: Page, name: string) {
  const { toolbar } = await row(page);
  await title(page).dblclick();
  await page.keyboard.type(name);
  await settled(page);
  expect((await row(page)).toolbar - toolbar).toBeGreaterThan(20);
}

/** The field has closed, and the bars are as they were but for the title. */
async function expectClosed(page: Page, name: string) {
  await expect(field(page)).toHaveCount(0);
  await expect(title(page)).toHaveText(name);
  expect(await nameNow(page)).toBe(name);
  await settled(page);
  await expectClear(page);
  expect(await pageErrors(page)).toEqual([]);
}

/** How far the open menu's middle is from the middle of the Insert button, px. */
const menuOff = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => {
    const mid = (selector: string) => {
      const box = el.shadowRoot?.querySelector(selector)?.getBoundingClientRect();
      if (!box) throw new Error(`no ${selector}`);
      return box.left + box.width / 2;
    };
    return Math.abs(mid('.devella-tool-menu') - mid('[data-slot=insert]'));
  });

test.describe('on a touch screen', () => {
  // Firefox can't emulate a tablet (isMobile).
  test.skip(({ browserName }) => browserName === 'firefox', 'no touch emulation in Firefox');
  test.use({ hasTouch: true, isMobile: true });

  for (const width of [1133, 1160]) {
    test(`${width} px: a tap on a tool picks it and keeps the name`, async ({ page }) => {
      await open(page, width, 'Untitled');
      await rename(page, 'Week 3');
      const { x, y } = await middle(page, '[data-slot=lasso]');
      await page.touchscreen.tap(x, y);
      await expect.poll(() => tool(page)).toBe('lasso');
      await expectClosed(page, 'Week 3');
    });
  }

  test('a menu opens under its button, and stays there with a longer name', async ({ page }) => {
    await open(page, 1160, 'Untitled');
    await rename(page, 'Trip notes for the w');
    const { x, y } = await middle(page, '[data-slot=insert]');
    const changed = canvas(page).evaluate(
      (el: DevellaCanvas) => new Promise<void>((done) => el.editor?.on('change', () => done())),
    );
    await page.touchscreen.tap(x, y);
    await expect(canvas(page).getByRole('menu', { name: 'Insert' })).toBeVisible();
    await changed;
    await settled(page);
    expect(await menuOff(page)).toBeLessThanOrEqual(1);
    await expectClosed(page, 'Trip notes for the w');
  });

  test('the Pages button and the actions bar answer a tap too', async ({ page }) => {
    await open(page, 1133, 'Untitled');
    await rename(page, 'Week 3');
    const more = await middle(page, '.devella-action-more');
    await page.touchscreen.tap(more.x, more.y);
    await expect(canvas(page).locator('.devella-more')).toBeVisible();
    await expectClosed(page, 'Week 3');
    await page.keyboard.press('Escape');

    await rename(page, 'Week 4');
    const pages = await middle(page, '.devella-pages-toggle');
    await page.touchscreen.tap(pages.x, pages.y);
    await expect(canvas(page).getByRole('complementary', { name: 'Pages' })).toBeVisible();
    await expectClosed(page, 'Week 4');
  });
});

test.describe('with a mouse', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, 1100, 'Untitled');
    await rename(page, 'Week 3');
  });

  /** Presses the Sticky note button and holds it; the toolbar stays where it is. */
  async function hold(page: Page) {
    const { toolbar } = await row(page);
    const { x, y } = await middle(page, '[data-slot=note]');
    await page.mouse.move(x, y);
    await page.mouse.down();
    // The name is kept at once.
    await expect.poll(() => nameNow(page)).toBe('Week 3');
    await settled(page);
    expect((await row(page)).toolbar).toBe(toolbar);
  }

  test('a slow press on a tool picks it', async ({ page }) => {
    await hold(page);
    await page.mouse.up();
    await expect.poll(() => tool(page)).toBe('note');
    await expect(slot(page, 'note')).toHaveAttribute('aria-pressed', 'true');
    await expectClosed(page, 'Week 3');
  });

  test('a press released elsewhere picks nothing, and the field closes', async ({ page }) => {
    await hold(page);
    await page.mouse.move(500, 500);
    await page.mouse.up();
    await expectClosed(page, 'Week 3');
    expect(await tool(page)).toBe('select');
  });

  test('so does a press released outside the page', async ({ page }) => {
    await hold(page);
    await page.mouse.move(500, -40);
    await page.mouse.up();
    // Where the browser does not tell of that release, the mouse coming back does.
    await page.mouse.move(500, 500);
    await expectClosed(page, 'Week 3');
    expect(await tool(page)).toBe('select');
  });

  test('and a press that the browser cancels', async ({ page }) => {
    await hold(page);
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointercancel')));
    await expectClosed(page, 'Week 3');
  });

  test('a press on the canvas gives it the keyboard', async ({ page }) => {
    await page.mouse.click(500, 500);
    await expectClosed(page, 'Week 3');
    await expect(canvas(page).locator('svg.devella-canvas')).toBeFocused();
  });
});
