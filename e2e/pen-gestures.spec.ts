import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// Pen gestures (#29) with a real mouse: hold still at the end of a stroke to make a shape, and
// scribble over ink to erase it.

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const active = (page: Page) => svg(page).locator('[data-layer="active"]');

// Free layout with one page at 400, 120 (screen = world at zoom 1).
const doc = {
  schemaVersion: 2,
  id: 'doc_pen_gestures',
  title: 'Pen gestures',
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
  elements: [],
  assets: {},
};

interface El {
  id: string;
  type: string;
  shape?: string;
  parentId: string | null;
  stroke?: string;
  fill?: string | null;
  width?: number;
  height?: number;
}

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const elements = (page: Page): Promise<El[]> =>
  canvas(page).evaluate((el: DevellaCanvas) =>
    JSON.parse(JSON.stringify(el.getDocument()?.elements ?? [])),
  );

async function origin(page: Page) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  return box;
}

// Presses at the first point, moves through the rest, and, with `hold`, rests there before letting go.
async function stroke(page: Page, points: [number, number][], hold = 0) {
  const box = await origin(page);
  const [first, ...rest] = points as [[number, number], ...[number, number][]];
  await page.mouse.move(box.x + first[0], box.y + first[1]);
  await page.mouse.down();
  for (const [x, y] of rest) await page.mouse.move(box.x + x, box.y + y, { steps: 2 });
  if (hold > 0) {
    await page.waitForTimeout(hold);
    await frame(page);
  }
}

const circle = (cx: number, cy: number, r: number, n = 36): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, doc);
  await frame(page);
  await svg(page).focus();
  await page.keyboard.press('p');
});

test('a circle held still at the end becomes a circle shape in the pen colour; undo takes it away', async ({
  page,
}) => {
  await stroke(page, circle(650, 320, 90), 900);
  // Recognised while the button is still down: the preview is the shape, not the ink.
  await expect(active(page).locator('[data-ink="pen"]')).toHaveCount(0);
  await expect(active(page).locator('path').first()).toBeAttached();
  expect(await elements(page)).toHaveLength(0);
  await page.mouse.up();
  await frame(page);

  const els = await elements(page);
  expect(els).toHaveLength(1);
  expect(els[0]).toMatchObject({
    type: 'shape',
    shape: 'ellipse',
    parentId: 'page',
    stroke: 'auto',
    fill: null,
  });
  expect(els[0]?.width).toBe(els[0]?.height);
  await expect(active(page).locator('*')).toHaveCount(0);
  await expect(svg(page).locator('[data-ink="pen"]')).toHaveCount(0);

  await page.keyboard.press('ControlOrMeta+z');
  expect(await elements(page)).toHaveLength(0);
});

test('a rectangle and a line are recognised; a stroke let go at once stays ink', async ({
  page,
}) => {
  const rect: [number, number][] = [];
  for (let x = 460; x <= 700; x += 20) rect.push([x, 200]);
  for (let y = 220; y <= 340; y += 20) rect.push([700, y]);
  for (let x = 680; x >= 460; x -= 20) rect.push([x, 340]);
  for (let y = 320; y >= 200; y -= 20) rect.push([460, y]);
  await stroke(page, rect, 900);
  await page.mouse.up();

  const line: [number, number][] = Array.from({ length: 16 }, (_, i) => [60 + i * 15, 600]);
  await stroke(page, line, 900);
  await page.mouse.up();

  await stroke(page, circle(650, 420, 60));
  await page.mouse.up();
  await frame(page);

  const els = await elements(page);
  expect(els.map((el) => el.shape ?? el.type)).toEqual(['rect', 'line', 'stroke']);
  expect(els[1]?.parentId).toBeNull();
});

test('a scribble over a stroke erases it and is not kept; one undo brings it back', async ({
  page,
}) => {
  const line: [number, number][] = Array.from({ length: 11 }, (_, i) => [480 + i * 20, 300]);
  await stroke(page, line);
  await page.mouse.up();
  await frame(page);
  const before = await elements(page);
  expect(before).toHaveLength(1);
  expect(before[0]?.type).toBe('stroke');

  const zigzag: [number, number][] = Array.from({ length: 15 }, (_, i) => [
    490 + i * 12,
    i % 2 === 0 ? 280 : 320,
  ]);
  await stroke(page, zigzag);
  await page.mouse.up();
  await frame(page);
  expect(await elements(page)).toHaveLength(0);
  await expect(svg(page).locator('[data-ink="pen"]')).toHaveCount(0);

  await page.keyboard.press('ControlOrMeta+z');
  await frame(page);
  expect((await elements(page)).map((el) => el.id)).toEqual([before[0]?.id]);
  await expect(svg(page).locator('[data-ink="pen"]')).toHaveCount(1);
});
