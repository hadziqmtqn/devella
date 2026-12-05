import { expect, test } from '@playwright/test';
import {
  click,
  elements,
  item,
  load,
  menus,
  open,
  rect,
  rightClick,
  selection,
} from './arrange-helpers';

test.beforeEach(async ({ page }) => {
  await open(page);
});

const xs = async (page: Parameters<typeof elements>[0]) =>
  (await elements(page)).map((el) => [el.id, el.x, el.y]);

test('align three blocks and undo', async ({ page }) => {
  await load(page, [rect('a', 60, 60), rect('b', 260, 160), rect('c', 460, 260)]);
  await click(page, 100, 90);
  await click(page, 300, 190, true);
  await click(page, 500, 290, true);
  expect(new Set(await selection(page))).toEqual(new Set(['a', 'b', 'c']));

  await rightClick(page, 300, 190);
  await item(page, 'Align').click();
  await item(page, 'Left').click();
  await expect(menus(page)).toHaveCount(0);
  await expect
    .poll(() => xs(page))
    .toEqual([
      ['a', 60, 60],
      ['b', 60, 160],
      ['c', 60, 260],
    ]);

  await rightClick(page, 100, 190);
  await item(page, 'Align').click();
  await item(page, 'Top').click();
  await expect
    .poll(() => xs(page))
    .toEqual([
      ['a', 60, 60],
      ['b', 60, 60],
      ['c', 60, 60],
    ]);

  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(() => xs(page))
    .toEqual([
      ['a', 60, 60],
      ['b', 60, 160],
      ['c', 60, 260],
    ]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(() => xs(page))
    .toEqual([
      ['a', 60, 60],
      ['b', 260, 160],
      ['c', 460, 260],
    ]);
});

test('distribute horizontally evens out the gaps', async ({ page }) => {
  await load(page, [rect('a', 60, 60), rect('b', 200, 160), rect('c', 460, 260)]);
  // Right to left, so the quick-settings bubble of the blocks picked so far is clear of the next.
  for (const [x, y, shift] of [
    [500, 290, false],
    [240, 190, true],
    [100, 90, true],
  ] as const) {
    await click(page, x, y, shift);
  }
  await rightClick(page, 240, 190);
  await item(page, 'Distribute').click();
  await item(page, 'Horizontally').click();
  // Span 60..560 holds 300 px of blocks: gaps of 100.
  await expect.poll(async () => (await elements(page)).map((el) => el.x)).toEqual([60, 260, 460]);
});

test('group with Ctrl/Cmd + G: a click selects both, they move together; ungroup again', async ({
  page,
}) => {
  await load(page, [rect('a', 60, 60), rect('b', 260, 60), rect('c', 460, 260)]);
  await click(page, 100, 90);
  await click(page, 300, 90, true);
  await page.keyboard.press('ControlOrMeta+g');
  await expect
    .poll(async () => (await elements(page)).map((el) => !!el.groupId))
    .toEqual([true, true, false]);
  await click(page, 500, 290);
  await click(page, 100, 90);
  expect(new Set(await selection(page))).toEqual(new Set(['a', 'b']));
  await page.keyboard.press('ArrowDown');
  await expect.poll(async () => (await elements(page)).map((el) => el.y)).toEqual([61, 61, 260]);

  await rightClick(page, 300, 91);
  await item(page, 'Ungroup').click();
  await expect.poll(async () => (await elements(page)).some((el) => el.groupId)).toBe(false);
  await click(page, 500, 290);
  await click(page, 100, 91);
  expect(await selection(page)).toEqual(['a']);

  await click(page, 300, 91, true);
  await rightClick(page, 300, 91);
  await item(page, 'Group').click();
  await expect.poll(async () => (await elements(page)).filter((el) => el.groupId).length).toBe(2);
});
