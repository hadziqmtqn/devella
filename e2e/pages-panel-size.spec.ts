// The Pages panel (#188, prototype 11 Dec): 284 px wide with the tabs, the count and the cover and
// + buttons in one row; at most 460 px tall, its list scrolling inside while the head stays; a
// page clicked in the list is centred right of the panel. The Outline's empty text names the
// format bubble.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const panel = (page: Page) => canvas(page).locator('.devella-pages');
type Box = { x: number; y: number; width: number; height: number };

async function open(page: Page, pages: number) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await canvas(page).evaluate((el: DevellaCanvas, pages) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    const doc = editor.getDocument();
    editor.load({ ...doc, elements: [], sheets: doc.sheets.slice(0, 1) });
    for (let i = 1; i < pages; i++) editor.addSheet({ like: doc.sheets[0]?.id });
  }, pages);
  await canvas(page).locator('.devella-pages-toggle').click();
  await expect(panel(page)).toBeVisible();
}

test('284 px wide, the head in one row, at most 460 px tall with the list scrolling', async ({
  page,
}) => {
  await open(page, 12);
  const box = (await panel(page).boundingBox()) as Box;
  expect(Math.round(box.width)).toBe(284);
  expect(box.height).toBeLessThanOrEqual(460.5);
  // Tabs, count, cover and + on one line, inside the panel.
  const head = canvas(page).locator('.devella-pages-head');
  const items = await head
    .locator(':scope > *:visible')
    .evaluateAll((els) =>
      els
        .map((e) => e.getBoundingClientRect())
        .map((r) => ({ middle: r.top + r.height / 2, right: r.right })),
    );
  const middles = items.map((r) => r.middle);
  expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(2);
  for (const r of items) expect(r.right).toBeLessThanOrEqual(box.x + box.width - 4);
  // The list scrolls; the head does not move with it.
  const body = canvas(page).locator('.devella-pages-body:visible');
  const scroll = await body.evaluate((el) => el.scrollHeight > el.clientHeight);
  expect(scroll).toBe(true);
  const before = (await head.boundingBox()) as Box;
  await body.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  expect(((await head.boundingBox()) as Box).y).toBe(before.y);
});

test('a page clicked in the list is centred right of the panel', async ({ page }) => {
  await open(page, 3);
  await canvas(page).locator('.devella-page').nth(1).click();
  const p = (await panel(page).boundingBox()) as Box;
  const id = await canvas(page).locator('.devella-page').nth(1).getAttribute('data-page');
  const paper = canvas(page).locator(`svg.devella-canvas [data-sheet="${id}"] rect.paper`);
  const room = p.x + p.width + (1280 - p.x - p.width) / 2;
  // The viewport moves at once; the canvas draws it on the next frame, so wait for the paper.
  await expect
    .poll(async () => {
      const box = (await paper.boundingBox()) as Box;
      return Math.abs(box.x + box.width / 2 - room);
    })
    .toBeLessThan(2);
  expect(((await paper.boundingBox()) as Box).x).toBeGreaterThan(p.x + p.width);
});

test('the Outline without headings points to the format bubble', async ({ page }) => {
  await open(page, 1);
  await canvas(page).getByRole('tab', { name: 'Outline' }).click();
  await expect(canvas(page).locator('.devella-outline-empty')).toHaveText(
    'No headings yet. Pick a heading size in the format bubble and it shows up here.',
  );
});
