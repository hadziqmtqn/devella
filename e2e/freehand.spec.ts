import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// Freehand ink (#28): the pen, the highlighter and the stroke eraser, with a real mouse.

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const bar = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tools' });
const slot = (page: Page, id: string) => bar(page).locator(`[data-slot="${id}"]`);
const menu = (page: Page) => canvas(page).locator('.devella-tool-menu');
const strip = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tool settings' });

const style = { font: 'Patrick Hand', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 };

// Free layout with one page at 400, 120 (screen = world at zoom 1), and a text box on it.
const doc = {
  schemaVersion: 2,
  id: 'doc_freehand',
  title: 'Freehand',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [
    {
      id: 'page',
      name: 'Page 1',
      x: 400,
      y: 120,
      width: 500,
      height: 400,
      paper: { color: '#ffffff', template: 'blank', spacing: 32, lineColor: '#dddddd' },
      order: 0,
    },
  ],
  elements: [
    {
      id: 'words',
      type: 'text',
      parentId: 'page',
      x: 40,
      y: 40,
      rotation: 0,
      z: 1,
      locked: false,
      text: 'Highlight me',
      style,
      width: 260,
      autoWidth: false,
    },
  ],
  assets: {},
};

interface Ink {
  id: string;
  type: string;
  parentId: string | null;
  z: number;
  color: string;
  size: number;
  opacity?: number;
  points: number[][];
}

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const elements = (page: Page): Promise<Ink[]> =>
  canvas(page).evaluate((el: DevellaCanvas) =>
    JSON.parse(JSON.stringify(el.getDocument()?.elements ?? [])),
  );
const ink = async (page: Page) => (await elements(page)).filter((el) => el.id !== 'words');
const tool = (page: Page) => canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getTool());

// A wavy stroke from `from`, `length` px to the right, in `segments` pointer moves of 4 steps.
async function scribble(page: Page, from: [number, number], length = 200, segments = 10) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  const at = (i: number) => ({
    x: box.x + from[0] + (length * i) / segments,
    y: box.y + from[1] + Math.sin(i / 1.5) * 20,
  });
  await page.mouse.move(at(0).x, at(0).y);
  await page.mouse.down();
  for (let i = 1; i <= segments; i++) await page.mouse.move(at(i).x, at(i).y, { steps: 4 });
  await page.mouse.up();
  await frame(page);
}

async function swipe(page: Page, from: [number, number], to: [number, number]) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.move(box.x + from[0], box.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + to[0], box.y + to[1], { steps: 8 });
  await page.mouse.up();
  await frame(page);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.evaluate(() => localStorage.removeItem('devella-recent-colors'));
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, doc);
  await frame(page);
});

test('P draws pen strokes on the canvas and on a page; each is one undo step', async ({ page }) => {
  await svg(page).focus();
  await page.keyboard.press('p');
  expect(await tool(page)).toBe('pen');
  await expect(slot(page, 'pen')).toHaveAttribute('aria-pressed', 'true');
  await expect(strip(page)).toBeVisible();

  await scribble(page, [60, 600]);
  await scribble(page, [450, 400]);
  const strokes = await ink(page);
  expect(strokes).toHaveLength(2);
  expect(strokes[0]).toMatchObject({ type: 'stroke', parentId: null, color: 'auto', size: 3.5 });
  // The second starts on the page: it belongs to it, in its coordinates.
  expect(strokes[1]).toMatchObject({ type: 'stroke', parentId: 'page' });
  for (const s of strokes) {
    expect(s.points.length).toBeGreaterThan(5);
    // Mouse pressure is simulated from speed, between 0.25 and 1.
    for (const p of s.points) expect(p[2]).toBeGreaterThanOrEqual(0.25);
  }
  await expect(svg(page).locator('[data-ink="pen"]')).toHaveCount(2);
  // Nothing is left in the active layer once a stroke is let go.
  await expect(svg(page).locator('[data-layer="active"] *')).toHaveCount(0);
  // Still the pen: ready for the next stroke.
  expect(await tool(page)).toBe('pen');

  await page.keyboard.press('ControlOrMeta+z');
  expect(await ink(page)).toHaveLength(1);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await ink(page)).toHaveLength(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  expect(await ink(page)).toHaveLength(1);
});

test('the strip colour and size are what the pen draws with', async ({ page }) => {
  await slot(page, 'pen').click();
  expect(await tool(page)).toBe('pen');
  await strip(page).getByRole('button', { name: 'Red', exact: true }).click();
  // The thickness: its number chip opens the px field.
  await strip(page).getByRole('button', { name: 'Thickness', exact: true }).click();
  const field = strip(page).getByRole('spinbutton', { name: 'Pen thickness in px' });
  await field.fill('10');
  await field.press('Enter');
  await expect(strip(page).getByRole('button', { name: 'Thickness', exact: true })).toHaveText(
    '10',
  );
  await scribble(page, [60, 600]);
  expect((await ink(page))[0]).toMatchObject({ color: '#f0666b', size: 10 });
  await expect(svg(page).locator('[data-ink="pen"]')).toHaveAttribute('fill', '#f0666b');
});

test('the highlighter is see-through, under the text it covers; Shift draws straight', async ({
  page,
}) => {
  await slot(page, 'highlighter').click();
  expect(await tool(page)).toBe('highlighter');
  await swipe(page, [440, 178], [680, 178]);
  const [mark] = await ink(page);
  expect(mark).toMatchObject({ type: 'highlight', parentId: 'page', opacity: 0.7, size: 18 });
  // Under the text box (z 1), so the words stay crisp.
  expect(mark?.z).toBeLessThan(1);
  const drawn = svg(page).locator('[data-ink="highlighter"]');
  await expect(drawn).toHaveAttribute('opacity', '0.7');
  await expect(drawn).toHaveAttribute('stroke-linecap', 'butt');
  expect(await drawn.evaluate((el) => getComputedStyle(el).mixBlendMode)).toBe('normal');

  await page.keyboard.down('Shift');
  await scribble(page, [60, 650]);
  await page.keyboard.up('Shift');
  const straight = (await ink(page))[1];
  expect(straight?.points).toHaveLength(2);
});

test('the eraser takes whole strokes it passes over, leaves blocks, and undoes in one step', async ({
  page,
}) => {
  await svg(page).focus();
  await page.keyboard.press('p');
  await scribble(page, [60, 560]);
  await scribble(page, [60, 640]);
  await scribble(page, [60, 720]);
  expect(await ink(page)).toHaveLength(3);

  // Pen▾'s menu holds the eraser.
  const pen = slot(page, 'pen');
  await pen.hover(); // resting the mouse opens the menu
  await expect(menu(page)).toBeVisible();
  await menu(page).getByRole('menuitemradio', { name: 'Eraser' }).click();
  expect(await tool(page)).toBe('eraser');
  await expect(strip(page)).toBeHidden();

  // Down across the first two strokes and the text box, not the third.
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.move(box.x + 160, box.y + 520);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, box.y + 680, { steps: 10 });
  // They fade while the eraser is down.
  await expect(svg(page).locator('[data-id][opacity="0.25"]')).toHaveCount(2);
  await page.mouse.up();
  await frame(page);
  expect(await ink(page)).toHaveLength(1);
  await swipe(page, [440, 150], [700, 200]);
  expect((await elements(page)).map((el) => el.id)).toContain('words');

  await page.keyboard.press('ControlOrMeta+z');
  expect(await ink(page)).toHaveLength(3);
  await expect(svg(page).locator('[data-id][opacity]')).toHaveCount(0);
});

test('Esc while drawing drops the stroke', async ({ page }) => {
  await svg(page).focus();
  await page.keyboard.press('p');
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.move(box.x + 100, box.y + 600);
  await page.mouse.down();
  await page.mouse.move(box.x + 250, box.y + 650, { steps: 10 });
  await expect(svg(page).locator('[data-layer="active"] [data-ink="pen"]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await frame(page);
  await expect(svg(page).locator('[data-layer="active"] *')).toHaveCount(0);
  expect(await ink(page)).toHaveLength(0);
});
