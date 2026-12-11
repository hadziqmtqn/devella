import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const bar = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tools' });
const strip = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tool settings' });
const swatch = (page: Page, name: string) => strip(page).getByRole('button', { name, exact: true });
const menu = (page: Page) => canvas(page).locator('.devella-tool-menu');

const stroke = (page: Page, tool: string) =>
  canvas(page).evaluate(
    (el: DevellaCanvas, tool) =>
      (el.editor?.getToolOptions(tool as 'ellipse') as { stroke: string } | undefined)?.stroke,
    tool,
  );

async function pickFromShapeMenu(page: Page, name: string) {
  const shape = bar(page).locator('[data-slot="shape"]');
  await shape.hover(); // resting the mouse opens the menu
  await expect(menu(page)).toBeVisible();
  await menu(page).getByRole('menuitemradio', { name }).click();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.evaluate(() => localStorage.removeItem('devella-recent-colors'));
  await expect(svg(page)).toBeVisible();
});

test('the strip appears under the toolbar right after a tool is picked from a menu', async ({
  page,
}) => {
  await expect(strip(page)).toBeHidden();
  await pickFromShapeMenu(page, 'Ellipse');
  await expect(menu(page)).toHaveCount(0);
  await expect(strip(page)).toBeVisible();
  const s = await strip(page).boundingBox();
  const b = await bar(page).boundingBox();
  expect(s?.y).toBeGreaterThan((b?.y ?? 0) + (b?.height ?? 0));
  // Back to Select: it goes.
  await page.keyboard.press('v');
  await expect(strip(page)).toBeHidden();
});

test('every colour is one tap; the tool keeps it for what it draws next', async ({ page }) => {
  await pickFromShapeMenu(page, 'Ellipse');
  await expect(swatch(page, 'Automatic')).toHaveAttribute('aria-pressed', 'true');
  for (const color of ['Red', 'Green', 'Blue', 'Amber', 'Orange', 'Purple']) {
    await expect(swatch(page, color)).toBeVisible();
  }
  await swatch(page, 'Blue').click();
  expect(await stroke(page, 'ellipse')).toBe('#5a9de6');
  await expect(swatch(page, 'Blue')).toHaveAttribute('aria-pressed', 'true');
  // It stays while drawing; the new shape has the colour.
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(box.x + 420, box.y + 380, { steps: 4 });
  await expect(strip(page)).toBeVisible();
  await page.mouse.up();
  const made = await canvas(page).evaluate((el: DevellaCanvas) =>
    el.getDocument()?.elements.at(-1),
  );
  expect(made).toMatchObject({ shape: 'ellipse', stroke: '#5a9de6' });
});

test('a picked colour joins the recent colours, kept after a reload', async ({ page }) => {
  await pickFromShapeMenu(page, 'Rectangle');
  await strip(page).getByLabel('Custom color').fill('#123456');
  expect(await stroke(page, 'rect')).toBe('#123456');
  await expect(swatch(page, 'Recent color #123456')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(svg(page)).toBeVisible();
  await pickFromShapeMenu(page, 'Diamond');
  await expect(swatch(page, 'Recent color #123456')).toBeVisible();
  await swatch(page, 'Recent color #123456').click();
  expect(await stroke(page, 'diamond')).toBe('#123456');
});

test('with the find bar open, the strip sits under it', async ({ page }) => {
  await pickFromShapeMenu(page, 'Ellipse');
  await expect(strip(page)).toBeVisible();
  await svg(page).focus();
  await page.keyboard.press('ControlOrMeta+f');
  const find = canvas(page).getByRole('search');
  await expect(find).toBeVisible();
  await expect
    .poll(async () => {
      const f = await find.boundingBox();
      const s = await strip(page).boundingBox();
      return (s?.y ?? 0) >= (f?.y ?? 0) + (f?.height ?? 0);
    })
    .toBe(true);
});

test('the strip steps aside while the Shape or Insert menu is open, and comes back', async ({
  page,
}) => {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('pen'));
  await expect(strip(page)).toBeVisible();
  const insert = bar(page).locator('[data-slot="insert"]');
  await insert.click();
  await expect(menu(page)).toBeVisible();
  await expect(strip(page)).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
  await expect(strip(page)).toBeVisible();
  // The shape picker, opened by resting the mouse.
  await bar(page).locator('[data-slot="shape"]').hover();
  await expect(menu(page)).toBeVisible();
  await expect(strip(page)).toBeHidden();
  await page.mouse.move(700, 600, { steps: 4 });
  await expect(menu(page)).toHaveCount(0);
  await expect(strip(page)).toBeVisible();
});

test('the pen strip shows its thickness as a number that opens the px slider', async ({ page }) => {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('pen'));
  await expect(strip(page)).toBeVisible();
  const chip = strip(page).getByRole('button', { name: 'Thickness', exact: true });
  await expect(chip).toHaveText('3.5');
  await chip.click();
  const field = strip(page).getByRole('spinbutton', { name: 'Pen thickness in px' });
  await expect(field).toHaveValue('3.5');
  await field.fill('7.3');
  await field.press('Enter');
  // Rounded to the pen's half-px step, and kept for what the pen draws next.
  const size = () =>
    canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getDrawingDefaults('pen').size);
  await expect.poll(size).toBe(7.5);
  await expect(chip).toHaveText('7.5');
  await strip(page).getByRole('button', { name: 'Thicker' }).click();
  await expect.poll(size).toBe(8.5);
});
