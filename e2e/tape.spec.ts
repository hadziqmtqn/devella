// Washi tape, recall covers and stickers (#35): lay tape with the tool, make it a recall cover and
// peek under it (a double-click; a single click in reading mode), place a built-in sticker from
// Insert → Stickers, and save blocks as a sticker of your own and place it again.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const toolbar = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tools' });
const picker = (page: Page) => canvas(page).getByRole('dialog', { name: 'Stickers' });

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const common = { rotation: 0, z: 0, locked: false };
const page1 = {
  id: 'p1',
  name: 'Quiz',
  x: 0,
  y: 0,
  width: 794,
  height: 1123,
  paper: { color: '#fffdf9', template: 'blank', spacing: 24, lineColor: '#e2e5ee' },
  order: 0,
};
const answer = {
  ...common,
  id: 'answer',
  type: 'text',
  parentId: 'p1',
  x: 120,
  y: 200,
  text: 'Paris',
  style: { font: 'Patrick Hand', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 },
  width: 200,
  autoWidth: false,
};
const rect = (id: string, x: number, y: number) => ({
  ...common,
  id,
  type: 'shape',
  shape: 'rect',
  parentId: null,
  x,
  y,
  width: 120,
  height: 70,
  stroke: '#2f6fd6',
  fill: null,
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
});

async function load(page: Page, elements: unknown[], sheets: unknown[] = []) {
  await canvas(page).evaluate(
    (el: DevellaCanvas, { elements, sheets }) => {
      el.document = {
        schemaVersion: 2,
        id: 'doc_tape',
        title: 'Tape',
        layout: { mode: 'free', notebookGap: 48 },
        viewport: { x: 0, y: 0, zoom: 1 },
        canvas: { color: null, template: 'blank' },
        sheets,
        elements,
        assets: {},
      } as never;
    },
    { elements, sheets },
  );
  await frame(page);
}

async function at(page: Page, x: number, y: number) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  return { x: box.x + x, y: box.y + y };
}

const elements = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) =>
    JSON.parse(JSON.stringify(el.editor?.getDocument().elements ?? [])),
  );

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await page.evaluate(() => localStorage.removeItem('devella-stickers-v1'));
});

test('lay tape over an answer, make it a recall cover, and peek under it', async ({ page }) => {
  await load(page, [answer], [page1]);
  await toolbar(page).locator('[data-slot="insert"]').click();
  await canvas(page)
    .getByRole('menuitem', { name: /^Washi tape/ })
    .click();
  const from = await at(page, 100, 216);
  const to = await at(page, 360, 216);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, from.y, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  await frame(page);

  const [, strip] = await elements(page);
  expect(strip).toMatchObject({ type: 'tape', parentId: 'p1', x: 100, y: 216 });
  expect(strip.points[1][0]).toBeCloseTo(260, 0);
  const node = svg(page).locator(`[data-id="${strip.id}"]`);
  await expect(node.locator('[data-tape-body]')).toHaveAttribute('fill-opacity', '0.78');

  // Through the API, as the bubble's Recall cover toggle does: opaque now.
  await canvas(page).evaluate((el: DevellaCanvas, id) => {
    el.editor?.setTool('select');
    el.editor?.setDrawingStyle({ cover: true }, [id]);
  }, strip.id);
  await frame(page);
  await expect(node.locator('[data-tape-body]')).toHaveAttribute('fill-opacity', '1');
  await expect(node).not.toHaveAttribute('data-peek');

  // A double-click peeks: the strip goes faint and loses its sheen; again covers it.
  const middle = await at(page, 230, 216);
  await page.mouse.dblclick(middle.x, middle.y);
  await expect(node).toHaveAttribute('data-peek', '');
  await expect(node.locator('[data-tape-body]')).toHaveCSS('fill-opacity', '0.16');
  await expect(node.locator('g[data-tape-deco]')).toBeHidden();
  await page.mouse.dblclick(middle.x, middle.y);
  await expect(node).not.toHaveAttribute('data-peek');
  // Peeking is never saved.
  const saved = await canvas(page).evaluate((el: DevellaCanvas) => JSON.stringify(el.document));
  expect(saved).not.toContain('peek');

  // In reading mode one click peeks.
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.enterReadingMode('p1'));
  await frame(page);
  const box = await node.locator('[data-tape-body]').boundingBox();
  if (!box) throw new Error('cover not drawn');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(node).toHaveAttribute('data-peek', '');
});

test('place a built-in sticker from Insert → Stickers', async ({ page }) => {
  await load(page, []);
  await toolbar(page).locator('[data-slot="insert"]').click();
  await canvas(page)
    .getByRole('menuitem', { name: /^Stickers/ })
    .click();
  await expect(picker(page)).toBeVisible();
  await expect(picker(page).getByRole('button', { name: /^(?!Remove)/ })).toHaveCount(12);
  await expect(picker(page).getByText(/Select blocks or ink/)).toBeVisible();
  await picker(page).getByRole('button', { name: 'Heart', exact: true }).click();
  await expect(picker(page)).toBeHidden();
  const [heart] = await elements(page);
  expect(heart).toMatchObject({ type: 'sticker', name: 'heart', width: 100, height: 100 });
  await expect(svg(page).locator('[data-sticker="heart"]')).toHaveCount(1);
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getSelection())).toEqual([
    heart.id,
  ]);

  // Esc closes the picker.
  await toolbar(page).locator('[data-slot="insert"]').click();
  await canvas(page)
    .getByRole('menuitem', { name: /^Stickers/ })
    .click();
  await expect(picker(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(picker(page)).toBeHidden();
});

test('save blocks as a sticker, place it again, and remove it', async ({ page }) => {
  await load(page, [rect('a', 100, 100), rect('b', 260, 100)]);
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setSelection(['a', 'b']));
  const p = await at(page, 160, 135);
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await canvas(page).getByRole('menuitem', { name: 'Save as sticker' }).click();
  await expect(canvas(page).getByRole('status')).toHaveText('Saved to your stickers');

  await toolbar(page).locator('[data-slot="insert"]').click();
  await canvas(page)
    .getByRole('menuitem', { name: /^Stickers/ })
    .click();
  const mine = picker(page).getByRole('button', { name: 'My sticker 1' });
  await expect(mine).toBeVisible();
  await mine.click();
  const after = await elements(page);
  expect(after).toHaveLength(4);
  const placed = after.slice(2);
  expect(placed[0].groupId).toBeDefined();
  expect(placed[0].groupId).toBe(placed[1].groupId);

  // It is kept in this browser: a reload still has it; × forgets it.
  await page.reload();
  await expect(svg(page)).toHaveCount(1);
  await toolbar(page).locator('[data-slot="insert"]').click();
  await canvas(page)
    .getByRole('menuitem', { name: /^Stickers/ })
    .click();
  await picker(page).getByRole('button', { name: 'Remove sticker' }).click();
  await expect(picker(page).getByRole('button', { name: 'My sticker 1' })).toHaveCount(0);
  await expect(picker(page).getByText(/Select blocks or ink/)).toBeVisible();
});

test('right-click tape: make it a cover, change its pattern and width', async ({ page }) => {
  const strip = {
    ...common,
    id: 'tape',
    type: 'tape',
    parentId: 'p1',
    x: 100,
    y: 216,
    color: '#f4b6c6',
    size: 26,
    pattern: 'plain',
    seed: 11,
    points: [
      [0, 0],
      [260, 0],
    ],
  };
  await load(page, [answer, strip], [page1]);
  const node = svg(page).locator('[data-id="tape"]');
  const menu = canvas(page).getByRole('menu');
  const middle = await at(page, 230, 216);

  await page.mouse.click(middle.x, middle.y, { button: 'right' });
  await expect(menu.getByRole('menuitemradio', { name: 'See-through' })).toBeChecked();
  await menu.getByRole('menuitemradio', { name: 'Cover tape' }).click();
  await expect(node.locator('[data-tape-body]')).toHaveAttribute('fill-opacity', '1');

  await page.mouse.click(middle.x, middle.y, { button: 'right' });
  await expect(menu.getByRole('menuitemradio', { name: 'Cover tape' })).toBeChecked();
  await menu.getByRole('menuitem', { name: 'Pattern' }).click();
  await canvas(page).getByRole('menuitemradio', { name: 'Stripes' }).click();
  await page.mouse.click(middle.x, middle.y, { button: 'right' });
  await menu.getByRole('menuitem', { name: 'Width' }).click();
  await canvas(page).getByRole('menuitemradio', { name: '36', exact: true }).click();

  const [, tape] = await elements(page);
  expect(tape).toMatchObject({ cover: true, pattern: 'stripes', size: 36 });
  // One undo step each: undo puts the width back only.
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.undo());
  const [, undone] = await elements(page);
  expect(undone).toMatchObject({ cover: true, pattern: 'stripes', size: 26 });
});
