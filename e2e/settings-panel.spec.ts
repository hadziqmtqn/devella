import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const panel = (page: Page) => canvas(page).getByRole('complementary', { name: 'Settings' });
const bubble = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Quick settings' });
const strip = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tool settings' });
const inPanel = (page: Page, name: string) =>
  panel(page).getByRole('button', { name, exact: true });
const pin = (page: Page) => panel(page).locator('[data-panel="pin"]');
const menuItem = (page: Page, name: string) =>
  canvas(page).getByRole('menuitem', { name, exact: true });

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
const rect = (id: string, x: number, y: number) => ({
  ...base,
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
});
const sheet = {
  id: 'p1',
  name: 'Page 1',
  x: 700,
  y: 120,
  width: 360,
  height: 480,
  paper: { color: '#fffdf9', template: 'blank', spacing: 28, lineColor: '#d8d4ea' },
  order: 0,
};

const doc = (elements: unknown[], sheets: unknown[] = []) => ({
  schemaVersion: 2,
  id: 'doc_settings',
  title: 'Settings',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets,
  elements,
  assets: {},
});

const ELEMENTS = [text('t1', 200, 300), rect('s1', 200, 500)];

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

async function load(page: Page) {
  await canvas(page).evaluate(
    (el: DevellaCanvas, d) => {
      el.document = d;
    },
    doc(ELEMENTS, [sheet]),
  );
  await frame(page);
  await frame(page);
}

const element = (page: Page, id: string) =>
  canvas(page).evaluate(
    (el: DevellaCanvas, id) =>
      JSON.parse(JSON.stringify(el.getDocument()?.elements.find((e) => e.id === id) ?? null)),
    id,
  );

async function click(page: Page, x: number, y: number, button: 'left' | 'right' = 'left') {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.click(box.x + x, box.y + y, { button });
}

// Somewhere on the canvas with no block and no page.
const empty = (page: Page) => click(page, 120, 160);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(svg(page)).toBeVisible();
  await load(page);
});

test('opens from ⋯ only, changes Handwriting feel, and closes when the selection is cleared', async ({
  page,
}) => {
  await click(page, 240, 315);
  await expect(bubble(page)).toBeVisible();
  // Selecting a block does not open it.
  await expect(panel(page)).toBeHidden();
  await bubble(page).getByRole('button', { name: 'More settings' }).click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByRole('heading')).toHaveText('Text');
  await inPanel(page, 'Natural').click();
  expect((await element(page, 't1')).style.natural).toBe(true);
  await expect(inPanel(page, 'Natural')).toHaveAttribute('aria-pressed', 'true');

  // It follows the selection while open.
  await click(page, 280, 550);
  await expect(panel(page).getByRole('heading')).toHaveText('Rectangle');
  await inPanel(page, 'Dashed').click();
  expect((await element(page, 's1')).strokeDash).toBe('dashed');

  // The bubble stays clear of it.
  const a = await bubble(page).boundingBox();
  const b = await panel(page).boundingBox();
  if (!a || !b) throw new Error('not laid out');
  expect(a.x + a.width <= b.x || a.x >= b.x + b.width || a.y + a.height <= b.y).toBe(true);

  await empty(page);
  await expect(panel(page)).toBeHidden();
  // Closed means the next selection doesn't bring it back.
  await click(page, 240, 315);
  await expect(bubble(page)).toBeVisible();
  await expect(panel(page)).toBeHidden();
});

test('Ctrl/Cmd + \\ opens and closes it; with nothing selected it shows the canvas', async ({
  page,
}) => {
  await click(page, 240, 315);
  await page.keyboard.press('Control+Backslash');
  await expect(panel(page).getByRole('heading')).toHaveText('Text');
  await page.keyboard.press('Control+Backslash');
  await expect(panel(page)).toBeHidden();

  await empty(page);
  await page.keyboard.press('Control+Backslash');
  await expect(panel(page).getByRole('heading')).toHaveText('Canvas');
  await panel(page).getByRole('button', { name: 'Dotted', exact: true }).click();
  const template = await canvas(page).evaluate(
    (el: DevellaCanvas) => el.getDocument()?.canvas.template,
  );
  expect(template).toBe('dot');
  await panel(page).getByRole('button', { name: 'Close the panel' }).click();
  await expect(panel(page)).toBeHidden();
});

test('the context menu opens a page and the canvas directly', async ({ page }) => {
  await click(page, 880, 400, 'right');
  await menuItem(page, 'Page settings').click();
  await expect(panel(page).getByRole('heading')).toHaveText('Page 1');
  await inPanel(page, 'Lined').click();
  await inPanel(page, 'Landscape').click();
  const after = await canvas(page).evaluate((el: DevellaCanvas) => el.getDocument()?.sheets[0]);
  expect(after?.paper.template).toBe('lined');
  expect(after?.orientation).toBe('landscape');
  // A press elsewhere lets it go.
  await empty(page);
  await expect(panel(page)).toBeHidden();

  await click(page, 120, 160, 'right');
  await menuItem(page, 'Canvas settings').click();
  await expect(panel(page).getByRole('heading')).toHaveText('Canvas');
});

test('the strip’s ⋯ opens it for the tool', async ({ page }) => {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('ellipse'));
  await expect(strip(page)).toBeVisible();
  await strip(page).getByRole('button', { name: 'More settings' }).click();
  await expect(panel(page).getByRole('heading')).toHaveText('Ellipse');
  await inPanel(page, '#3b7fc4').click();
  const stroke = await canvas(page).evaluate(
    (el: DevellaCanvas) => el.editor?.getToolOptions('ellipse').stroke,
  );
  expect(stroke).toBe('#3b7fc4');
  await expect(inPanel(page, '#3b7fc4')).toHaveAttribute('aria-pressed', 'true');
  // The strip stays clear of it.
  const a = await strip(page).boundingBox();
  const b = await panel(page).boundingBox();
  if (!a || !b) throw new Error('not laid out');
  expect(a.x + a.width <= b.x || a.y >= b.y + b.height || a.y + a.height <= b.y).toBe(true);
});

test('pinned it stays for every selection and after a reload, until unpinned', async ({ page }) => {
  await click(page, 240, 315);
  await bubble(page).getByRole('button', { name: 'More settings' }).click();
  await expect(pin(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(pin(page)).toHaveAccessibleName('Keep the panel open');
  await pin(page).click();
  await expect(pin(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(pin(page)).toHaveAccessibleName('Unpin the panel');

  // Nothing selected: the canvas. Another selection: that.
  await empty(page);
  await expect(panel(page).getByRole('heading')).toHaveText('Canvas');
  await click(page, 280, 550);
  await expect(panel(page).getByRole('heading')).toHaveText('Rectangle');

  await page.reload();
  await expect(svg(page)).toBeVisible();
  await expect(panel(page)).toBeVisible();
  await expect(pin(page)).toHaveAttribute('aria-pressed', 'true');
  await load(page);
  await click(page, 240, 315);
  await expect(panel(page).getByRole('heading')).toHaveText('Text');

  // Unpinned, it stays open for this selection and closes when it is cleared.
  await pin(page).click();
  await expect(pin(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(panel(page).getByRole('heading')).toHaveText('Text');
  await empty(page);
  await expect(panel(page)).toBeHidden();

  await page.reload();
  await expect(svg(page)).toBeVisible();
  await load(page);
  await click(page, 240, 315);
  await expect(bubble(page)).toBeVisible();
  await expect(panel(page)).toBeHidden();
});
