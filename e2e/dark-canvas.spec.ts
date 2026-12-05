import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// Spec, "Bentuk dan warna": on a dark canvas, elements outside a sheet use colours derived from
// the same hue; on paper every colour shows as chosen.

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
// Whichever surface is typing: the rich text one (text, notes) or the textarea (labels, cells).
const textarea = (page: Page) => canvas(page).locator('[data-devella-text-editor]:visible');

const PINK = 'rgb(255, 201, 201)'; // #ffc9c9, a pastel fill
const PINK_ON_DARK = 'rgb(68, 29, 29)'; // #441d1d: the same hue at lightness 19%
const YELLOW_ON_DARK = 'rgb(68, 61, 29)'; // #443d1d: the note's #fff3bf at lightness 19%
const LIGHT_INK = 'rgb(236, 235, 243)'; // #ecebf3

const common = { rotation: 0, z: 0, locked: false };
const pastel = (id: string, parentId: string | null, x: number) => ({
  ...common,
  id,
  parentId,
  type: 'shape',
  shape: 'rect',
  x,
  y: 60,
  width: 160,
  height: 100,
  stroke: 'auto',
  fill: '#ffc9c9',
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
});

// Free layout, viewport at the origin: a sheet on the left with one pastel shape on it, and the
// same shape and a sticky note loose on the canvas to its right.
const doc = {
  schemaVersion: 2,
  id: 'doc_dark',
  title: 'Dark canvas',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [
    {
      id: 's',
      name: 'Page 1',
      x: 0,
      y: 0,
      width: 400,
      height: 320,
      paper: { color: '#fffdf9', template: 'blank', spacing: 32, lineColor: '#d8d4e8' },
      order: 0,
    },
  ],
  elements: [
    pastel('on-paper', 's', 60),
    pastel('loose', null, 480),
    {
      ...common,
      id: 'note',
      parentId: null,
      type: 'note',
      x: 480,
      y: 220,
      width: 200,
      minHeight: 100,
      padding: 20,
      color: '#fff3bf',
      text: 'Call Sam',
      style: { font: 'Patrick Hand', fontSize: 20, color: 'auto', align: 'left', lineHeight: 1.3 },
    },
  ],
  assets: {},
};

// The drawn fill of `id`. Checks retry (`toHaveCSS`): blocks are drawn again when the fonts finish
// loading, so a node read once can already be detached.
const filled = (page: Page, id: string) => svg(page).locator(`[data-id="${id}"] [data-fill]`);

const setCanvas = (page: Page, color: string | null) =>
  canvas(page).evaluate((el: DevellaCanvas, c) => el.editor?.setCanvas({ color: c }), color);

// Tags the drawn node of `id`, so a later check can tell whether it was drawn again.
const tag = (page: Page, id: string) =>
  svg(page)
    .locator(`[data-id="${id}"]`)
    .evaluate((el) => {
      (el as unknown as { kept: boolean }).kept = true;
    });
const kept = (page: Page, id: string) =>
  svg(page)
    .locator(`[data-id="${id}"]`)
    .evaluate((el) => (el as unknown as { kept?: boolean }).kept === true);

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, doc);
  await expect(svg(page).locator('[data-id="loose"]')).toHaveCount(1);
});

test('a dark canvas colour darkens a pastel shape outside a sheet; on a sheet it keeps its colour', async ({
  page,
}) => {
  await expect(filled(page, 'loose')).toHaveCSS('fill', PINK);
  await tag(page, 'on-paper');

  await setCanvas(page, '#1e1d2b');
  await expect(filled(page, 'loose')).toHaveCSS('fill', PINK_ON_DARK);
  await expect(filled(page, 'on-paper')).toHaveCSS('fill', PINK);
  // Only loose elements are drawn again.
  expect(await kept(page, 'on-paper')).toBe(true);

  // Back to a light canvas: the chosen colour returns.
  await setCanvas(page, '#fffdf9');
  await expect(filled(page, 'loose')).toHaveCSS('fill', PINK);
  expect(await kept(page, 'on-paper')).toBe(true);
});

test('without a canvas colour the dark theme darkens loose shapes, and the light theme restores them', async ({
  page,
}) => {
  await tag(page, 'on-paper');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(filled(page, 'loose')).toHaveCSS('fill', PINK_ON_DARK);
  await expect(svg(page).locator('[data-layer="loose"]')).toHaveAttribute('data-tone', 'dark');
  await expect(filled(page, 'on-paper')).toHaveCSS('fill', PINK);
  expect(await kept(page, 'on-paper')).toBe(true);

  await page.emulateMedia({ colorScheme: 'light' });
  await expect(filled(page, 'loose')).toHaveCSS('fill', PINK);
  expect(await kept(page, 'on-paper')).toBe(true);
});

test('a loose sticky note turns into a dark card, and typing in it shows light ink', async ({
  page,
}) => {
  await setCanvas(page, '#1e1d2b');
  await expect(svg(page).locator('[data-id="note"] [data-note]')).toHaveCSS('fill', YELLOW_ON_DARK);
  await expect(svg(page).locator('[data-id="note"] [data-text]')).toHaveCSS('fill', LIGHT_INK);

  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.dblclick(box.x + 580, box.y + 270);
  await expect(textarea(page)).toBeFocused();
  await expect(textarea(page)).toHaveCSS('color', LIGHT_INK);
  await page.keyboard.press('Escape');
});
