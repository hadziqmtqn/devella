import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { bigDocument, example } from './big-document';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const zoomLabel = (page: Page) => canvas(page).locator('[data-zoom]');

const viewport = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => ({ ...el.getDocument()?.viewport }));

// The editor draws on the next animation frame.
const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

// Shows `doc` and waits for its `devella-change` (origin `api`), which comes once the change
// delay has passed, so a listener added afterwards hears only the test's own changes.
async function load(page: Page, doc: unknown) {
  await canvas(page).evaluate(
    (el: DevellaCanvas, d) =>
      new Promise<void>((resolve) => {
        el.addEventListener('devella-change', () => resolve(), { once: true });
        el.document = d;
      }),
    doc,
  );
  await frame(page);
}

async function canvasPoint(page: Page, x: number, y: number) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  return { x: box.x + x, y: box.y + y };
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await load(page, example);
});

test('the wheel pans: vertically, and sideways with Shift', async ({ page }) => {
  const at = await canvasPoint(page, 300, 200);
  await page.mouse.move(at.x, at.y);
  await page.mouse.wheel(0, 120);
  await expect.poll(() => viewport(page)).toEqual({ x: 0, y: -120, zoom: 1 });

  await page.keyboard.down('Shift');
  await page.mouse.wheel(0, 80);
  await page.keyboard.up('Shift');
  await expect.poll(() => viewport(page)).toEqual({ x: -80, y: -120, zoom: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('a pan moves the painted canvas, and input lands where the canvas shows it', async ({
  page,
}) => {
  const world = svg(page).locator('[data-layer="world"]');
  await expect(world).toHaveAttribute('transform', 'translate(0 0) scale(1)');
  const at = { x: 300, y: 200 };
  const point = await canvasPoint(page, at.x, at.y);
  await page.mouse.move(point.x, point.y);
  await page.mouse.wheel(0, 120);
  // The compositor moves what was painted (#65); the world keeps the transform it was painted with.
  await expect
    .poll(() => svg(page).evaluate((el) => (el as SVGSVGElement).style.transform))
    .toBe('translate(0px, -120px)');
  await expect(world).toHaveAttribute('transform', 'translate(0 0) scale(1)');

  // A right-click before the pan settles reports the point where the canvas shows it: the pointer
  // is measured from where the canvas stands, not where it moved.
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const w = window as unknown as { menuAt: unknown };
    el.editor?.on('contextmenu', (event) => {
      w.menuAt = { screen: event.screen, world: event.world };
    });
  });
  await page.mouse.click(point.x, point.y, { button: 'right' });
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { menuAt: unknown }).menuAt))
    .toEqual({ screen: at, world: { x: at.x, y: at.y + 120 } });
  await page.keyboard.press('Escape');

  // Ctrl + wheel in the same gesture: the zoom keeps the world point under the pointer.
  const before = await viewport(page);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -40);
  await page.keyboard.up('Control');
  const after = await viewport(page);
  expect(after.zoom).toBeGreaterThan(1);
  const worldAt = (v: typeof before) => ({
    x: (at.x - (v.x ?? 0)) / (v.zoom ?? 1),
    y: (at.y - (v.y ?? 0)) / (v.zoom ?? 1),
  });
  expect(worldAt(after).x).toBeCloseTo(worldAt(before).x, 3);
  expect(worldAt(after).y).toBeCloseTo(worldAt(before).y, 3);
  // A zoom draws the world at its scale every frame: nothing is moved on the compositor.
  await expect
    .poll(() => svg(page).evaluate((el) => (el as SVGSVGElement).style.transform))
    .toBe('');

  // Once the view settles, the world is painted for where it stopped.
  const settled = await viewport(page);
  await expect(world).toHaveAttribute(
    'transform',
    `translate(${Math.round((settled.x ?? 0) * 100) / 100} ${Math.round((settled.y ?? 0) * 100) / 100}) scale(${settled.zoom})`,
  );
});

test('Ctrl + wheel zooms around the pointer and updates the zoom label', async ({ page }) => {
  await expect(zoomLabel(page)).toHaveText('100%');
  const at = { x: 300, y: 200 };
  const point = await canvasPoint(page, at.x, at.y);
  await page.mouse.move(point.x, point.y);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');

  await expect.poll(async () => (await viewport(page)).zoom).toBeCloseTo(Math.exp(0.4), 6);
  const { x = 0, y = 0, zoom = 1 } = await viewport(page);
  // The world point under the pointer did not move.
  expect((at.x - x) / zoom).toBeCloseTo(at.x, 6);
  expect((at.y - y) / zoom).toBeCloseTo(at.y, 6);
  await expect(zoomLabel(page)).toHaveText('149%');
  await expect(svg(page).locator('[data-layer="world"]')).toHaveAttribute(
    'transform',
    /scale\(1\.49/,
  );
});

test('zoom stops at 10% and 400%', async ({ page }) => {
  const point = await canvasPoint(page, 200, 200);
  await page.mouse.move(point.x, point.y);
  await page.keyboard.down('Control');
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, -100);
  await expect(zoomLabel(page)).toHaveText('400%');
  for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 100);
  await page.keyboard.up('Control');
  await expect(zoomLabel(page)).toHaveText('10%');
  expect((await viewport(page)).zoom).toBe(0.1);
});

test('Space + drag pans; panning is saved but is not an undo step', async ({ page }) => {
  const changed = canvas(page).evaluate(
    (el: DevellaCanvas) =>
      new Promise<{ origin: string; viewport: unknown }>((resolve) =>
        el.addEventListener('devella-change', (e) =>
          resolve({ origin: e.detail.origin, viewport: e.detail.document.viewport }),
        ),
      ),
  );
  const from = await canvasPoint(page, 400, 300);
  await page.mouse.move(from.x, from.y);
  await page.keyboard.down(' ');
  await expect(svg(page)).toHaveCSS('cursor', 'grab');
  await page.mouse.down();
  await page.mouse.move(from.x - 150, from.y + 60, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up(' ');

  expect(await viewport(page)).toEqual({ x: -150, y: 60, zoom: 1 });
  expect(await changed).toEqual({ origin: 'user', viewport: { x: -150, y: 60, zoom: 1 } });
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.undo())).toBe(false);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('a plain drag does not pan; a middle-button drag does', async ({ page }) => {
  const from = await canvasPoint(page, 400, 300);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 100, from.y + 100, { steps: 3 });
  await page.mouse.up();
  expect(await viewport(page)).toEqual({ x: 0, y: 0, zoom: 1 });

  await page.mouse.move(from.x, from.y);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(from.x + 40, from.y - 30, { steps: 3 });
  await page.mouse.up({ button: 'middle' });
  expect(await viewport(page)).toEqual({ x: 40, y: -30, zoom: 1 });
});

test('only elements near the screen are in the DOM', async ({ page }) => {
  await load(page, bigDocument(2000));
  const drawn = () => svg(page).locator('[data-id]').count();
  const near = await drawn();
  expect(near).toBeGreaterThan(0);
  expect(near).toBeLessThan(2000);
  await expect(svg(page).locator('[data-id="el_0"]')).toHaveCount(1);
  await expect(svg(page).locator('[data-id="el_1960"]')).toHaveCount(0);

  // Pan to the bottom of the page: its last row comes in, the first ones go.
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const doc = el.getDocument();
    if (doc) el.load({ ...doc, viewport: { x: 0, y: -7600, zoom: 1 } });
  });
  await frame(page);
  await expect(svg(page).locator('[data-id="el_1960"]')).toHaveCount(1);
  await expect(svg(page).locator('[data-id="el_0"]')).toHaveCount(0);

  // Zoomed out to 10% from the top-left corner, the whole page is near the screen.
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const doc = el.getDocument();
    if (doc) el.load({ ...doc, viewport: { x: 0, y: 0, zoom: 1 } });
  });
  const point = await canvasPoint(page, 10, 10);
  await page.mouse.move(point.x, point.y);
  await page.keyboard.down('Control');
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 100);
  await page.keyboard.up('Control');
  await expect(zoomLabel(page)).toHaveText('10%');
  await expect.poll(drawn).toBe(2000);
});
