// The Hand tool (#226): a drag with the mouse, or with one finger on a touch screen, pans the
// canvas instead of selecting or drawing, and changes nothing in the document. Touch comes from
// CDP, so that test runs in Chromium only; the mouse test runs in every engine.

import { type CDPSession, expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const bar = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tools' });
const slot = (page: Page, id: string) => bar(page).locator(`[data-slot="${id}"]`);

const viewport = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => {
    const v = el.editor?.getViewport();
    return v ? { x: v.x, y: v.y, zoom: v.zoom } : null;
  });

// An empty canvas at a known view, with the Hand picked from the toolbar.
async function start(page: Page) {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    editor.load({ ...editor.getDocument(), elements: [], sheets: [] });
    editor.setViewport({ x: 0, y: 0, zoom: 1 });
  });
  await slot(page, 'hand').click();
  await expect(slot(page, 'hand')).toHaveAttribute('aria-pressed', 'true');
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  const elements = () =>
    canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getDocument().elements.length);
  return { box, elements };
}

test('Hand is in the toolbar after Lasso, named in its tooltip', async ({ page }) => {
  await page.goto('/');
  const ids = await bar(page)
    .locator('[data-slot]:visible')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-slot')));
  expect(ids.slice(0, 3)).toEqual(['select', 'lasso', 'hand']);
  await expect(slot(page, 'hand')).toHaveAccessibleName(/Hand/);
});

test('a mouse drag pans the canvas, and the tool stays picked', async ({ page }) => {
  const { box, elements } = await start(page);
  await expect(svg(page)).toHaveCSS('cursor', 'grab');
  await page.mouse.move(box.x + 400, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(box.x + 350, box.y + 360, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => viewport(page)).toEqual({ x: -50, y: 60, zoom: 1 });
  expect(await elements()).toBe(0);
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getTool())).toBe('hand');
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.canUndo())).toBe(false);
});

type Finger = { x: number; y: number; id: number };
type TouchType = 'touchStart' | 'touchMove' | 'touchEnd';
const touch = (cdp: CDPSession, type: TouchType, fingers: Finger[]) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: fingers });

test.describe('on a touch screen', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'touch input by CDP: Chromium only');
  test.use({ hasTouch: true });

  test('one finger pans the canvas', async ({ page }) => {
    const { box, elements } = await start(page);
    const cdp = await page.context().newCDPSession(page);
    const finger = (x: number, y: number): Finger => ({ id: 1, x: box.x + x, y: box.y + y });
    await touch(cdp, 'touchStart', [finger(300, 300)]);
    for (let i = 1; i <= 8; i++) await touch(cdp, 'touchMove', [finger(300 + 10 * i, 300 - 5 * i)]);
    await touch(cdp, 'touchEnd', []);
    // Chromium sends touch moves with the next frame.
    await expect.poll(() => viewport(page)).toEqual({ x: 80, y: -40, zoom: 1 });
    expect(await elements()).toBe(0);
  });
});
