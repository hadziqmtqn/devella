import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// Text on ruled paper (#22): on a Lined page text sits on the lines, Alt places it freely, and a
// Grid page does not snap.

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const overlay = (page: Page) => svg(page).locator('[data-layer="overlay"]');
const surface = (page: Page) => canvas(page).locator('[data-devella-rich]');

const sheet = (id: string, template: string, x: number) => ({
  id,
  name: id,
  x,
  y: 0,
  width: 500,
  height: 700,
  paper: { color: '#fffdf9', template, spacing: 32, lineColor: '#d6e0ef' },
  order: x,
});

// Free layout, viewport at the origin: a canvas point is a world point. A Lined page on the left,
// a Grid page on the right.
const doc = {
  schemaVersion: 2,
  id: 'doc_ruled',
  title: 'Ruled',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [sheet('lined', 'lined', 0), sheet('grid', 'grid', 560)],
  elements: [],
  assets: {},
};

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const elements = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) =>
    JSON.parse(JSON.stringify(el.getDocument()?.elements ?? [])),
  );

async function at(page: Page, x: number, y: number) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  return { x: box.x + x, y: box.y + y };
}

// The y of each line drawn on the Lined page, sheet-local.
async function ruleYs(page: Page): Promise<number[]> {
  const d = await svg(page)
    .locator('[data-sheet="lined"] .paper-lines path')
    .first()
    .getAttribute('d');
  return [...(d ?? '').matchAll(/M0 ([\d.]+)H/g)].map((m) => Number(m[1]));
}

// The baselines a text block's lines are drawn at, in its sheet's coordinates.
const baselines = (page: Page, id: string) =>
  svg(page)
    .locator(`[data-id="${id}"] [data-text] > tspan`)
    .evaluateAll((spans) => spans.map((s) => Number(s.getAttribute('y'))));

async function write(page: Page, x: number, y: number, words: string[], alt = false) {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('text'));
  const p = await at(page, x, y);
  await page.mouse.move(p.x, p.y);
  if (alt) await page.keyboard.down('Alt');
  await page.mouse.click(p.x, p.y);
  if (alt) await page.keyboard.up('Alt');
  await expect(surface(page)).toBeFocused();
  for (const [i, word] of words.entries()) {
    if (i > 0) await page.keyboard.press('Enter');
    await page.keyboard.type(word);
  }
  await page.keyboard.press('Escape');
  await expect(surface(page)).toBeHidden();
  await frame(page);
  const all = await elements(page);
  return all[all.length - 1];
}

const onALine = (ys: number[], rules: number[]) =>
  ys.every((y) => rules.some((r) => Math.abs(r - y) < 0.01));

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, doc);
  await frame(page);
});

test('on a Lined page the text tool previews the line, and text sits on the lines', async ({
  page,
}) => {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('text'));
  const p = await at(page, 260, 300);
  await page.mouse.move(p.x, p.y);
  await page.mouse.move(p.x + 2, p.y + 1);
  await expect(overlay(page).locator('[data-rule-preview]')).toHaveCount(1);
  await expect(overlay(page).locator('[data-rule-caret]')).toHaveCount(1);
  const preview = await overlay(page).locator('[data-rule-preview]').getAttribute('d');
  const rules = await ruleYs(page);
  const previewY = Number(/M[\d.]+ ([\d.]+)H/.exec(preview ?? '')?.[1]);
  expect(rules).toContain(previewY);

  const text = await write(page, 260, 300, ['Hello', 'ruled world', 'third line']);
  expect(text.style.ruled).toBe(32);
  // New text is uniform (#184).
  expect(text.style.natural).toBeUndefined();
  const ys = await baselines(page, text.id);
  expect(ys).toHaveLength(3);
  expect(onALine(ys, rules)).toBe(true);
  // The first baseline is the previewed line; the lines follow one rule apart.
  expect(ys[0]).toBe(previewY);
  expect(ys[1]).toBe(previewY + 32);

  // Moved a little, it lands on the nearest line again.
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('select'));
  const from = await at(page, text.x + 20, (ys[0] as number) - 8);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 30, from.y + 20, { steps: 5 });
  await expect(overlay(page).locator('[data-rule-preview]')).toHaveCount(1);
  await page.mouse.up();
  await frame(page);
  const moved = await baselines(page, text.id);
  expect(onALine(moved, rules)).toBe(true);
  expect(moved[0]).toBe(previewY + 32);
});

test('a click near the margin starts the text at the margin', async ({ page }) => {
  const text = await write(page, 100, 300, ['Margin']);
  expect(text.x).toBe(82);
  expect(onALine(await baselines(page, text.id), await ruleYs(page))).toBe(true);
});

test('Alt places text freely on a Lined page', async ({ page }) => {
  const text = await write(page, 260, 300, ['Free'], true);
  expect(text.style.ruled).toBeUndefined();
  expect(text.x).toBe(260);
  // Centred on the click's line, as on blank paper.
  expect(text.y).toBeCloseTo(300 - (24 * 1.3) / 2, 5);
});

test('a Grid page does not snap', async ({ page }) => {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('text'));
  const p = await at(page, 760, 300);
  await page.mouse.move(p.x, p.y);
  await page.mouse.move(p.x + 2, p.y + 1);
  await expect(overlay(page).locator('[data-rule-preview]')).toHaveCount(0);
  const text = await write(page, 760, 300, ['Grid']);
  expect(text.style.ruled).toBeUndefined();
  expect(text.x).toBe(200);
  expect(text.y).toBeCloseTo(300 - (24 * 1.3) / 2, 5);
});
