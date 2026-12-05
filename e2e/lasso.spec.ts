import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// Lasso three elements (two blocks and a pen stroke), move, scale and turn them with the group
// frame, then undo each step (#30).

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const overlay = (page: Page) => svg(page).locator('[data-layer="overlay"]');

const common = { parentId: null, rotation: 0, z: 0, locked: false };
const rect = (id: string, x: number, y: number) => ({
  ...common,
  id,
  type: 'shape',
  shape: 'rect',
  x,
  y,
  width: 120,
  height: 80,
  stroke: 'auto',
  fill: null,
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
});
const stroke = {
  ...common,
  id: 'ink',
  type: 'stroke',
  tool: 'pen',
  color: '#222222',
  size: 4,
  x: 160,
  y: 320,
  points: Array.from({ length: 12 }, (_, i) => [i * 15, Math.sin(i) * 10, 0.5]),
};

// Free layout, no sheets, viewport at the origin: a canvas point is a world point.
const doc = {
  schemaVersion: 2,
  id: 'doc_lasso',
  title: 'Lasso',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [rect('a', 140, 140), rect('b', 340, 160), stroke, rect('far', 700, 140)],
  assets: {},
};

type El = { x: number; y: number; width: number; height: number; rotation: number; size: number };

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const selection = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => [...(el.editor?.getSelection() ?? [])].sort());

const element = (page: Page, id: string) =>
  canvas(page).evaluate((el: DevellaCanvas, id) => {
    const found = el.getDocument()?.elements.find((e) => e.id === id);
    return JSON.parse(JSON.stringify(found)) as El;
  }, id) as Promise<El>;

async function at(page: Page, x: number, y: number) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  return { x: box.x + x, y: box.y + y };
}

// A press, a path through `points`, and a release.
async function trace(page: Page, points: [number, number][]) {
  const [first, ...rest] = points as [[number, number], ...[number, number][]];
  const a = await at(page, ...first);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (const p of rest) {
    const b = await at(page, ...p);
    await page.mouse.move(b.x, b.y, { steps: 5 });
  }
  await page.mouse.up();
}

// Where a group handle is drawn, after the overlay caught up with the last change.
async function groupHandle(page: Page, name: string) {
  await frame(page);
  await frame(page);
  const node = overlay(page).locator(`[data-group-handle="${name}"]`);
  await expect(node).toHaveCount(1);
  if (name === 'rotate') {
    return [Number(await node.getAttribute('cx')), Number(await node.getAttribute('cy'))] as [
      number,
      number,
    ];
  }
  const x = Number(await node.getAttribute('x'));
  const y = Number(await node.getAttribute('y'));
  const w = Number(await node.getAttribute('width'));
  return [x + w / 2, y + w / 2] as [number, number];
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, doc);
  await frame(page);
});

test('lasso three elements, scale and turn them, then undo', async ({ page }) => {
  await canvas(page).getByRole('toolbar', { name: 'Tools' }).locator('[data-slot="lasso"]').click();
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getTool())).toBe('lasso');

  // A loop around a, b and the stroke; "far" stays out.
  await trace(page, [
    [100, 100],
    [520, 100],
    [520, 400],
    [100, 400],
    [100, 110],
  ]);
  expect(await selection(page)).toEqual(['a', 'b', 'ink']);
  await expect(overlay(page).locator('[data-group-frame]')).toHaveCount(1);

  // Dragging inside the selection moves it.
  await trace(page, [
    [300, 260],
    [320, 280],
  ]);
  expect((await element(page, 'a')).x).toBe(160);
  expect((await element(page, 'ink')).y).toBe(340);

  // The se corner scales everything from the nw corner.
  const se = await groupHandle(page, 'se');
  const nw = await groupHandle(page, 'nw');
  await trace(page, [se, [nw[0] + (se[0] - nw[0]) * 1.5, nw[1] + (se[1] - nw[1]) * 1.5]]);
  const scaled = await element(page, 'a');
  expect(scaled.width).toBeGreaterThan(170);
  expect(scaled.width).toBeLessThan(190);
  expect((await element(page, 'ink')).size).toBeGreaterThan(5.5);

  // The knob turns everything around the frame's centre; Shift steps by 15°.
  const knob = await groupHandle(page, 'rotate');
  const frameEl = overlay(page).locator('[data-group-frame]');
  const fx = Number(await frameEl.getAttribute('x'));
  const fy = Number(await frameEl.getAttribute('y'));
  const fw = Number(await frameEl.getAttribute('width'));
  const fh = Number(await frameEl.getAttribute('height'));
  const c = [fx + fw / 2, fy + fh / 2] as const;
  // A quarter turn clockwise: the knob's offset from the centre turned by 90°.
  const turned: [number, number] = [c[0] - (knob[1] - c[1]), c[1] + (knob[0] - c[0])];
  await page.keyboard.down('Shift');
  await trace(page, [knob, turned]);
  await page.keyboard.up('Shift');
  expect((await element(page, 'a')).rotation).toBe(90);
  expect((await element(page, 'b')).rotation).toBe(90);
  expect((await element(page, 'far')).x).toBe(700);

  // Each gesture was one undo step.
  await page.keyboard.press('ControlOrMeta+z');
  expect((await element(page, 'a')).rotation).toBe(0);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await element(page, 'a')).width).toBe(120);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await element(page, 'a')).x).toBe(140);
  expect((await element(page, 'ink')).y).toBe(320);
});
