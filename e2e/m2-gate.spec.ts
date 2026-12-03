// The M2 gate: a simple flow diagram is made with only the keyboard and the mouse. Three blocks
// from R, Enter and Tab; an arrow drawn with A and labelled; the middle block turned into a
// decision diamond from the context menu.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const textarea = (page: Page) => canvas(page).locator('textarea[data-devella-text-editor]');

type El = {
  id: string;
  type: string;
  shape?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label?: { text: string };
  startBinding?: { elementId: string };
  endBinding?: { elementId: string };
};

const empty = {
  schemaVersion: 2,
  id: 'doc_gate',
  title: 'Flow',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [],
  assets: {},
};

const elements = (page: Page): Promise<El[]> =>
  canvas(page).evaluate((el: DevellaCanvas) =>
    JSON.parse(JSON.stringify(el.getDocument()?.elements ?? [])),
  );
const isLine = (e: El) => e.shape === 'line' || e.shape === 'arrow';
const selection = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => [...(el.editor?.getSelection() ?? [])]);

async function at(page: Page, x: number, y: number) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  return { x: box.x + x, y: box.y + y };
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, empty);
});

test('a flow diagram with only the keyboard and the mouse', async ({ page }) => {
  // Focus the canvas, then R and a click make a rectangle there.
  const corner = await at(page, 900, 600);
  await page.mouse.click(corner.x, corner.y);
  await page.keyboard.press('r');
  const start = await at(page, 150, 200);
  await page.mouse.click(start.x, start.y);

  // Its label, then two more blocks to the right with Tab, each joined by a line.
  await page.keyboard.press('Enter');
  await expect(textarea(page)).toBeFocused();
  await page.keyboard.type('Start');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Check');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Done');
  await page.keyboard.press('Escape');
  await expect(textarea(page)).toBeHidden();

  let all = await elements(page);
  const blocks = all.filter((e) => !isLine(e));
  expect(blocks.map((b) => b.label?.text)).toEqual(['Start', 'Check', 'Done']);
  const [first, middle, last] = blocks as [El, El, El];
  expect(all.filter(isLine)).toHaveLength(2);

  // An arrow with A, from the last block down to empty canvas, labelled with Enter.
  await page.keyboard.press('a');
  const from = await at(page, last.x + last.width / 2, last.y + last.height / 2);
  const to = await at(page, last.x + last.width / 2, last.y + last.height + 180);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  const drawn = (await elements(page)).filter(isLine).at(-1) as El;
  expect(drawn).toMatchObject({ shape: 'arrow', startBinding: { elementId: last.id } });
  expect(await selection(page)).toEqual([drawn.id]);
  await page.keyboard.press('Enter');
  await expect(textarea(page)).toBeFocused();
  await page.keyboard.type('ship it');
  await page.keyboard.press('Escape');
  await expect(textarea(page)).toBeHidden();

  // The middle block becomes a decision, from its context menu.
  const mid = await at(page, middle.x + middle.width / 2, middle.y + middle.height / 2);
  await page.mouse.click(mid.x, mid.y, { button: 'right' });
  await canvas(page).getByRole('menuitem', { name: 'Change shape', exact: true }).click();
  await canvas(page).getByRole('menuitemradio', { name: 'Diamond', exact: true }).click();

  all = await elements(page);
  const shapes = all.filter((e) => !isLine(e));
  expect(shapes.map((s) => [s.shape, s.label?.text])).toEqual([
    ['rect', 'Start'],
    ['diamond', 'Check'],
    ['rect', 'Done'],
  ]);
  const lines = all.filter(isLine);
  expect(lines.map((l) => [l.startBinding?.elementId, l.endBinding?.elementId])).toEqual([
    [first.id, middle.id],
    [middle.id, last.id],
    [last.id, undefined],
  ]);
  expect(lines.at(-1)?.label?.text).toBe('ship it');
  // Drawn: three blocks with their words, and the arrow's label.
  await expect(svg(page).locator(`[data-id="${middle.id}"]`)).toContainText('Check');
  await expect(svg(page).locator(`[data-id="${drawn.id}"]`)).toContainText('ship it');
});
