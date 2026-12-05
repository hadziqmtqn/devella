import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const overlay = (page: Page) => svg(page).locator('[data-layer="overlay"]');

const common = { parentId: null, rotation: 0, z: 0, locked: false };
const rect = (id: string, x: number, y: number, width = 120, height = 80, extra = {}) => ({
  ...common,
  id,
  type: 'shape',
  shape: 'rect',
  x,
  y,
  width,
  height,
  stroke: 'auto',
  fill: null,
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
  ...extra,
});

// Free layout, no sheets, viewport at the origin: a canvas point is a world point.
const doc = {
  schemaVersion: 2,
  id: 'doc_selection',
  title: 'Selection',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [
    rect('a', 100, 100),
    rect('b', 400, 100),
    rect('c', 100, 320),
    rect('locked', 400, 320, 120, 80, { locked: true }),
  ],
  assets: {},
};

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const selection = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => [...(el.editor?.getSelection() ?? [])]);

const element = (page: Page, id: string) =>
  canvas(page).evaluate((el: DevellaCanvas, id) => {
    const found = el.getDocument()?.elements.find((e) => e.id === id);
    return found ? JSON.parse(JSON.stringify(found)) : null;
  }, id);

const count = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => el.getDocument()?.elements.length ?? 0);

async function at(page: Page, x: number, y: number) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  return { x: box.x + x, y: box.y + y };
}

async function click(page: Page, x: number, y: number, modifiers: ('Shift' | 'Alt')[] = []) {
  const p = await at(page, x, y);
  for (const key of modifiers) await page.keyboard.down(key);
  await page.mouse.click(p.x, p.y);
  for (const key of modifiers) await page.keyboard.up(key);
}

async function drag(
  page: Page,
  from: [number, number],
  to: [number, number],
  modifiers: ('Shift' | 'Alt')[] = [],
) {
  const a = await at(page, ...from);
  const b = await at(page, ...to);
  await page.mouse.move(a.x, a.y);
  // Held from the press on, as a person does: Shift at the press decides what a box drag adds.
  for (const key of modifiers) await page.keyboard.down(key);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
  for (const key of modifiers) await page.keyboard.up(key);
}

// Where a handle is drawn, in canvas coordinates (world = canvas at this viewport). The overlay is
// drawn on the next animation frame, so right after a drag it can still show the handles of an
// earlier pointer move; under load (#85) the knob was read two resize steps behind, the press
// missed it and started a box selection. Waiting a frame reads where the handle is now.
async function handle(page: Page, name: string) {
  await frame(page);
  const node = overlay(page).locator(`[data-handle="${name}"]`);
  await expect(node).toHaveCount(1);
  const cx = Number(await node.getAttribute('cx'));
  const cy = Number(await node.getAttribute('cy'));
  return [cx, cy] as [number, number];
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, doc);
  await frame(page);
});

test('a click selects; Shift adds; a box drag selects what it overlaps; Esc clears', async ({
  page,
}) => {
  await click(page, 160, 140);
  expect(await selection(page)).toEqual(['a']);
  await expect(overlay(page).locator('[data-selected="a"]')).toHaveCount(1);
  await expect(overlay(page).locator('[data-handle]')).toHaveCount(9);

  await click(page, 460, 140, ['Shift']);
  expect(await selection(page)).toEqual(['a', 'b']);
  await expect(overlay(page).locator('[data-handle]')).toHaveCount(0);

  await click(page, 300, 260);
  expect(await selection(page)).toEqual([]);

  await drag(page, [60, 280], [180, 360]);
  expect(await selection(page)).toEqual(['c']);
  await drag(page, [60, 60], [140, 120], ['Shift']);
  expect(await selection(page)).toEqual(['c', 'a']);

  await page.keyboard.press('Escape');
  expect(await selection(page)).toEqual([]);
  await expect(overlay(page).locator('[data-selected]')).toHaveCount(0);
});

test('dragging moves the selection; one Ctrl/Cmd + Z puts it back', async ({ page }) => {
  await click(page, 160, 140);
  await click(page, 160, 360, ['Shift']);
  await drag(page, [160, 140], [237, 183], ['Alt']);
  expect(await element(page, 'a')).toMatchObject({ x: 177, y: 143 });
  expect(await element(page, 'c')).toMatchObject({ x: 177, y: 363 });

  await page.keyboard.press('ControlOrMeta+z');
  expect(await element(page, 'a')).toMatchObject({ x: 100, y: 100 });
  expect(await element(page, 'c')).toMatchObject({ x: 100, y: 320 });
  await page.keyboard.press('ControlOrMeta+Shift+z');
  expect(await element(page, 'a')).toMatchObject({ x: 177, y: 143 });
});

test('moving snaps to another block and shows a guide', async ({ page }) => {
  await click(page, 160, 360);
  const from = await at(page, 160, 360);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  // c's top edge lands 4 px below b's... then snaps up to b's top, 100.
  const to = await at(page, 460, 144);
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await frame(page);
  await expect(overlay(page).locator('[data-guide="y:100"]')).toHaveCount(1);
  await page.mouse.up();
  expect(await element(page, 'c')).toMatchObject({ y: 100 });
  await frame(page);
  await expect(overlay(page).locator('[data-guide]')).toHaveCount(0);
});

test('a handle resizes and the knob turns; each is one undo step', async ({ page }) => {
  await click(page, 160, 140);
  const se = await handle(page, 'se');
  await drag(page, se, [se[0] + 60, se[1] + 40], ['Alt']);
  expect(await element(page, 'a')).toMatchObject({ x: 100, y: 100, width: 180, height: 120 });

  // Turn with Shift: 15° steps around the centre (190, 160).
  const knob = await handle(page, 'rotate');
  const c = { x: 190, y: 160 };
  const r = Math.hypot(knob[0] - c.x, knob[1] - c.y);
  const start = Math.atan2(knob[1] - c.y, knob[0] - c.x);
  const angle = start + (50 * Math.PI) / 180;
  const p = await at(page, ...knob);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.keyboard.down('Shift');
  const q = await at(page, c.x + r * Math.cos(angle), c.y + r * Math.sin(angle));
  await page.mouse.move(q.x, q.y, { steps: 8 });
  await frame(page);
  await expect(overlay(page).locator('[data-angle="45"]')).toHaveCount(1);
  await page.mouse.up();
  await page.keyboard.up('Shift');
  expect((await element(page, 'a')).rotation).toBe(45);

  await page.keyboard.press('ControlOrMeta+z');
  expect((await element(page, 'a')).rotation).toBe(0);
  expect(await element(page, 'a')).toMatchObject({ width: 180, height: 120 });
  await page.keyboard.press('ControlOrMeta+z');
  expect(await element(page, 'a')).toMatchObject({ width: 120, height: 80 });
});

test('arrows nudge, Ctrl/Cmd + D duplicates, Delete deletes', async ({ page }) => {
  await click(page, 160, 140);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  expect(await element(page, 'a')).toMatchObject({ x: 101, y: 110 });

  await page.keyboard.press('ControlOrMeta+d');
  const [copy] = await selection(page);
  expect(copy).toBeDefined();
  expect(copy).not.toBe('a');
  expect(await element(page, copy as string)).toMatchObject({ x: 117, y: 126 });
  expect(await count(page)).toBe(5);

  await page.keyboard.press('Delete');
  expect(await count(page)).toBe(4);
  expect(await selection(page)).toEqual([]);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await count(page)).toBe(5);
});

test('a locked block can be selected, not moved or deleted', async ({ page }) => {
  await click(page, 460, 360);
  expect(await selection(page)).toEqual(['locked']);
  await expect(overlay(page).locator('[data-selected="locked"]')).toHaveAttribute(
    'stroke-dasharray',
    /.+/,
  );
  await expect(overlay(page).locator('[data-handle]')).toHaveCount(0);
  await drag(page, [460, 360], [560, 460]);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Delete');
  expect(await element(page, 'locked')).toMatchObject({ x: 400, y: 320 });

  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.unlockElements());
  await drag(page, [460, 360], [560, 460], ['Alt']);
  expect(await element(page, 'locked')).toMatchObject({ x: 500, y: 420, locked: false });
});
