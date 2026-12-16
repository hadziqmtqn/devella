// The settings panel's rows for each kind of block and for a tool, as the prototype has them
// (#133): each test opens the panel and changes something with it.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const panel = (page: Page) => canvas(page).getByRole('complementary', { name: 'Settings' });
const bubble = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Quick settings' });
const strip = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tool settings' });
const row = (page: Page, id: string) => panel(page).locator(`[data-row="${id}"]`);
const inRow = (page: Page, id: string, name: string | RegExp) =>
  row(page, id).getByRole('button', { name, exact: true });

const style = { font: 'Patrick Hand', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 };
const base = { parentId: null, rotation: 0, z: 0, locked: false };
const text = (id: string, x: number, y: number) => ({
  ...base,
  id,
  type: 'text',
  x,
  y,
  text: 'Hello there',
  style,
  width: 200,
  autoWidth: false,
});
const rect = (id: string, x: number, y: number, parentId: string | null = null) => ({
  ...base,
  parentId,
  id,
  type: 'shape',
  shape: 'rect',
  x,
  y,
  width: 160,
  height: 100,
  stroke: '#2f6fd6',
  fill: '#fde4ec',
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
  label: { text: 'Box', style, verticalAlign: 'middle' },
});
const arrow = (id: string) => ({
  ...base,
  id,
  type: 'shape',
  shape: 'arrow',
  x: 200,
  y: 700,
  width: 240,
  height: 0,
  stroke: 'auto',
  fill: null,
  strokeStyle: 'neat',
  wobble: 0,
  seed: 2,
});
const table = (id: string) => ({
  ...base,
  id,
  type: 'table',
  x: 500,
  y: 300,
  cells: [
    ['A', 'B'],
    ['1', '2'],
  ],
  colWidths: [120, 120],
  header: true,
  headerFill: '#e8e2ff',
  stroke: 'auto',
  strokeStyle: 'neat',
  seed: 1,
  style,
});
const todo = (id: string) => ({
  ...base,
  id,
  type: 'todo',
  x: 500,
  y: 520,
  title: 'Plan',
  items: [
    { text: 'Write', done: true },
    { text: 'Test', done: false },
  ],
  width: 280,
  color: '#fff2b8',
  style,
});
const sheet = {
  id: 'p1',
  name: 'Page 1',
  x: 900,
  y: 120,
  width: 300,
  height: 400,
  paper: { color: '#fffdf9', template: 'blank', spacing: 28, lineColor: '#d8d4ea' },
  order: 0,
};

const ELEMENTS = [
  text('t1', 200, 200),
  rect('s1', 200, 400),
  rect('s2', 50, 80, 'p1'),
  arrow('l1'),
  table('b1'),
  todo('d1'),
];

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const element = (page: Page, id: string) =>
  canvas(page).evaluate(
    (el: DevellaCanvas, id) =>
      JSON.parse(JSON.stringify(el.getDocument()?.elements.find((e) => e.id === id) ?? null)),
    id,
  );

// Selects `ids` and opens the panel from the bubble's ⋯.
async function open(page: Page, ids: string[]) {
  await canvas(page).evaluate((el: DevellaCanvas, ids) => el.editor?.setSelection(ids), ids);
  await bubble(page).getByRole('button', { name: 'More settings' }).click();
  await expect(panel(page)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect(svg(page)).toBeVisible();
  await canvas(page).evaluate(
    (el: DevellaCanvas, { elements, sheet }) => {
      el.document = {
        schemaVersion: 2,
        id: 'doc_rows',
        title: 'Rows',
        layout: { mode: 'free', notebookGap: 48 },
        viewport: { x: 0, y: 0, zoom: 1 },
        canvas: { color: null, template: 'blank' },
        sheets: [sheet],
        elements,
        assets: {},
      } as never;
    },
    { elements: ELEMENTS as unknown[], sheet },
  );
  await frame(page);
  await frame(page);
});

test('text: alignment, bold and a custom ink', async ({ page }) => {
  await open(page, ['t1']);
  await expect(row(page, 'ink')).toContainText('Ink color');
  await inRow(page, 'align-text', 'Align center').click();
  expect((await element(page, 't1')).style.align).toBe('center');
  await expect(inRow(page, 'align-text', 'Align center')).toHaveAttribute('aria-pressed', 'true');
  await row(page, 'format').getByRole('button', { name: /^Bold/ }).click();
  await expect.poll(async () => (await element(page, 't1')).text).toContain('**');
  // A custom ink comes from "+" under the unfolded row, which saves it as a favourite too.
  await row(page, 'ink').getByRole('button', { name: 'Show all colors' }).click();
  await row(page, 'ink').locator('input[type="color"]').fill('#123456');
  await expect.poll(async () => (await element(page, 't1')).style.color).toBe('#123456');
  await expect(row(page, 'ink').locator('[data-id="ink-#123456"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('shape: edges, sloppiness and the label’s handwriting feel', async ({ page }) => {
  await open(page, ['s1']);
  await expect(row(page, 'ink')).toContainText('Stroke');
  await row(page, 'sloppiness').getByRole('button').last().click();
  expect((await element(page, 's1')).strokeStyle).toBe('hand');
  await inRow(page, 'handwriting', 'Natural').click();
  expect((await element(page, 's1')).label.style.natural).toBe(true);
});

test('line: line type, line shape and its hint', async ({ page }) => {
  await open(page, ['l1']);
  await expect(row(page, 'font')).toHaveCount(0);
  await inRow(page, 'route', 'Elbow line (square)').click();
  expect((await element(page, 'l1')).route).toBe('elbow');
  await expect(row(page, 'curve-hint')).toBeVisible();
  await inRow(page, 'line-type', 'Plain line').click();
  expect((await element(page, 'l1')).shape).toBe('line');
});

test('table: line and text color, add a row, hide the header row', async ({ page }) => {
  await open(page, ['b1']);
  await expect(row(page, 'ink')).toContainText('Line and text color');
  await expect(row(page, 'table-hint')).toContainText('Click a cell to select it');
  await inRow(page, 'table-structure', 'Add row').click();
  expect((await element(page, 'b1')).cells).toHaveLength(3);
  await inRow(page, 'header-row', 'Hide the header row').click();
  expect((await element(page, 'b1')).header).toBe(false);
});

test('table: click a cell, move it with the arrows, delete its row and column, undo', async ({
  page,
}) => {
  await open(page, ['b1']);
  const delRow = inRow(page, 'table-delete', 'Delete the active cell’s row');
  const delCol = inRow(page, 'table-delete', 'Delete the active cell’s column');
  // No active cell yet: both off.
  await expect(delRow).toBeDisabled();
  await expect(delCol).toBeDisabled();

  // Cell row 0, column 1 of the table at 500, 300 (columns 120 px wide).
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.click(box.x + 680, box.y + 312);
  const cell = () => canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getActiveTableCell());
  expect(await cell()).toEqual({ id: 'b1', row: 0, col: 1 });
  await frame(page);
  await expect(svg(page).locator('[data-active-cell="0:1"]')).toHaveCount(1);
  await page.keyboard.press('ArrowDown');
  expect(await cell()).toEqual({ id: 'b1', row: 1, col: 1 });
  await expect(svg(page).locator('[data-active-cell="1:1"]')).toHaveCount(1);
  expect((await element(page, 'b1')).x).toBe(500); // the arrow moved the cell, not the table

  await expect(delRow).toBeEnabled();
  await delRow.click();
  expect((await element(page, 'b1')).cells).toEqual([['A', 'B']]);
  // The cell moves up into the row left; that last row can't go.
  expect(await cell()).toEqual({ id: 'b1', row: 0, col: 1 });
  await expect(delRow).toBeDisabled();
  await delCol.click();
  expect((await element(page, 'b1')).cells).toEqual([['A']]);
  expect(await cell()).toEqual({ id: 'b1', row: 0, col: 0 });

  // Each delete is one undo step.
  await svg(page).focus();
  await page.keyboard.press('ControlOrMeta+z');
  expect((await element(page, 'b1')).cells).toEqual([['A', 'B']]);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await element(page, 'b1')).cells).toEqual([
    ['A', 'B'],
    ['1', '2'],
  ]);
});

test('table: insert beside the active cell from the panel and the bubble, undo', async ({
  page,
}) => {
  await open(page, ['b1']);
  const above = inRow(page, 'table-insert', 'Insert a row above the active cell');
  const below = inRow(page, 'table-insert', 'Insert a row below the active cell');
  // No active cell yet: off, and the bubble still has Add row and Add column.
  await expect(above).toBeDisabled();
  await expect(below).toBeDisabled();
  await expect(bubble(page).getByRole('button', { name: 'Add row' })).toBeVisible();

  // Cell row 0, column 0 (the header row): nothing goes above it.
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.click(box.x + 560, box.y + 312);
  const cell = () => canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getActiveTableCell());
  expect(await cell()).toEqual({ id: 'b1', row: 0, col: 0 });
  await expect(above).toBeDisabled();
  await expect(below).toBeEnabled();
  await page.keyboard.press('ArrowDown');
  expect(await cell()).toEqual({ id: 'b1', row: 1, col: 0 });

  // Panel: a row above. The cell stays on its cell, now one row down.
  await above.click();
  expect((await element(page, 'b1')).cells).toEqual([
    ['A', 'B'],
    ['', ''],
    ['1', '2'],
  ]);
  expect(await cell()).toEqual({ id: 'b1', row: 2, col: 0 });
  await expect(svg(page).locator('[data-active-cell="2:0"]')).toHaveCount(1);

  // Bubble: its inserts replace Add row and Add column while a cell is active.
  await expect(bubble(page).getByRole('button', { name: 'Add row' })).toHaveCount(0);
  await bubble(page)
    .getByRole('button', { name: 'Insert a column left of the active cell' })
    .click();
  expect((await element(page, 'b1')).cells).toEqual([
    ['', 'A', 'B'],
    ['', '', ''],
    ['', '1', '2'],
  ]);
  expect(await cell()).toEqual({ id: 'b1', row: 2, col: 1 });

  // Each insert is one undo step.
  await svg(page).focus();
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  expect((await element(page, 'b1')).cells).toEqual([
    ['A', 'B'],
    ['1', '2'],
  ]);
});

test('to-do: check style, add a task and clear the done ones', async ({ page }) => {
  await open(page, ['d1']);
  await row(page, 'check-style').getByRole('button').last().click();
  expect((await element(page, 'd1')).checkStyle).toBe('box');
  await inRow(page, 'tasks', 'Remove completed tasks').click();
  expect((await element(page, 'd1')).items.map((i: { text: string }) => i.text)).toEqual(['Test']);
});

test('a mixed selection: every kind’s rows, Align blocks, Distribute and Group', async ({
  page,
}) => {
  await open(page, ['t1', 's1', 'b1']);
  await expect(panel(page).getByRole('heading')).toHaveText('3 elements selected');
  await expect(row(page, 'format')).toBeVisible();
  await expect(row(page, 'shape')).toBeVisible();
  await expect(row(page, 'align')).toContainText('Align blocks');
  await inRow(page, 'align', 'Align left').click();
  const xs = await Promise.all(['t1', 's1', 'b1'].map(async (id) => (await element(page, id)).x));
  expect(new Set(xs).size).toBe(1);
  await inRow(page, 'group', /^Group/).click();
  const group = (await element(page, 't1')).groupId;
  expect(group).toBeTruthy();
  expect((await element(page, 'b1')).groupId).toBe(group);
});

test('one block on a page: align on the page and rotate', async ({ page }) => {
  await open(page, ['s2']);
  await expect(row(page, 'align')).toContainText('Align on the page');
  await inRow(page, 'align', 'Align right').click();
  const el = await element(page, 's2');
  // A block on a page is placed in the page's coordinates.
  expect(el.x + el.width).toBeCloseTo(sheet.width);
  await expect(row(page, 'rotation')).toContainText('Rotation · 0°');
  await inRow(page, 'rotation', 'Rotate 15° right').click();
  expect((await element(page, 's2')).rotation).toBe(15);
  await expect(row(page, 'rotation')).toContainText('Rotation · 15°');
  await inRow(page, 'rotation', '0°').click();
  expect((await element(page, 's2')).rotation).toBe(0);
});

test('footer: bring to front, duplicate and delete', async ({ page }) => {
  await open(page, ['t1']);
  await inRow(page, 'footer', 'Bring to front').click();
  const zs = await canvas(page).evaluate((el: DevellaCanvas) =>
    (el.getDocument()?.elements ?? []).map((e) => e.z),
  );
  expect((await element(page, 't1')).z).toBe(Math.max(...zs));
  await inRow(page, 'footer', /^Duplicate/).click();
  await expect
    .poll(() => canvas(page).evaluate((el: DevellaCanvas) => el.getDocument()?.elements.length))
    .toBe(ELEMENTS.length + 1);
  await open(page, ['t1']);
  await row(page, 'footer')
    .getByRole('button', { name: /^Delete/ })
    .click();
  expect(await element(page, 't1')).toBeNull();
});

test('a tool: the sticky note keeps a pin and its colour for the next note', async ({ page }) => {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('note'));
  await expect(strip(page)).toBeVisible();
  await strip(page).getByRole('button', { name: 'More settings' }).click();
  await expect(panel(page).getByRole('heading')).toHaveText('New sticky note');
  await expect(row(page, 'footer')).toHaveCount(0);
  await inRow(page, 'attached', 'A push pin at the top').click();
  await row(page, 'note-color').getByRole('button').nth(1).click();
  const options = await canvas(page).evaluate((el: DevellaCanvas) =>
    JSON.parse(JSON.stringify(el.editor?.getToolOptions('note'))),
  );
  expect(options.pinned).toBe(true);
  await expect(inRow(page, 'attached', 'A push pin at the top')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
