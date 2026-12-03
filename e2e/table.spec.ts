import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const textarea = (page: Page) => canvas(page).locator('textarea[data-devella-text-editor]');

// Free layout, no sheets, viewport at the origin: a canvas point is a world point.
const empty = {
  schemaVersion: 2,
  id: 'doc_table',
  title: 'Tables',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [],
  assets: {},
};

interface Table {
  id: string;
  type: 'table';
  x: number;
  y: number;
  cells: string[][];
  colWidths: number[];
  header: boolean;
}

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const tables = (page: Page): Promise<Table[]> =>
  canvas(page).evaluate((el: DevellaCanvas) =>
    JSON.parse(JSON.stringify(el.getDocument()?.elements.filter((e) => e.type === 'table') ?? [])),
  );

// The tables in the autosaved document: what a reload brings back.
const storedTables = (page: Page): Promise<Table[]> =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open('devella-autosave', 1);
        open.onsuccess = () => {
          const get = open.result
            .transaction('documents')
            .objectStore('documents')
            .get('playground');
          get.onsuccess = () => {
            open.result.close();
            const elements: { type: string }[] = get.result?.document?.elements ?? [];
            resolve(JSON.parse(JSON.stringify(elements.filter((e) => e.type === 'table'))));
          };
        };
      }),
  );

async function at(page: Page, x: number, y: number) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  return { x: box.x + x, y: box.y + y };
}

async function click(page: Page, x: number, y: number) {
  const p = await at(page, x, y);
  await page.mouse.click(p.x, p.y);
}

/** The text drawn in cell `row`, `col` of table `id`, one entry per line. */
const cellLines = (page: Page, id: string, row: number, col: number) =>
  svg(page).locator(`[data-id="${id}"] [data-part="${row}:${col}"] tspan`).allTextContents();

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, empty);
  await frame(page);
});

test('build a 3 × 3 table with Tab, resize a column, toggle the header, undo and reload', async ({
  page,
}) => {
  await click(page, 600, 500); // focus the canvas, so its keys work
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('table'));
  await click(page, 200, 150);
  await expect(textarea(page)).toBeFocused();
  await expect(textarea(page)).toHaveAttribute('aria-label', 'Table cell, row 1, column 1');

  const words = ['Name', 'Type', 'Note', 'id', 'int', 'key', 'title', 'text', 'shown'];
  for (const [i, word] of words.entries()) {
    if (i > 0) await page.keyboard.press('Tab');
    await page.keyboard.type(word);
  }
  // Typing goes into the last cell, under the textarea; the other cells are drawn.
  const [made] = await tables(page);
  if (!made) throw new Error('no table');
  expect(made).toMatchObject({ x: 180, y: 130, colWidths: [150, 150, 150], header: true });
  await expect(textarea(page)).toHaveAttribute('aria-label', 'Table cell, row 3, column 3');
  await expect.poll(() => cellLines(page, made.id, 1, 1)).toEqual(['int']);
  await expect(svg(page).locator(`[data-id="${made.id}"] [data-part="2:2"]`)).toHaveAttribute(
    'visibility',
    'hidden',
  );

  await page.keyboard.press('Escape');
  await expect(textarea(page)).toBeHidden();
  await frame(page);
  expect((await tables(page))[0]?.cells).toEqual([
    ['Name', 'Type', 'Note'],
    ['id', 'int', 'key'],
    ['title', 'text', 'shown'],
  ]);
  await expect.poll(() => cellLines(page, made.id, 2, 2)).toEqual(['shown']);
  await expect(svg(page).locator(`[data-id="${made.id}"] [data-header]`)).toHaveCount(1);

  // The table is selected: the border between the first two columns (x 330) drags.
  const border = await at(page, 330, 160);
  await page.mouse.move(border.x, border.y);
  await expect(svg(page)).toHaveCSS('cursor', 'col-resize');
  await page.mouse.down();
  await page.mouse.move(border.x + 25, border.y, { steps: 3 });
  await page.mouse.move(border.x + 50, border.y, { steps: 3 });
  await page.mouse.up();
  expect((await tables(page))[0]).toMatchObject({ x: 180, colWidths: [200, 150, 150] });

  // The header row off (the bubble and context menu, later, call this).
  await canvas(page).evaluate(
    (el: DevellaCanvas, id) => el.editor?.setTableHeader(id, { header: false }),
    made.id,
  );
  await frame(page);
  await expect(svg(page).locator(`[data-id="${made.id}"] [data-header]`)).toHaveCount(0);

  // Undo turns it back on; the column keeps its new width.
  await svg(page).focus();
  await page.keyboard.press('ControlOrMeta+z');
  await frame(page);
  await expect(svg(page).locator(`[data-id="${made.id}"] [data-header]`)).toHaveCount(1);
  const expected = await tables(page);
  expect(expected[0]).toMatchObject({ header: true, colWidths: [200, 150, 150] });

  // Autosaved, so it comes back after a reload. Undo can bring back the very document autosave
  // has already written (when the header change and the undo fall within one change delay), and
  // then no save follows: wait for the stored record, not for a save event.
  await expect.poll(() => storedTables(page)).toEqual(expected);
  await page.reload();
  await expect(svg(page)).toHaveCount(1);
  await expect.poll(() => tables(page)).toEqual(expected);
  await expect(svg(page).locator(`[data-id="${made.id}"] [data-header]`)).toHaveCount(1);
  await expect.poll(() => cellLines(page, made.id, 0, 2)).toEqual(['Note']);
});

test('double-click types into a cell; Shift + Tab goes back; Tab on the last cell adds a row', async ({
  page,
}) => {
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = {
      ...d,
      elements: [
        {
          id: 't',
          type: 'table',
          parentId: null,
          x: 100,
          y: 100,
          rotation: 0,
          z: 0,
          locked: false,
          cells: [
            ['A', 'B'],
            ['1', '2'],
          ],
          colWidths: [160, 160],
          header: true,
          headerFill: '#e8e2ff',
          stroke: 'auto',
          strokeStyle: 'neat',
          seed: 1,
          style: {
            font: 'Patrick Hand',
            fontSize: 24,
            color: 'auto',
            align: 'left',
            lineHeight: 1.3,
          },
        },
      ],
    };
  }, empty);
  await expect(svg(page).locator('[data-id="t"] [data-part="1:1"]')).toBeVisible();
  // Cell (1, 1) spans x 260 to 420; the header row is 47.2 px high (24 × 1.3 + 16), so row 1
  // starts at y 147.2. The point comes from the model: the node is redrawn once fonts load.
  const second = await at(page, 280, 170);
  await page.mouse.dblclick(second.x, second.y);
  await expect(textarea(page)).toBeFocused();
  await expect(textarea(page)).toHaveValue('2');
  await page.keyboard.press('Shift+Tab');
  await expect(textarea(page)).toHaveValue('1');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(textarea(page)).toHaveValue('');
  await page.keyboard.type('3');
  await page.keyboard.press('Escape');
  await expect(textarea(page)).toBeHidden();
  await expect
    .poll(async () => (await tables(page))[0]?.cells)
    .toEqual([
      ['A', 'B'],
      ['1', '2'],
      ['3', ''],
    ]);
  await svg(page).focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(async () => (await tables(page))[0]?.cells)
    .toEqual([
      ['A', 'B'],
      ['1', '2'],
    ]);
});
