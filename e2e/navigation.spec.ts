// Navigation (#26): the find bar (Ctrl/Cmd + F), the Pages panel with thumbnails, reorder and Add
// cover, and its Outline tab.

import { expect, type Locator, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const findBar = (page: Page) => canvas(page).getByRole('search');
const findInput = (page: Page) => findBar(page).getByRole('textbox');
const count = (page: Page) => findBar(page).locator('.devella-find-count');
const panel = (page: Page) => canvas(page).locator('.devella-pages');
const toggle = (page: Page) => canvas(page).locator('.devella-pages-toggle');
const rows = (page: Page) => panel(page).locator('.devella-page');

const style = {
  font: 'Patrick Hand',
  fontSize: 20,
  color: 'auto',
  align: 'left',
  lineHeight: 1.3,
};
const common = { rotation: 0, z: 0, locked: false };

const sheet = (id: string, name: string, order: number) => ({
  id,
  name,
  x: order * 900,
  y: 0,
  width: 794,
  height: 1123,
  paper: { color: '#ffffff', template: 'blank', spacing: 32, lineColor: '#dde3ee' },
  order,
});

const text = (id: string, parentId: string, x: number, y: number, value: string) => ({
  ...common,
  id,
  parentId,
  type: 'text',
  x,
  y,
  text: value,
  style,
  width: 300,
  autoWidth: false,
});

function documentWith(sheets: unknown[], elements: unknown[]) {
  return {
    schemaVersion: 2,
    id: 'doc_nav',
    title: 'Navigation',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 1 },
    canvas: { color: null, template: 'blank' },
    sheets,
    elements,
    assets: {},
  };
}

async function load(page: Page, doc: unknown) {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.editor?.load(d);
    el.editor?.focus();
  }, doc);
}

async function center(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('not laid out');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// How far `locator`'s middle is from the canvas's middle, px; Infinity while it is being redrawn.
async function offCentre(page: Page, locator: Locator) {
  const middle = await center(svg(page));
  const box = await locator.boundingBox({ timeout: 1000 }).catch(() => null);
  if (!box) return Number.POSITIVE_INFINITY;
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  return Math.max(Math.abs(at.x - middle.x), Math.abs(at.y - middle.y));
}

// The active find highlight sits in the middle of the canvas.
async function expectActiveCentred(page: Page) {
  const active = svg(page).locator('[data-find="active"] rect');
  await expect.poll(() => offCentre(page, active)).toBeLessThan(2);
}

test('find a word with several hits and step through them, each centred', async ({ page }) => {
  await load(
    page,
    documentWith(
      [sheet('p1', 'First', 0), sheet('p2', 'Second', 1)],
      [
        text('t1', 'p1', 60, 80, '# **Apple** notes\nnothing here\nan apple a day'),
        {
          ...common,
          id: 'n1',
          parentId: 'p2',
          type: 'note',
          x: 100,
          y: 700,
          text: 'green APPLE',
          style,
          width: 240,
          minHeight: 120,
          color: '#fff3c4',
          padding: 18,
        },
        {
          ...common,
          id: 'tb',
          parentId: 'p2',
          type: 'table',
          x: 100,
          y: 200,
          cells: [
            ['Fruit', 'Price'],
            ['apple', '2'],
          ],
          colWidths: [140, 100],
          header: true,
          headerFill: '#e8f3ff',
          stroke: 'auto',
          strokeStyle: 'neat',
          seed: 3,
          style,
        },
      ],
    ),
  );

  await page.keyboard.press('ControlOrMeta+f');
  await expect(findBar(page)).toBeVisible();
  await expect(findInput(page)).toBeFocused();
  await findInput(page).fill('apple');
  // Four hits: two in the text box (the bold heading too), the table cell, then the note.
  await expect(count(page)).toHaveText('1 / 4 · First');
  await expect(svg(page).locator('[data-find-hit]')).toHaveCount(4);
  await expectActiveCentred(page);

  await page.keyboard.press('Enter');
  await expect(count(page)).toHaveText('2 / 4 · First');
  await expectActiveCentred(page);
  await page.keyboard.press('Enter');
  await expect(count(page)).toHaveText('3 / 4 · Second');
  await expectActiveCentred(page);
  await page.keyboard.press('ArrowDown');
  await expect(count(page)).toHaveText('4 / 4 · Second');
  await expectActiveCentred(page);
  // Round to the first, and back.
  await page.keyboard.press('Enter');
  await expect(count(page)).toHaveText('1 / 4 · First');
  await page.keyboard.press('Shift+Enter');
  await expect(count(page)).toHaveText('4 / 4 · Second');
  await expectActiveCentred(page);
  await page.keyboard.press('ArrowUp');
  await expect(count(page)).toHaveText('3 / 4 · Second');

  await findInput(page).fill('pear');
  await expect(count(page)).toHaveText('No results');
  await expect(svg(page).locator('[data-find-hit]')).toHaveCount(0);

  await findInput(page).fill('apple');
  await page.keyboard.press('Escape');
  await expect(findBar(page)).toBeHidden();
  await expect(svg(page).locator('[data-find-hit]')).toHaveCount(0);
});

const names = (page: Page) =>
  rows(page).evaluateAll((items) =>
    items.map((item) => item.querySelector('.devella-page-name')?.textContent),
  );
const order = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) =>
    [...(el.editor?.getDocument().sheets ?? [])]
      .sort((a, b) => a.order - b.order)
      .map((s) => s.name),
  );

test('reorder pages in the panel by dragging and from the keyboard; undo', async ({ page }) => {
  await load(page, documentWith([sheet('a', 'A', 0), sheet('b', 'B', 1), sheet('c', 'C', 2)], []));
  await toggle(page).click();
  await expect(panel(page)).toBeVisible();
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => names(page)).toEqual(['A', 'B', 'C']);
  await expect(rows(page).first().locator('.devella-page-size')).toHaveText('A4 · Portrait');
  // Thumbnails are drawn once the panel is open.
  await expect(rows(page).first().locator('.devella-page-thumb svg [data-sheet="a"]')).toHaveCount(
    1,
  );

  // Drag C onto the top half of A: it becomes the first page.
  const from = await center(rows(page).nth(2));
  const target = await rows(page).nth(0).boundingBox();
  if (!target) throw new Error('no row');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y - 20, { steps: 4 });
  await page.mouse.move(from.x, target.y + 8, { steps: 8 });
  await expect(rows(page).nth(0)).toHaveAttribute('data-drop', 'before');
  await page.mouse.up();
  await expect.poll(() => order(page)).toEqual(['C', 'A', 'B']);
  await expect.poll(() => names(page)).toEqual(['C', 'A', 'B']);

  // Undo puts them back, and the panel follows.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => order(page)).toEqual(['A', 'B', 'C']);
  await expect.poll(() => names(page)).toEqual(['A', 'B', 'C']);

  // Alt + Down moves the focused page one later; Up and Down move the focus.
  await rows(page).nth(0).focus();
  await page.keyboard.press('ArrowDown');
  await expect(rows(page).nth(1)).toBeFocused();
  await page.keyboard.press('Alt+ArrowDown');
  await expect.poll(() => order(page)).toEqual(['A', 'C', 'B']);
  await expect(rows(page).nth(2)).toBeFocused();
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => order(page)).toEqual(['A', 'B', 'C']);
  await expect.poll(() => names(page)).toEqual(['A', 'B', 'C']);

  // A click shows the page; Esc closes the panel.
  await rows(page).nth(2).click();
  await expect(rows(page).nth(2)).toHaveAttribute('aria-selected', 'true');
  const zoom = await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getViewport().zoom);
  expect(zoom).toBeLessThanOrEqual(1);
  const page3 = svg(page).locator('[data-sheet="c"] rect.paper');
  // Centred in the room right of the panel, not under it (#188).
  const canvasBox = (await svg(page).boundingBox()) as { x: number; width: number };
  const panelBox = (await panel(page).boundingBox()) as { x: number; width: number };
  const left = panelBox.x + panelBox.width;
  const middle = left + (canvasBox.x + canvasBox.width - left) / 2;
  await expect.poll(async () => Math.abs((await center(page3)).x - middle)).toBeLessThan(2);
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
});

test('Add cover adds a first page once; a click on the canvas closes the panel', async ({
  page,
}) => {
  await load(page, documentWith([sheet('a', 'A', 0)], []));
  await toggle(page).click();
  const cover = panel(page).getByRole('button', { name: 'Add cover' });
  await cover.click();
  await expect.poll(() => names(page)).toEqual(['Cover', 'A']);
  await expect(cover).toBeHidden();
  const template = await canvas(page).evaluate(
    (el: DevellaCanvas) =>
      el.editor?.getDocument().sheets.find((s) => s.order === 0)?.paper.template,
  );
  expect(template).toBe('cover');

  const box = await svg(page).boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.click(box.x + box.width - 200, box.y + box.height / 2);
  await expect(panel(page)).toBeHidden();
});

test('jump to a heading from the outline', async ({ page }) => {
  await load(
    page,
    documentWith(
      [sheet('p1', 'Intro', 0), sheet('p2', 'Details', 1)],
      [
        text('h1', 'p1', 60, 60, '# Welcome'),
        text('h2', 'p2', 300, 900, '## Far away\nbody text\n#### Small one'),
      ],
    ),
  );
  await toggle(page).click();
  await panel(page).getByRole('tab', { name: 'Outline' }).click();
  const outline = panel(page).locator('.devella-outline');
  await expect(outline.locator('.devella-outline-page')).toHaveText(['Intro', 'Details']);
  await expect(outline.locator('.devella-outline-heading')).toHaveText([
    'Welcome',
    'Far away',
    'Small one',
  ]);
  await expect(outline.locator('[data-level="4"]')).toHaveText('Small one');

  await outline.getByRole('button', { name: 'Far away' }).click();
  const selection = await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getSelection());
  expect(selection).toEqual(['h2']);
  // The selection outline: the block's box.
  const block = svg(page).locator('[data-selected="h2"]');
  await expect.poll(() => offCentre(page, block)).toBeLessThan(2);
});
