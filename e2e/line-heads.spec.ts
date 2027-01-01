// The heads at a line's ends, chosen in the settings panel: on the canvas, on the blocks the line
// is attached to, and in the exported picture.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const panel = (page: Page) => canvas(page).getByRole('complementary', { name: 'Settings' });
const row = (page: Page, id: string) => panel(page).locator(`[data-row="${id}"]`);
const pick = (page: Page, id: string, name: string) =>
  row(page, id).getByRole('button', { name, exact: true });

const base = { parentId: null, rotation: 0, z: 0, locked: false };
const look = { stroke: 'auto', fill: null, strokeStyle: 'neat', wobble: 0, seed: 1 };
const rect = (id: string, x: number) => ({
  ...base,
  ...look,
  id,
  type: 'shape',
  shape: 'rect',
  x,
  y: 200,
  width: 140,
  height: 100,
});
const line = (id: string, y: number, extra = {}) => ({
  ...base,
  ...look,
  id,
  type: 'shape',
  shape: 'line',
  x: 200,
  y,
  width: 200,
  height: 0,
  ...extra,
});

const element = (page: Page, id: string) =>
  canvas(page).evaluate(
    (el: DevellaCanvas, id) =>
      JSON.parse(JSON.stringify(el.getDocument()?.elements.find((e) => e.id === id) ?? null)),
    id,
  );

async function open(page: Page, ids: string[]) {
  await canvas(page).evaluate((el: DevellaCanvas, ids) => el.editor?.setSelection(ids), ids);
  await canvas(page)
    .getByRole('toolbar', { name: 'Quick settings' })
    .getByRole('button', { name: 'More settings' })
    .click();
  await expect(panel(page)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect(canvas(page).locator('svg.devella-canvas')).toBeVisible();
  await canvas(page).evaluate(
    (el: DevellaCanvas, elements) => {
      el.document = {
        schemaVersion: 2,
        id: 'doc_heads',
        title: 'Heads',
        layout: { mode: 'free', notebookGap: 48 },
        viewport: { x: 0, y: 0, zoom: 1 },
        canvas: { color: null, template: 'blank' },
        sheets: [],
        elements,
        assets: {},
      } as never;
    },
    [
      rect('a', 100),
      rect('b', 500),
      line('tied', 250, { startBinding: { elementId: 'a' }, endBinding: { elementId: 'b' } }),
      line('free', 500),
      line('other', 560, { shape: 'arrow' }),
    ] as unknown[],
  );
});

test('one to many between two blocks: chosen apart, on the edge, undone', async ({ page }) => {
  await open(page, ['tied']);
  await expect(pick(page, 'start-head', 'No head')).toHaveAttribute('aria-pressed', 'true');
  await pick(page, 'start-head', 'Crow’s foot: one').click();
  await pick(page, 'end-head', 'Crow’s foot: many').click();
  await expect(pick(page, 'end-head', 'Crow’s foot: many')).toHaveAttribute('aria-pressed', 'true');
  for (const kind of ['Plain line', 'Line with an arrowhead']) {
    await expect(pick(page, 'line-type', kind)).toHaveAttribute('aria-pressed', 'false');
  }
  const tied = await element(page, 'tied');
  expect(tied).toMatchObject({ startHead: 'one', endHead: 'many' });
  // From edge to edge: a's right side is at 240, b's left side at 500.
  expect(tied.x).toBeCloseTo(240);
  expect(tied.x + tied.width).toBeCloseTo(500);
  // Moving the block takes the foot along.
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.move(box.x + 600, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 600, box.y + 350, { steps: 5 });
  await page.mouse.up();
  const moved = await element(page, 'tied');
  const b = await element(page, 'b');
  expect(b.y).toBeGreaterThan(300);
  expect(moved.x + moved.width).toBeCloseTo(b.x);
  expect(moved.y + moved.height).toBeGreaterThan(300);
  await canvas(page).evaluate((el: DevellaCanvas) => {
    el.editor?.undo();
    el.editor?.undo();
  });
  expect(await element(page, 'tied')).not.toHaveProperty('endHead');
  expect(await element(page, 'tied')).toHaveProperty('startHead', 'one');
});

test('several lines at once, and back to a plain line', async ({ page }) => {
  await open(page, ['free', 'other']);
  // They differ, so nothing is pressed.
  await expect(row(page, 'end-head').locator('[aria-pressed="true"]')).toHaveCount(0);
  await pick(page, 'end-head', 'Crow’s foot: one or many').click();
  for (const id of ['free', 'other']) {
    expect((await element(page, id)).endHead).toBe('one-or-many');
  }
  await pick(page, 'line-type', 'Plain line').click();
  for (const id of ['free', 'other']) {
    const el = await element(page, id);
    expect(el.shape).toBe('line');
    expect(el).not.toHaveProperty('endHead');
  }
});

test('a press on a toe selects the line, and the export draws the same path', async ({ page }) => {
  await canvas(page).evaluate((el: DevellaCanvas) => {
    el.editor?.updateLines({ endHead: 'many' }, ['free']);
  });
  const path = canvas(page).locator('[data-id="free"] path[data-line]');
  await expect(path).toHaveAttribute('d', /M400 490L380 500L400 510/);
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.click(box.x + 399, box.y + 509.5);
  expect(
    await canvas(page).evaluate((el: DevellaCanvas) => [...(el.editor?.getSelection() ?? [])]),
  ).toEqual(['free']);
  const [svg] = await canvas(page).evaluate(
    (el: DevellaCanvas) => el.editor?.exportSvg({ scope: 'canvas' }) ?? [],
  );
  expect(svg).toContain('L380 500L400 510');
});
