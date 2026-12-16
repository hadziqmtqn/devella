// Moving table rows and columns (#216): click a cell, move its row and column from the panel,
// with Alt + arrow and from the context menu; each move is one undo step.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { canvas, elements, item, load, menus, svg } from './arrange-helpers';

const panel = (page: Page) => canvas(page).getByRole('complementary', { name: 'Settings' });
const bubble = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Quick settings' });
const cellPart = (page: Page, row: number, col: number) =>
  svg(page).locator(`[data-id="t"] [data-part="${row}:${col}"]`);

const table = {
  id: 't',
  parentId: null,
  rotation: 0,
  z: 0,
  locked: false,
  type: 'table',
  x: 100,
  y: 100,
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

type Table = { cells: string[][]; colWidths: number[] };
const cells = async (page: Page) =>
  ((await elements(page)).find((el) => el.id === 't') as unknown as Table).cells;
const activeCell = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getActiveTableCell());
const undo = (page: Page) => canvas(page).evaluate((el: DevellaCanvas) => el.editor?.undo());

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await load(page, [table]);
  await expect(cellPart(page, 1, 0)).toBeVisible();
});

test('move a row and a column from the panel, with Alt + arrow and from the menu; undo', async ({
  page,
}) => {
  await cellPart(page, 1, 0).click();
  expect(await activeCell(page)).toEqual({ id: 't', row: 1, col: 0 });
  await bubble(page).getByRole('button', { name: 'More settings' }).click();
  await expect(panel(page)).toBeVisible();
  const move = (name: string) => panel(page).getByRole('button', { name, exact: true });

  // Row 1 is the first under the header, column 0 the first: up and left are off.
  await expect(move('Move the active cell’s row up')).toBeDisabled();
  await expect(move('Move the active cell’s column left')).toBeDisabled();
  await move('Move the active cell’s row down').click();
  expect((await cells(page)).map((r) => r[0])).toEqual(['Name', 'b', 'a', 'c']);
  expect(await activeCell(page)).toEqual({ id: 't', row: 2, col: 0 });
  await expect(svg(page).locator('[data-active-cell="2:0"]')).toHaveCount(1);

  // Alt + arrow: the active cell's row down, then its column right.
  await svg(page).focus();
  await page.keyboard.press('Alt+ArrowDown');
  expect((await cells(page)).map((r) => r[0])).toEqual(['Name', 'b', 'c', 'a']);
  await page.keyboard.press('Alt+ArrowRight');
  expect(await cells(page)).toEqual([
    ['Type', 'Name'],
    ['text', 'b'],
    ['bool', 'c'],
    ['int', 'a'],
  ]);
  expect(
    ((await elements(page)).find((el) => el.id === 't') as unknown as Table).colWidths,
  ).toEqual([160, 120]);
  expect(await activeCell(page)).toEqual({ id: 't', row: 3, col: 1 });
  // At the bottom edge nothing moves.
  await page.keyboard.press('Alt+ArrowDown');
  expect((await cells(page))[3]).toEqual(['int', 'a']);

  // The context menu moves the row under the pointer.
  await cellPart(page, 3, 1).click({ button: 'right' });
  await expect(menus(page)).toHaveCount(1);
  await item(page, 'Move').click();
  await expect(item(page, 'Row down')).toHaveAttribute('aria-disabled', 'true');
  await item(page, 'Row up').click();
  expect((await cells(page)).map((r) => r[1])).toEqual(['Name', 'b', 'a', 'c']);

  // Four moves, four undo steps.
  for (let i = 0; i < 4; i++) await undo(page);
  expect(await cells(page)).toEqual(table.cells);
});
