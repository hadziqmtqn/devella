// Free text size (#131): the px field, the slider and − / + in the bubble's size row and in the
// settings panel's Text size row. A slider drag previews live and is one undo step.

import { expect, type Locator, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const bubble = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Quick settings' });
const panel = (page: Page) => canvas(page).getByRole('complementary', { name: 'Settings' });
const chip = (page: Page) => bubble(page).getByRole('button', { name: 'Text size', exact: true });

const style = { font: 'Patrick Hand', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 };
const text = {
  parentId: null,
  rotation: 0,
  z: 0,
  locked: false,
  id: 't1',
  type: 'text',
  x: 300,
  y: 300,
  text: 'Hello there',
  style,
  width: 200,
  autoWidth: false,
};

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

async function load(page: Page) {
  await canvas(page).evaluate(
    (el: DevellaCanvas, doc) => {
      el.document = doc;
    },
    {
      schemaVersion: 2,
      id: 'doc_size',
      title: 'Size',
      layout: { mode: 'free', notebookGap: 48 },
      viewport: { x: 0, y: 0, zoom: 1 },
      canvas: { color: null, template: 'blank' },
      sheets: [],
      elements: [text],
      assets: {},
    },
  );
  await frame(page);
  await frame(page);
}

const size = (page: Page): Promise<number> =>
  canvas(page).evaluate((el: DevellaCanvas) => {
    const found = el.getDocument()?.elements.find((e) => e.id === 't1');
    return found && 'style' in found ? found.style.fontSize : Number.NaN;
  });
const undo = (page: Page) => canvas(page).evaluate((el: DevellaCanvas) => el.editor?.undo());

async function select(page: Page) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.click(box.x + 340, box.y + 315);
  await expect(bubble(page)).toBeVisible();
}

// Drags the slider from near its left end to `to` (0–1 along it), with a pause half-way.
async function drag(page: Page, slider: Locator, to: number, during?: () => Promise<void>) {
  const box = await slider.boundingBox();
  if (!box) throw new Error('slider not laid out');
  const y = box.y + box.height / 2;
  const x = (f: number) => box.x + 8 + (box.width - 16) * f;
  await page.mouse.move(x(0.15), y);
  await page.mouse.down();
  await page.mouse.move(x((0.15 + to) / 2), y, { steps: 5 });
  await during?.();
  await page.mouse.move(x(to), y, { steps: 5 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(svg(page)).toBeVisible();
  await load(page);
  await select(page);
});

test.describe('the bubble size row', () => {
  test('the chip opens the field, slider and − / +; no S–XL buttons', async ({ page }) => {
    await expect(chip(page)).toHaveText('24');
    await chip(page).click();
    await expect(bubble(page).getByRole('spinbutton', { name: 'Text size in px' })).toHaveValue(
      '24',
    );
    await expect(bubble(page).getByRole('slider', { name: 'Text size slider' })).toHaveValue('24');
    await expect(bubble(page).getByRole('button', { name: 'Size L', exact: true })).toHaveCount(0);
  });

  test('a typed size applies on Enter, rounded to 0.1 and kept to 8–200', async ({ page }) => {
    await chip(page).click();
    const field = bubble(page).getByRole('spinbutton', { name: 'Text size in px' });
    await field.fill('36.25');
    await field.press('Enter');
    await expect.poll(() => size(page)).toBe(36.3);
    await expect(chip(page)).toHaveText('36.3');
    await field.fill('500');
    await field.press('Enter');
    await expect.poll(() => size(page)).toBe(200);
    await field.fill('32');
    await field.press('Enter');
    await expect.poll(() => size(page)).toBe(32);
    // The chip always shows the px, preset or not.
    await expect(chip(page)).toHaveText('32');
  });

  test('a slider drag previews live and is one undo step', async ({ page }) => {
    await chip(page).click();
    const slider = bubble(page).getByRole('slider', { name: 'Text size slider' });
    let during = 0;
    await drag(page, slider, 0.8, async () => {
      during = await size(page);
    });
    expect(during).toBeGreaterThan(24);
    const after = await size(page);
    expect(after).toBeGreaterThan(during);
    expect(after).toBeLessThanOrEqual(120);
    await expect(bubble(page).getByRole('spinbutton', { name: 'Text size in px' })).toHaveValue(
      String(after),
    );
    await undo(page);
    expect(await size(page)).toBe(24);
  });

  test('− and + step the size and keep the row open', async ({ page }) => {
    await chip(page).click();
    const plus = bubble(page).getByRole('button', { name: 'Larger text', exact: true });
    const minus = bubble(page).getByRole('button', { name: 'Smaller text', exact: true });
    await plus.click();
    await expect.poll(() => size(page)).toBe(25);
    await expect(plus).toBeVisible();
    await minus.click();
    await minus.click();
    await expect.poll(() => size(page)).toBe(23);
    await expect(bubble(page).getByRole('slider', { name: 'Text size slider' })).toBeVisible();
    await expect(chip(page)).toHaveText('23');
  });
});

test.describe('the settings panel Text size row', () => {
  test.beforeEach(async ({ page }) => {
    await bubble(page).getByRole('button', { name: 'More settings' }).click();
    await expect(panel(page)).toBeVisible();
  });

  test('typing, − and + change the size', async ({ page }) => {
    const field = panel(page).getByRole('spinbutton', { name: 'Text size in px' });
    await expect(field).toHaveValue('24');
    await field.fill('7');
    await field.press('Enter');
    await expect.poll(() => size(page)).toBe(8);
    await field.fill('40');
    await field.press('Enter');
    await expect.poll(() => size(page)).toBe(40);
    await panel(page).getByRole('button', { name: 'Larger text', exact: true }).click();
    await expect.poll(() => size(page)).toBe(42);
    await panel(page).getByRole('button', { name: 'Smaller text', exact: true }).click();
    await expect.poll(() => size(page)).toBe(40);
    await expect(panel(page).getByRole('button', { name: 'Size XL', exact: true })).toHaveCount(0);
  });

  test('a slider drag previews live and is one undo step', async ({ page }) => {
    const slider = panel(page).getByRole('slider', { name: 'Text size slider' });
    let during = 0;
    await drag(page, slider, 0.6, async () => {
      during = await size(page);
    });
    expect(during).toBeGreaterThan(24);
    const after = await size(page);
    expect(after).toBeGreaterThan(during);
    await expect(panel(page).getByRole('spinbutton', { name: 'Text size in px' })).toHaveValue(
      String(after),
    );
    await undo(page);
    expect(await size(page)).toBe(24);
  });
});
