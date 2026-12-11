// The right-click menu's Thickness for pen and highlighter strokes (#180): quick choices in px,
// as in the prototype, the one in use ticked, each one undo step.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const menu = (page: Page) => canvas(page).getByRole('menu').first();

const stroke = (id: string, type: 'stroke' | 'highlight', size: number) => ({
  id,
  type,
  x: 300,
  y: 300,
  parentId: null,
  rotation: 0,
  z: 0,
  locked: false,
  tool: type === 'stroke' ? 'pen' : 'highlighter',
  color: type === 'stroke' ? '#e5484d' : '#ffe27a',
  opacity: type === 'stroke' ? 1 : 0.7,
  size,
  // Pen points carry a pressure; highlighter points do not.
  points:
    type === 'stroke'
      ? [
          [0, 0, 0.5],
          [60, 0, 0.5],
          [120, 0, 0.5],
        ]
      : [
          [0, 0],
          [120, 0],
        ],
});

async function load(page: Page, elements: unknown[]) {
  await page.goto('/');
  await canvas(page).evaluate((el: DevellaCanvas, elements) => {
    el.document = {
      schemaVersion: 2,
      id: 'doc_ink',
      title: 'Ink',
      layout: { mode: 'free', notebookGap: 48 },
      viewport: { x: 0, y: 0, zoom: 1 },
      canvas: { color: null, template: 'blank' },
      sheets: [],
      elements,
      assets: {},
    } as never;
  }, elements);
}

const sizeOf = (page: Page, id: string) =>
  canvas(page).evaluate(
    (el: DevellaCanvas, id) =>
      (el.getDocument()?.elements.find((e) => e.id === id) as { size?: number } | undefined)?.size,
    id,
  );

async function thicknessMenu(page: Page) {
  const box = await canvas(page).locator('svg.devella-canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.click(box.x + 360, box.y + 300, { button: 'right' });
  await menu(page).getByRole('menuitem', { name: 'Thickness' }).click();
  return canvas(page).getByRole('menuitemradio');
}

test('pen strokes: 1, 2, 3.5, 5, 8, 12 px, the one in use ticked; one undo step', async ({
  page,
}) => {
  await load(page, [stroke('p1', 'stroke', 3.5)]);
  const items = await thicknessMenu(page);
  // The tick is drawn as text before each label.
  await expect(items).toHaveText([/1$/, /2$/, /3\.5$/, /5$/, /8$/, /12$/]);
  await expect(canvas(page).getByRole('menuitemradio', { name: '3.5' })).toBeChecked();
  await canvas(page).getByRole('menuitemradio', { name: '8', exact: true }).click();
  await expect.poll(() => sizeOf(page, 'p1')).toBe(8);
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.undo());
  await expect.poll(() => sizeOf(page, 'p1')).toBe(3.5);
});

test('highlighter strokes: 10, 14, 18, 26, 36, 48 px', async ({ page }) => {
  await load(page, [stroke('h1', 'highlight', 18)]);
  const items = await thicknessMenu(page);
  await expect(items).toHaveText([/10$/, /14$/, /18$/, /26$/, /36$/, /48$/]);
  await canvas(page).getByRole('menuitemradio', { name: '48', exact: true }).click();
  await expect.poll(() => sizeOf(page, 'h1')).toBe(48);
});
