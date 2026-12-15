// The zoom bar (#170): − and + around the middle, the % back to 100%, Show all, the zoom keys,
// and the Canvas background popover.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const bar = (page: Page) => canvas(page).getByRole('group', { name: 'Zoom' });
const zoom = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getViewport().zoom ?? 0);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto('/');
  await canvas(page).evaluate((el: DevellaCanvas) =>
    el.editor?.setViewport({ x: 0, y: 0, zoom: 1 }),
  );
});

test('− and + step the zoom; the % goes back to 100%; Show all fits', async ({ page }) => {
  await bar(page).getByRole('button', { name: 'Zoom in' }).click();
  expect(await zoom(page)).toBeCloseTo(1.2);
  await expect(bar(page).getByRole('button', { name: 'Actual size' })).toHaveText('120%');
  await bar(page).getByRole('button', { name: 'Zoom out' }).click();
  await bar(page).getByRole('button', { name: 'Zoom out' }).click();
  expect(await zoom(page)).toBeCloseTo(1 / 1.2);
  await bar(page).getByRole('button', { name: 'Actual size' }).click();
  expect(await zoom(page)).toBe(1);
  // Show all brings a block far off screen back into view.
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    const far = {
      id: 'far',
      type: 'shape',
      shape: 'rect',
      parentId: null,
      x: 3000,
      y: 2000,
      rotation: 0,
      z: 0,
      locked: false,
      width: 120,
      height: 70,
      stroke: '#2f6fd6',
      fill: null,
      strokeStyle: 'neat',
      wobble: 0,
      seed: 1,
    };
    editor.load({ ...editor.getDocument(), sheets: [], elements: [far] });
    editor.setViewport({ x: 0, y: 0, zoom: 0.3 });
  });
  await bar(page).getByRole('button', { name: 'Show all' }).click();
  const view = await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getViewport());
  expect(view?.x).not.toBe(0);
});

test('Ctrl/Cmd + = / − / 0 zoom the canvas, not the page', async ({ page }) => {
  await canvas(page)
    .locator('svg.devella-canvas')
    .click({ position: { x: 600, y: 400 } });
  await page.keyboard.press('ControlOrMeta+Equal');
  expect(await zoom(page)).toBeCloseTo(1.2);
  await page.keyboard.press('ControlOrMeta+Minus');
  await page.keyboard.press('ControlOrMeta+Minus');
  expect(await zoom(page)).toBeCloseTo(1 / 1.2);
  await page.keyboard.press('ControlOrMeta+Digit0');
  expect(await zoom(page)).toBe(1);
  expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);
});

test('Canvas background: pick a pattern and a colour; Esc closes it', async ({ page }) => {
  await bar(page).getByRole('button', { name: 'Canvas background' }).click();
  const pop = canvas(page).getByRole('dialog', { name: 'Canvas background' });
  await expect(pop).toBeVisible();
  await pop.getByRole('button', { name: 'Dotted' }).click();
  await expect(pop.getByRole('button', { name: 'Dotted' })).toHaveAttribute('aria-pressed', 'true');
  const doc = () => canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getDocument().canvas);
  expect((await doc())?.template).toBe('dot');
  await pop.locator('[data-color="#2a2738"]').click();
  expect((await doc())?.color).toBe('#2a2738');
  await page.keyboard.press('Escape');
  await expect(pop).toBeHidden();
  await expect(bar(page).getByRole('button', { name: 'Canvas background' })).toBeFocused();
});

test.describe('at scale 2, as on a Retina screen', () => {
  test.use({ deviceScaleFactor: 2 });

  test('Canvas background: the automatic swatch is a clean half-and-half circle', async ({
    page,
  }) => {
    // Dark, as reported: around the swatch the panel is dark, so a white edge can only be the bug.
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect
      .poll(() => canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getResolvedTheme()))
      .toBe('dark');
    await bar(page).getByRole('button', { name: 'Canvas background' }).click();
    const auto = canvas(page).locator('.devella-bg-swatch[data-auto]');
    await expect(auto).toBeVisible();
    const png = (await auto.screenshot()).toString('base64');
    // The swatch's half border used to leave a 1 px strip that the repeated gradient filled: white
    // along the bottom and right edges, dark along the top and left. Below and right of the
    // diagonal the circle is dark up to its edge.
    const edges = await page.evaluate(async (data) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('no 2d context');
      ctx.drawImage(img, 0, 0);
      const red = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[0];
      const mid = Math.floor(img.width / 2);
      return { bottom: red(mid, img.height - 1), right: red(img.width - 1, mid) };
    }, png);
    expect(edges.bottom).toBeLessThan(128);
    expect(edges.right).toBeLessThan(128);
  });
});
