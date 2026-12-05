// Helpers the clipboard and arrange specs share: a document of rectangles, the elements, clicks
// and right clicks in canvas coordinates (free layout, viewport at the origin: world = canvas).

import { expect, type Locator, type Page } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

export const canvas = (page: Page) => page.locator('devella-canvas');
export const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
export const menus = (page: Page) => canvas(page).locator('.devella-ctx');
export const item = (page: Page, name: string): Locator =>
  canvas(page).getByRole('menuitem', { name, exact: true });

export const rect = (id: string, x: number, y: number, extra: Record<string, unknown> = {}) => ({
  id,
  parentId: null,
  rotation: 0,
  z: 0,
  locked: false,
  type: 'shape',
  shape: 'rect',
  x,
  y,
  width: 100,
  height: 60,
  stroke: '#2f6fd6',
  fill: null,
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
  ...extra,
});

export const page1 = (id: string, x: number) => ({
  id,
  name: id,
  x,
  y: 40,
  width: 360,
  height: 480,
  paper: { color: '#fffdf9', template: 'blank', spacing: 28, lineColor: '#d8d4ea' },
  order: x,
});

export type El = {
  id: string;
  type: string;
  parentId: string | null;
  x: number;
  y: number;
  stroke?: string;
  fill?: string | null;
  groupId?: string;
};

export const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

export const elements = (page: Page): Promise<El[]> =>
  canvas(page).evaluate((el: DevellaCanvas) =>
    JSON.parse(JSON.stringify(el.getDocument()?.elements ?? [])),
  );

export const selection = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => [...(el.editor?.getSelection() ?? [])]);

export async function load(page: Page, els: unknown[], sheets: unknown[] = []) {
  await canvas(page).evaluate(
    (el: DevellaCanvas, d) => {
      el.document = d;
    },
    {
      schemaVersion: 2,
      id: 'doc_arrange',
      title: 'Arrange',
      layout: { mode: 'free', notebookGap: 48 },
      viewport: { x: 0, y: 0, zoom: 1 },
      canvas: { color: null, template: 'blank' },
      sheets,
      elements: els,
      assets: {},
    },
  );
  await frame(page);
}

async function at(page: Page, x: number, y: number) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  return { x: box.x + x, y: box.y + y };
}

export async function click(page: Page, x: number, y: number, shift = false) {
  const p = await at(page, x, y);
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.click(p.x, p.y);
  if (shift) await page.keyboard.up('Shift');
}

export async function rightClick(page: Page, x: number, y: number) {
  const p = await at(page, x, y);
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await expect(menus(page)).toHaveCount(1);
}

export async function open(page: Page) {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await load(page, []);
}
