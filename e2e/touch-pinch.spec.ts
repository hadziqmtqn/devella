// Two fingers on a touch screen (#212): they zoom around their midpoint and pan with it, in any
// tool; the second finger drops what the first one started. Real touch input comes from CDP, so
// this runs in Chromium only; the controller's handling is the same in every engine (unit tests).

import { type CDPSession, expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

test.skip(({ browserName }) => browserName !== 'chromium', 'touch input by CDP: Chromium only');
test.use({ hasTouch: true });

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');

type Finger = { x: number; y: number; id: number };

const viewport = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => {
    const v = el.getDocument()?.viewport;
    return v ? { x: v.x, y: v.y, zoom: v.zoom } : null;
  });

async function start(page: Page) {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    editor.load({ ...editor.getDocument(), elements: [], sheets: [] });
    editor.setViewport({ x: 0, y: 0, zoom: 1 });
  });
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  const cdp = await page.context().newCDPSession(page);
  // Canvas px to page px for CDP.
  const finger = (id: number, x: number, y: number): Finger => ({ id, x: box.x + x, y: box.y + y });
  return { cdp, finger };
}

type TouchType = 'touchStart' | 'touchMove' | 'touchEnd';
const touch = (cdp: CDPSession, type: TouchType, fingers: Finger[]) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: fingers });

test('pinching out zooms in around the midpoint and pans with it', async ({ page }) => {
  const { cdp, finger } = await start(page);
  await touch(cdp, 'touchStart', [finger(1, 300, 300)]);
  await touch(cdp, 'touchStart', [finger(1, 300, 300), finger(2, 400, 300)]);
  // The spread doubles, and the midpoint moves from (350, 300) to (350, 350).
  for (let i = 1; i <= 10; i++) {
    const half = 50 + 5 * i;
    const y = 300 + 5 * i;
    await touch(cdp, 'touchMove', [finger(1, 350 - half, y), finger(2, 350 + half, y)]);
  }
  await touch(cdp, 'touchEnd', []);
  await expect.poll(async () => (await viewport(page))?.zoom).toBeCloseTo(2, 2);
  const v = await viewport(page);
  // World (350, 300), under the first midpoint, is now under (350, 350).
  expect((v?.x ?? 0) + 350 * (v?.zoom ?? 0)).toBeCloseTo(350, 0);
  expect((v?.y ?? 0) + 300 * (v?.zoom ?? 0)).toBeCloseTo(350, 0);
});

test('with the pen picked, a pinch leaves no stroke and no undo step', async ({ page }) => {
  const { cdp, finger } = await start(page);
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('pen'));
  // The first finger starts drawing, then the second one lands.
  await touch(cdp, 'touchStart', [finger(1, 300, 300)]);
  await touch(cdp, 'touchMove', [finger(1, 320, 310)]);
  await touch(cdp, 'touchMove', [finger(1, 340, 320)]);
  await touch(cdp, 'touchStart', [finger(1, 340, 320), finger(2, 440, 320)]);
  await touch(cdp, 'touchMove', [finger(1, 300, 320), finger(2, 480, 320)]);
  // Chromium sends touch moves with the next frame.
  await expect.poll(async () => (await viewport(page))?.zoom).toBeGreaterThan(1.5);
  // Finger 2 lifted (a CDP touchEnd with points releases those): finger 1 neither draws nor
  // pans until it is lifted too.
  await touch(cdp, 'touchEnd', [finger(2, 480, 320)]);
  const after = await viewport(page);
  await touch(cdp, 'touchMove', [finger(1, 200, 400)]);
  await touch(cdp, 'touchEnd', []);

  await page.waitForTimeout(100);
  expect(await viewport(page)).toEqual(after);
  const state = await canvas(page).evaluate((el: DevellaCanvas) => ({
    elements: el.getDocument()?.elements.length,
    undo: el.editor?.canUndo(),
  }));
  expect(state).toEqual({ elements: 0, undo: false });

  // A single finger still draws.
  await touch(cdp, 'touchStart', [finger(3, 100, 100)]);
  await touch(cdp, 'touchMove', [finger(3, 150, 120)]);
  await touch(cdp, 'touchMove', [finger(3, 200, 140)]);
  await touch(cdp, 'touchEnd', []);
  await expect
    .poll(() => canvas(page).evaluate((el: DevellaCanvas) => el.getDocument()?.elements.length))
    .toBe(1);
});
