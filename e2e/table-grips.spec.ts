// Dragging table rows and columns by their grips (#217): hover a cell, drag its row's grip down
// and its column's grip right, undo; Esc drops a drag; a finger taps a cell and drags its grip.

import { type CDPSession, expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { canvas, elements, load, svg } from './arrange-helpers';

const cellPart = (page: Page, row: number, col: number) =>
  svg(page).locator(`[data-id="t"] [data-part="${row}:${col}"]`);
const grip = (page: Page, name: string) => svg(page).locator(`[data-table-grip="${name}"]`);

const table = {
  id: 't',
  parentId: null,
  rotation: 0,
  z: 0,
  locked: false,
  type: 'table',
  x: 200,
  y: 200,
  cells: [
    ['Name', 'Type'],
    ['a', 'int'],
    ['b', 'text'],
    ['c', 'bool'],
  ],
  colWidths: [120, 160],
  header: true,
  headerFill: '#e8e2ff',
  stroke: 'auto',
  strokeStyle: 'neat',
  seed: 1,
  style: { font: 'Patrick Hand', fontSize: 20, color: 'auto', align: 'left', lineHeight: 1.3 },
};

const cells = async (page: Page) =>
  ((await elements(page)).find((el) => el.id === 't') as unknown as { cells: string[][] }).cells;
const undo = (page: Page) => canvas(page).evaluate((el: DevellaCanvas) => el.editor?.undo());

async function middle(page: Page, name: string) {
  const box = await grip(page, name).boundingBox();
  if (!box) throw new Error(`no grip ${name}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function below(page: Page, row: number, col: number, by: number) {
  const box = await cellPart(page, row, col).boundingBox();
  if (!box) throw new Error(`no cell ${row}:${col}`);
  return { x: box.x + box.width / 2, y: box.y + box.height + by };
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await load(page, [table]);
  await expect(cellPart(page, 1, 0)).toBeVisible();
  await cellPart(page, 1, 0).click();
});

test('drag a row down and a column right by their grips; undo', async ({ page }) => {
  // The hovered cell's row and column show a grip; the header row never does.
  await cellPart(page, 2, 1).hover();
  await expect(grip(page, 'row:2')).toHaveCount(1);
  await expect(grip(page, 'column:1')).toHaveCount(1);
  await cellPart(page, 0, 1).hover();
  await expect(grip(page, 'column:1')).toHaveCount(1);
  await expect(svg(page).locator('[data-table-grip^="row"]')).toHaveCount(0);

  // Row 1 ("a") under the last row.
  await cellPart(page, 1, 0).hover();
  const row = await middle(page, 'row:1');
  await page.mouse.move(row.x, row.y);
  await page.mouse.down();
  const end = await below(page, 3, 0, 4);
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await expect(svg(page).locator('[data-table-drop="row:4"]')).toHaveCount(1);
  await page.mouse.up();
  await expect(svg(page).locator('[data-table-drop]')).toHaveCount(0);
  expect((await cells(page)).map((r) => r[0])).toEqual(['Name', 'b', 'c', 'a']);

  // Column 0 right of column 1.
  await cellPart(page, 1, 0).hover();
  const col = await middle(page, 'column:0');
  await page.mouse.move(col.x, col.y);
  await page.mouse.down();
  // Column 0 is 120 px wide and column 1 160 px: 300 px right is past the table's last gap.
  await page.mouse.move(col.x + 300, col.y + 40, { steps: 8 });
  await expect(svg(page).locator('[data-table-drop="column:2"]')).toHaveCount(1);
  await page.mouse.up();
  expect((await cells(page))[0]).toEqual(['Type', 'Name']);

  // Two drags, two undo steps.
  await undo(page);
  await undo(page);
  expect(await cells(page)).toEqual(table.cells);
});

test('Esc during a drag moves nothing', async ({ page }) => {
  await cellPart(page, 1, 0).hover();
  const row = await middle(page, 'row:1');
  await page.mouse.move(row.x, row.y);
  await page.mouse.down();
  const end = await below(page, 3, 0, 4);
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await expect(svg(page).locator('[data-table-drop="row:4"]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(svg(page).locator('[data-table-drop]')).toHaveCount(0);
  await page.mouse.up();
  expect(await cells(page)).toEqual(table.cells);
});

test.describe('on a touch screen', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'touch input by CDP: Chromium only');
  test.use({ hasTouch: true });

  type Point = { x: number; y: number };
  const touch = (cdp: CDPSession, type: string, at: Point[]) =>
    cdp.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints: at.map((p) => ({ ...p, id: 1 })),
    });

  test('a tap shows the cell’s grips; one finger drags the row', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    const cell = await cellPart(page, 3, 0).boundingBox();
    if (!cell) throw new Error('no cell');
    const tap = { x: cell.x + 10, y: cell.y + cell.height / 2 };
    await touch(cdp, 'touchStart', [tap]);
    await touch(cdp, 'touchEnd', []);
    await expect(grip(page, 'row:3')).toHaveCount(1);

    const from = await middle(page, 'row:3');
    const to = await below(page, 0, 0, 4);
    await touch(cdp, 'touchStart', [from]);
    for (let i = 1; i <= 8; i++) {
      await touch(cdp, 'touchMove', [
        { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 },
      ]);
    }
    await expect(svg(page).locator('[data-table-drop="row:1"]')).toHaveCount(1);
    await touch(cdp, 'touchEnd', []);
    await expect
      .poll(async () => (await cells(page)).map((r) => r[0]))
      .toEqual(['Name', 'c', 'a', 'b']);
  });
});
