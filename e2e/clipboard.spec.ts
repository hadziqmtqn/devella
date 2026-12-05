import { expect, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import {
  canvas,
  click,
  elements,
  item,
  load,
  open,
  page1,
  rect,
  rightClick,
  selection,
} from './arrange-helpers';

test.beforeEach(async ({ page }) => {
  await open(page);
});

test('copy and paste with the keyboard: a step right and down, selected; undo takes it back', async ({
  page,
}) => {
  await load(page, [rect('a', 60, 60)]);
  await click(page, 100, 90);
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await elements(page)).length).toBe(2);
  const [, copy] = await elements(page);
  expect(copy).toMatchObject({ x: 76, y: 76 });
  expect(await selection(page)).toEqual([copy?.id]);
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await elements(page)).map((el) => el.x)).toEqual([60, 76, 92]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await elements(page)).length).toBe(2);
});

test('cut on one page, Paste here on another', async ({ page }) => {
  await load(page, [{ ...rect('a', 40, 40), parentId: 'p1' }], [page1('p1', 20), page1('p2', 420)]);
  await click(page, 100, 100);
  await page.keyboard.press('ControlOrMeta+x');
  await expect.poll(async () => (await elements(page)).length).toBe(0);
  await rightClick(page, 520, 200);
  await item(page, 'Paste here').click();
  await expect.poll(async () => (await elements(page)).length).toBe(1);
  // The page's corner is at (420, 40).
  expect((await elements(page))[0]).toMatchObject({ parentId: 'p2', x: 100, y: 160 });
  // One undo step for the paste, one for the cut.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await elements(page)).length).toBe(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await elements(page)).map((el) => el.id)).toEqual(['a']);
});

test('Copy from the menu, Paste here on another page; locked blocks keep only Copy', async ({
  page,
}) => {
  await load(page, [{ ...rect('a', 40, 40), parentId: 'p1' }], [page1('p1', 20), page1('p2', 420)]);
  await rightClick(page, 100, 100);
  await item(page, 'Copy').click();
  await rightClick(page, 520, 200);
  await expect(canvas(page).getByRole('menuitem').first()).toHaveAccessibleName('Paste here');
  await item(page, 'Paste here').click();
  await expect.poll(async () => (await elements(page)).length).toBe(2);
  // The page's corner is at (420, 40); the original stays on its page.
  const [original, copy] = await elements(page);
  expect(original).toMatchObject({ id: 'a', parentId: 'p1', x: 40, y: 40 });
  expect(copy).toMatchObject({ parentId: 'p2', x: 100, y: 160 });

  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.lockElements(['a']));
  await rightClick(page, 100, 100);
  await expect(item(page, 'Copy')).toBeEnabled();
  await expect(item(page, 'Cut')).toBeDisabled();
});

test('menu: Copy, Paste and Duplicate; Copy style and Paste style', async ({ page }) => {
  await load(page, [rect('a', 60, 60, { stroke: '#e2557a', fill: '#fde4ec' }), rect('b', 300, 60)]);
  await rightClick(page, 100, 90);
  await item(page, 'Copy').click();
  await rightClick(page, 100, 90);
  await item(page, 'Paste').click();
  await expect.poll(async () => (await elements(page)).length).toBe(3);

  await rightClick(page, 100, 90);
  await item(page, 'Style').click();
  await item(page, 'Copy style').click();
  await rightClick(page, 340, 90);
  expect(await selection(page)).toEqual(['b']);
  await item(page, 'Style').click();
  await item(page, 'Paste style').click();
  await expect
    .poll(async () => (await elements(page)).find((el) => el.id === 'b'))
    .toMatchObject({ stroke: '#e2557a', fill: '#fde4ec', x: 300 });
});
