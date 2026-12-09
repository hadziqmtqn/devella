// Shape fills (#144): a new shape has no fill, and on a dark desk the Background swatches (the
// bubble's chip, its sub-bubble and the settings panel) show a colour as the canvas draws it.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const bubble = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Quick settings' });
const sub = (page: Page) => bubble(page).locator('.devella-bar-sub');
const panel = (page: Page) => canvas(page).getByRole('complementary', { name: 'Settings' });

const PINK = 'rgb(253, 228, 236)'; // #fde4ec, a Background swatch
const PINK_ON_DARK = 'rgb(68, 29, 41)'; // #441d29: the prototype's tone of it on a dark desk
const MINT = 'rgb(213, 241, 231)'; // #d5f1e7
const MINT_ON_DARK = 'rgb(29, 68, 54)'; // #1d4436

const doc = (elements: object[]) => ({
  schemaVersion: 2,
  id: 'doc_fill',
  title: 'Fills',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements,
  assets: {},
});

const pink = {
  id: 'r',
  parentId: null,
  rotation: 0,
  z: 0,
  locked: false,
  type: 'shape',
  shape: 'rect',
  x: 200,
  y: 200,
  width: 180,
  height: 110,
  stroke: 'auto',
  fill: '#fde4ec',
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
};

async function load(page: Page, elements: object[]) {
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, doc(elements));
}

const dot = (scope: ReturnType<typeof bubble>, id: string) =>
  scope.locator(`[data-id="${id}"] .devella-dot`);

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
});

test('a drawn rectangle has no fill: only its outline', async ({ page }) => {
  await load(page, []);
  await svg(page).focus();
  await page.keyboard.press('r');
  const box = (await svg(page).boundingBox()) as { x: number; y: number };
  await page.mouse.move(box.x + 120, box.y + 160);
  await page.mouse.down();
  await page.mouse.move(box.x + 320, box.y + 280, { steps: 6 });
  await page.mouse.up();
  const shapes = await canvas(page).evaluate(
    (el: DevellaCanvas) => el.getDocument()?.elements.filter((e) => e.type === 'shape') ?? [],
  );
  expect(shapes).toHaveLength(1);
  expect(shapes[0]).toMatchObject({ shape: 'rect', fill: null });
  const id = (shapes[0] as { id: string }).id;
  const group = svg(page).locator(`[data-id="${id}"] [data-shape]`);
  await expect(group.locator('[data-outline]')).toHaveCount(1);
  await expect(group.locator('[data-fill], [data-shade], [data-hatch]')).toHaveCount(0);
  // Its bubble's Background shows none, and there is no Fill style to choose.
  await expect(bubble(page).getByRole('button', { name: 'Background', exact: true })).toBeVisible();
  await expect(bubble(page).getByRole('button', { name: 'Fill style', exact: true })).toHaveCount(
    0,
  );
});

test('on a dark desk the Background swatches show the colour as the canvas draws it', async ({
  page,
}) => {
  await load(page, [pink]);
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setSelection(['r']));
  const chip = bubble(page).getByRole('button', { name: 'Background', exact: true });
  await expect(chip.locator('.devella-dot')).toHaveCSS('background-color', PINK);

  // Dark: the shape and every swatch take the dark tone.
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(svg(page).locator('[data-id="r"] [data-fill]')).toHaveCSS('fill', PINK_ON_DARK);
  await expect(chip.locator('.devella-dot')).toHaveCSS('background-color', PINK_ON_DARK);
  await chip.click();
  await expect(dot(sub(page), 'fill-#d5f1e7')).toHaveCSS('background-color', MINT_ON_DARK);
  await expect(dot(sub(page), 'fill-#fde4ec')).toHaveCSS('background-color', PINK_ON_DARK);
  await page.keyboard.press('Escape');
  await bubble(page).getByRole('button', { name: 'More settings' }).click();
  await expect(panel(page)).toBeVisible();
  const row = panel(page).locator('[data-row="fill"]');
  await expect(row.locator('[data-id="fill-#d5f1e7"] .devella-dot')).toHaveCSS(
    'background-color',
    MINT_ON_DARK,
  );

  // Light again: as chosen.
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(row.locator('[data-id="fill-#d5f1e7"] .devella-dot')).toHaveCSS(
    'background-color',
    MINT,
  );
  await expect(chip.locator('.devella-dot')).toHaveCSS('background-color', PINK);
});
