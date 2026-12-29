// A toolbar menu that is open while the toolbar moves goes along with its button (#335). The toolbar
// moves when the bars across the top are fitted again, such as when the text field of the document's
// name closes: beside that field the toolbar stands off the middle, and it goes back.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import {
  canvas,
  field,
  menuOff,
  middle,
  nameNow,
  open,
  pageErrors,
  rename,
  row,
  settled,
} from './rename-helpers';

const menu = (page: Page) => canvas(page).locator('.devella-tool-menu');
const slot = (page: Page, id: string) => canvas(page).locator(`.devella-toolbar [data-slot=${id}]`);

/** Rests the mouse on button `id` until its menu opens, under the button. */
async function rest(page: Page, id: string) {
  const { x, y } = await middle(page, `.devella-toolbar [data-slot=${id}]`);
  await page.mouse.move(x, y, { steps: 3 });
  await expect(slot(page, id)).toHaveAttribute('aria-expanded', 'true');
  expect(await menuOff(page, id)).toBeLessThanOrEqual(1);
}

/** The menu of button `id` is open, and under it. */
async function expectUnder(page: Page, id: string) {
  await settled(page);
  await expect(menu(page)).toBeVisible();
  await expect(slot(page, id)).toHaveAttribute('aria-expanded', 'true');
  expect(await menuOff(page, id)).toBeLessThanOrEqual(1);
}

for (const width of [1100, 1130]) {
  test(`${width} px: a click on Insert that ends renaming keeps its menu, under the button`, async ({
    page,
  }) => {
    await open(page, width, 'Untitled');
    await rename(page, 'Week 3', 10);
    const { toolbar } = await row(page);
    await rest(page, 'insert');
    await page.mouse.down();
    await page.mouse.up();
    await expect(field(page)).toHaveCount(0);
    await expectUnder(page, 'insert');
    // It did move, and it is the click that keeps the menu open.
    expect(toolbar - (await row(page)).toolbar).toBeGreaterThan(10);
    await page.mouse.move(500, 600, { steps: 3 });
    await page.waitForTimeout(500);
    await expectUnder(page, 'insert');
    expect(await nameNow(page)).toBe('Week 3');
    expect(await pageErrors(page)).toEqual([]);
    // Its items answer where they are now.
    await menu(page).getByRole('menuitem', { name: 'Table' }).click();
    await expect(menu(page)).toHaveCount(0);
    expect(await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getTool())).toBe('table');
  });
}

for (const id of ['insert', 'pen', 'shape']) {
  test(`Enter in the name with the mouse on ${id}: its menu goes along`, async ({ page }) => {
    // Wide enough for the button to stay under the mouse.
    await open(page, 1145, 'Untitled');
    await rename(page, 'Week 3', 5);
    const { toolbar } = await row(page);
    await rest(page, id);
    await page.keyboard.press('Enter');
    await expect(field(page)).toHaveCount(0);
    await expectUnder(page, id);
    expect(toolbar - (await row(page)).toolbar).toBeGreaterThan(5);
    expect(await pageErrors(page)).toEqual([]);
  });
}

test('a longer name from the host moves the toolbar, and the open menu with it', async ({
  page,
}) => {
  await open(page, 1130, 'Notes');
  await slot(page, 'insert').focus();
  await page.keyboard.press('ArrowDown');
  await expectUnder(page, 'insert');
  const { toolbar } = await row(page);
  await canvas(page).evaluate((el: DevellaCanvas) =>
    el.editor?.setTitle('Trip notes for the week in May'),
  );
  await expect.poll(async () => (await row(page)).toolbar - toolbar).toBeGreaterThan(20);
  await expectUnder(page, 'insert');
  expect(await pageErrors(page)).toEqual([]);
});
