// Reading mode's bar in an editor with no room for all of it (#324). The room for the page's name could
// not shrink, so Next and Done were pushed out past the bar's edge, and Done past the editor's. Now
// the name gets shorter and the buttons keep their size.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { canvas, type Insets, open, settled } from './reading-helpers';

const bar = (page: Page) => canvas(page).locator('.devella-read');

/** Where the bar and its parts are, px from the editor's left edge. */
const parts = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => {
    const find = (part: string) => {
      const found = el.shadowRoot?.querySelector<HTMLElement>(`.devella-read${part}`);
      if (!found) throw new Error(`no ${part}`);
      return found;
    };
    const box = (part: string) => {
      const { left, right } = find(part).getBoundingClientRect();
      return { left, right };
    };
    const name = find('-name');
    return {
      bar: box(''),
      previous: box(' [data-read-turn="previous"]'),
      info: box('-info'),
      name: { ...box('-name'), text: name.textContent, cut: name.scrollWidth > name.clientWidth },
      position: box('-position'),
      next: box(' [data-read-turn="next"]'),
      done: box(' [data-read-done]'),
    };
  });
type Parts = Awaited<ReturnType<typeof parts>>;

async function read(page: Page) {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.enterReadingMode());
  await expect(bar(page)).toBeVisible();
  await settled(page);
}
async function turnToLongName(page: Page) {
  await bar(page).getByRole('button', { name: 'Next page' }).click();
  await expect(bar(page).locator('.devella-read-position')).toHaveText('2 / 2');
}

/** The parts stand in a row inside the bar, which keeps `left` and `right` of the editor clear. */
function expectInside(at: Parts, width: number, { left = 0, right = 0 }: Insets = {}) {
  expect(at.bar.left).toBeGreaterThanOrEqual(left + 7.5);
  expect(at.bar.right).toBeLessThanOrEqual(width - right - 7.5);
  // The bar's own padding stays free at both ends.
  expect(at.previous.left).toBeGreaterThanOrEqual(at.bar.left + 6);
  expect(at.info.left).toBeGreaterThanOrEqual(at.previous.right);
  expect(at.next.left).toBeGreaterThanOrEqual(at.info.right);
  expect(at.done.left).toBeGreaterThanOrEqual(at.next.right);
  expect(at.done.right).toBeLessThanOrEqual(at.bar.right - 6);
  // The buttons are as wide as ever.
  expect(at.previous.right - at.previous.left).toBeCloseTo(38, 0);
  expect(at.next.right - at.next.left).toBeCloseTo(38, 0);
}

/** The name is wholly in its room, from its first letter on, and "…" stands for the rest. */
function expectShortened({ name, info }: Parts) {
  expect(name.text).toBe('A page with a name too long for the bar');
  expect(name.cut).toBe(true);
  expect(name.left).toBeGreaterThanOrEqual(info.left);
  expect(name.right).toBeLessThanOrEqual(info.right);
}

/** Presses Done near its right edge, which used to be cut off. */
async function pressDone(page: Page) {
  const { done } = await parts(page);
  const box = await bar(page).boundingBox();
  if (!box) throw new Error('no bar');
  await page.mouse.click(done.right - 4, box.y + box.height / 2);
  await expect(bar(page)).toBeHidden();
}

for (const width of [260, 280, 300, 316]) {
  test(`${width} px: the buttons stay in the bar, and all of Done closes it`, async ({ page }) => {
    await open(page, [width, 640]);
    await read(page);
    expectInside(await parts(page), width);
    // A page further on, whose name is longer.
    await turnToLongName(page);
    const second = await parts(page);
    expectInside(second, width);
    expectShortened(second);

    await bar(page).getByRole('button', { name: 'Previous page' }).click();
    await expect(bar(page).locator('.devella-read-name')).toHaveText('Intro');
    await pressDone(page);
  });
}

test('the same in the room a host’s bars leave in a wider editor', async ({ page }) => {
  const insets = { left: 60, right: 60 };
  await open(page, [390, 800], { insets });
  await read(page);
  expectInside(await parts(page), 390, insets);
  await turnToLongName(page);
  const second = await parts(page);
  expectInside(second, 390, insets);
  expectShortened(second);
  await pressDone(page);
});

// Too narrow for the number as well: it is shortened like the name, and does not push it aside.
test('240 px: the number of a notebook with many pages stays in its room too', async ({ page }) => {
  await open(page, [240, 640], { pages: 120 });
  await read(page);
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setReadingPage(119));
  await expect(bar(page).locator('.devella-read-position')).toHaveText('120 / 120');
  await settled(page);
  const last = await parts(page);
  expectInside(last, 240);
  expectShortened(last);
  expect(last.position.left).toBeGreaterThanOrEqual(last.info.left);
  expect(last.position.right).toBeLessThanOrEqual(last.info.right);
  await pressDone(page);
});

// Where the bar has its full size, the name's room is what it was: 120 px, and up to 180 px for a long
// name in a wide editor, with 6 px at its sides.
for (const [width, short, long] of [
  [330, 132, 132],
  [390, 132, 132],
  [1280, 132, 192],
] as const) {
  test(`${width} px: the name has its full room, and a long one ends in “…”`, async ({ page }) => {
    await open(page, [width, 640]);
    await read(page);
    const first = await parts(page);
    expectInside(first, width);
    expect(first.info.right - first.info.left).toBeCloseTo(short, 0);
    expect(first.name.cut).toBe(false);

    await turnToLongName(page);
    const second = await parts(page);
    expectInside(second, width);
    expect(second.info.right - second.info.left).toBeCloseTo(long, 0);
    expectShortened(second);
  });
}
