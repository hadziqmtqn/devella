import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const bar = (page: Page) => canvas(page).locator('.devella-read');
const book = (page: Page) => canvas(page).getByRole('button', { name: 'Read page by page' });
const position = (page: Page) => bar(page).locator('.devella-read-position');
const pageName = (page: Page) => bar(page).locator('.devella-read-name');

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const style = { font: 'Patrick Hand', fontSize: 22, color: 'auto', align: 'left', lineHeight: 1.3 };
const common = { rotation: 0, z: 0, locked: false };

const sheet = (id: string, name: string, order: number) => ({
  id,
  name,
  x: order * 900,
  y: 0,
  width: 794,
  height: 1123,
  paper: { color: '#fffdf9', template: 'blank', spacing: 24, lineColor: '#e2e5ee' },
  order,
});

// Three pages; the first has a to-do list, a checklist and a link to the third page, and a block
// on the canvas beside them that reading mode hides.
const notebook = {
  schemaVersion: 2,
  id: 'doc_reading',
  title: 'Reading',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 40, y: 40, zoom: 0.5 },
  canvas: { color: null, template: 'blank' },
  sheets: [sheet('p1', 'Intro', 0), sheet('p2', 'Middle', 1), sheet('p3', 'Last page', 2)],
  elements: [
    {
      ...common,
      id: 'todo',
      type: 'todo',
      parentId: 'p1',
      x: 80,
      y: 80,
      title: 'Plan',
      items: [{ text: 'Milk', done: false }],
      width: 300,
      color: '#ffffff',
      style,
    },
    {
      ...common,
      id: 'list',
      type: 'text',
      parentId: 'p1',
      x: 80,
      y: 400,
      text: '☐ Pack\n[Go to the end](#Last%20page)',
      style,
      width: 400,
      autoWidth: false,
    },
    {
      ...common,
      id: 'loose',
      type: 'text',
      parentId: null,
      x: -400,
      y: 80,
      text: 'On the canvas',
      style,
      width: 300,
      autoWidth: false,
    },
  ],
  assets: {},
};

async function center(page: Page, selector: string) {
  const node = svg(page).locator(selector).first();
  let box = null as Awaited<ReturnType<typeof node.boundingBox>>;
  await expect
    .poll(async () => {
      box = await node.boundingBox();
      return box !== null && box.width > 0;
    })
    .toBe(true);
  if (!box) throw new Error(`${selector} is not drawn`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const document = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => JSON.parse(JSON.stringify(el.document)));

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, notebook);
  await frame(page);
  // The book button is on once the document has pages.
  await expect(book(page)).toBeEnabled();
});

test('the book button opens one page without the editing chrome; Esc and Done leave', async ({
  page,
}) => {
  const toolbar = canvas(page).locator('.devella-toolbar');
  const watermark = canvas(page).locator('[data-devella-watermark]');
  await expect(toolbar).toBeVisible();
  await expect(bar(page)).toBeHidden();

  await book(page).click();
  await expect(bar(page)).toBeVisible();
  await expect(toolbar).toBeHidden();
  await expect(canvas(page).locator('.devella-zoom')).toBeHidden();
  await expect(watermark).toBeVisible();
  // Only the page being read: the others and the canvas's own blocks are hidden.
  await expect(svg(page).locator('[data-sheet="p1"]')).toBeVisible();
  await expect(svg(page).locator('[data-sheet="p2"]')).toBeHidden();
  await expect(svg(page).locator('[data-id="loose"]')).toBeHidden();
  await expect(pageName(page)).toHaveText('Intro');
  await expect(position(page)).toHaveText('1 / 3');

  // The page is fitted: whole, centred.
  const paper = await svg(page).locator('[data-sheet="p1"] rect.paper').boundingBox();
  const area = await svg(page).boundingBox();
  if (!paper || !area) throw new Error('not laid out');
  expect(paper.y).toBeGreaterThanOrEqual(area.y);
  expect(paper.y + paper.height).toBeLessThanOrEqual(area.y + area.height);
  expect(paper.x + paper.width / 2).toBeCloseTo(area.x + area.width / 2, 0);

  await page.keyboard.press('Escape');
  await expect(bar(page)).toBeHidden();
  await expect(toolbar).toBeVisible();
  await expect(svg(page).locator('[data-sheet="p2"]')).toBeVisible();
  expect((await document(page)).viewport).toEqual(notebook.viewport);

  await book(page).click();
  await expect(bar(page)).toBeVisible();
  await bar(page).getByRole('button', { name: 'Done' }).click();
  await expect(bar(page)).toBeHidden();
  await expect(toolbar).toBeVisible();
});

test('read through three pages with keys and taps', async ({ page }) => {
  await book(page).click();
  await expect(position(page)).toHaveText('1 / 3');

  await page.keyboard.press('ArrowRight');
  await expect(position(page)).toHaveText('2 / 3');
  await expect(pageName(page)).toHaveText('Middle');
  await expect(svg(page).locator('[data-sheet="p2"]')).toBeVisible();
  await expect(svg(page).locator('[data-sheet="p1"]')).toBeHidden();
  await page.keyboard.press('Space');
  await expect(position(page)).toHaveText('3 / 3');
  await page.keyboard.press('ArrowRight'); // the last page stays
  await expect(position(page)).toHaveText('3 / 3');
  await expect(bar(page).getByRole('button', { name: 'Next page' })).toBeDisabled();
  await page.keyboard.press('PageUp');
  await expect(position(page)).toHaveText('2 / 3');
  await page.keyboard.press('ArrowLeft');
  await expect(position(page)).toHaveText('1 / 3');
  await page.keyboard.press('PageDown');
  await expect(position(page)).toHaveText('2 / 3');
  await page.keyboard.press('Home');
  await expect(position(page)).toHaveText('1 / 3');
  await page.keyboard.press('End');
  await expect(position(page)).toHaveText('3 / 3');
  await page.keyboard.press('Shift+Space');
  await expect(position(page)).toHaveText('2 / 3');

  // Taps on the outer thirds of the screen, as on an e-reader; the middle does nothing.
  const area = await svg(page).boundingBox();
  if (!area) throw new Error('not laid out');
  const y = area.y + area.height / 2;
  await page.mouse.click(area.x + area.width * 0.92, y);
  await expect(position(page)).toHaveText('3 / 3');
  await page.mouse.click(area.x + area.width * 0.08, y);
  await expect(position(page)).toHaveText('2 / 3');
  await page.mouse.click(area.x + area.width * 0.08, y);
  await expect(position(page)).toHaveText('1 / 3');
  await page.mouse.click(area.x + area.width * 0.5, y);
  await expect(position(page)).toHaveText('1 / 3');

  // The bar's buttons.
  await bar(page).getByRole('button', { name: 'Next page' }).click();
  await expect(position(page)).toHaveText('2 / 3');
  await bar(page).getByRole('button', { name: 'Previous page' }).click();
  await expect(position(page)).toHaveText('1 / 3');
  // The button turned off under the focus: the keys still turn pages.
  await page.keyboard.press('ArrowRight');
  await expect(position(page)).toHaveText('2 / 3');
  await page.keyboard.press('ArrowLeft');

  // Editing keys do nothing while reading.
  await page.keyboard.press('t');
  await page.keyboard.press('Delete');
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getTool())).toBe('select');
  expect((await document(page)).elements).toHaveLength(3);
});

test('a swipe and the wheel turn pages', async ({ page }) => {
  await book(page).click();
  const area = await svg(page).boundingBox();
  if (!area) throw new Error('not laid out');
  const mid = { x: area.x + area.width / 2, y: area.y + area.height / 2 };

  // A swipe to the left: next page; to the right: back.
  await page.mouse.move(mid.x + 150, mid.y);
  await page.mouse.down();
  await page.mouse.move(mid.x, mid.y, { steps: 5 });
  await page.mouse.move(mid.x - 150, mid.y, { steps: 5 });
  await page.mouse.up();
  await expect(position(page)).toHaveText('2 / 3');
  await page.mouse.move(mid.x - 150, mid.y);
  await page.mouse.down();
  await page.mouse.move(mid.x + 150, mid.y, { steps: 10 });
  await page.mouse.up();
  await expect(position(page)).toHaveText('1 / 3');

  // One wheel scroll, one page; a new scroll after a pause, the next.
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.wheel(0, 120);
  await expect(position(page)).toHaveText('2 / 3');
  await page.waitForTimeout(400);
  await page.mouse.wheel(0, 120);
  await expect(position(page)).toHaveText('3 / 3');
  await page.waitForTimeout(400);
  await page.mouse.wheel(0, -120);
  await expect(position(page)).toHaveText('2 / 3');
});

test('a single click ticks a to-do box and a checklist box, and follows a page link', async ({
  page,
}) => {
  await book(page).click();
  await expect(position(page)).toHaveText('1 / 3');
  // The page is drawn fitted, in its fonts, before the boxes are measured.
  await page.evaluate(() => document.fonts.ready);
  await frame(page);
  await frame(page);

  const box = await center(page, '[data-todo-check="0"]');
  await page.mouse.click(box.x, box.y);
  await expect.poll(async () => (await document(page)).elements[0].items[0].done).toBe(true);
  // Still reading, nothing selected.
  await expect(bar(page)).toBeVisible();
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getSelection())).toEqual([]);

  const check = await center(page, '[data-marker="check"]');
  await page.mouse.click(check.x, check.y);
  await expect.poll(async () => (await document(page)).elements[1].text).toMatch(/^☑ Pack/);

  const link = await center(page, '[data-link]');
  await page.mouse.click(link.x, link.y);
  await expect(position(page)).toHaveText('3 / 3');
  await expect(pageName(page)).toHaveText('Last page');

  // Ticking is a normal command: it undoes once reading is over.
  await page.keyboard.press('Escape');
  await canvas(page).evaluate((el: DevellaCanvas) => {
    el.editor?.undo();
    el.editor?.undo();
  });
  const after = await document(page);
  expect(after.elements[0].items[0].done).toBe(false);
  expect(after.elements[1].text).toMatch(/^☐ Pack/);
});
