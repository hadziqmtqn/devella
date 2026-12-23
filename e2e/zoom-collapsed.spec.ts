// The zoom bar tucked into the left edge (`ui: { zoom: 'collapsed' }`, #281), for a host with a bar
// of its own at the bottom, such as Obsidian on a phone: a small tab opens the bar beside it, in
// the same row; the tab, a press outside or Esc in the bar tucks it away. The watermark stays.

import { expect, type Locator, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

type Box = { x: number; y: number; width: number; height: number };

const canvas = (page: Page) => page.locator('devella-canvas');
const bar = (page: Page) => canvas(page).locator('.devella-zoom');
const tab = (page: Page) => canvas(page).getByRole('button', { name: 'Zoom controls' });
const action = (page: Page, id: string) => bar(page).locator(`[data-zoom-action="${id}"]`);
const watermark = (page: Page) => canvas(page).locator('[data-devella-watermark]');
const boxOf = async (target: Locator) => {
  const box = await target.boundingBox();
  if (!box) throw new Error('not shown');
  return box as Box;
};
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const zoom = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getViewport().zoom ?? 0);
// Paper with nothing on it, clear of every bar.
const pressCanvas = (page: Page) => page.mouse.click(300, 420);

async function open(page: Page, width = 375, height = 800) {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await expect(bar(page)).toBeVisible();
  // The option is read when the element joins the page.
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const parent = el.parentElement;
    el.remove();
    el.ui = { zoom: 'collapsed' };
    parent?.append(el);
  });
  await expect(tab(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test('starts as a tab at the left edge; a press opens the bar beside it, in the same row', async ({
  page,
}) => {
  await open(page);
  await expect(bar(page)).toBeHidden();
  await expect(tab(page)).toHaveAttribute('aria-expanded', 'false');
  const before = await boxOf(tab(page));
  expect(before.x).toBe(0);
  expect(before.width).toBeLessThan(30);

  await tab(page).click();
  await expect(bar(page)).toBeVisible();
  await expect(tab(page)).toHaveAttribute('aria-expanded', 'true');
  const [after, b] = [await boxOf(tab(page)), await boxOf(bar(page))];
  expect(after).toEqual(before);
  expect(b.y).toBe(after.y);
  expect(b.height).toBe(after.height);
  expect(b.x).toBeGreaterThan(after.x + after.width);
  expect(b.x + b.width).toBeLessThanOrEqual(375);
  expect(overlaps(b, await boxOf(watermark(page)))).toBe(false);

  const from = await zoom(page);
  await action(page, 'in').click();
  await expect.poll(() => zoom(page)).toBeCloseTo(from * 1.2);
  await expect(bar(page)).toBeVisible();
});

test('the tab, a press on the canvas and Esc in the bar tuck it away', async ({ page }) => {
  await open(page);
  await tab(page).click();
  await tab(page).click();
  await expect(bar(page)).toBeHidden();

  await tab(page).click();
  await pressCanvas(page);
  await expect(bar(page)).toBeHidden();

  // With the keyboard: Enter opens it, Tab goes on into the bar, Esc comes back to the tab.
  await tab(page).focus();
  await page.keyboard.press('Enter');
  await expect(bar(page)).toBeVisible();
  await action(page, 'out').focus();
  await page.keyboard.press('Escape');
  await expect(bar(page)).toBeHidden();
  await expect(tab(page)).toBeFocused();
});

test('tucked away, its buttons are out of reach; the zoom keys still work', async ({ page }) => {
  await open(page);
  const focused = await action(page, 'in').evaluate((el: HTMLElement) => {
    el.focus();
    return (el.getRootNode() as ShadowRoot).activeElement === el;
  });
  expect(focused).toBe(false);
  await pressCanvas(page);
  const from = await zoom(page);
  await page.keyboard.press('ControlOrMeta+=');
  await expect.poll(() => zoom(page)).toBeCloseTo(from * 1.2);
  await expect(bar(page)).toBeHidden();
});

test('Canvas background keeps the bar open; Esc closes it first', async ({ page }) => {
  await open(page);
  const popover = canvas(page).locator('.devella-bg');
  await tab(page).click();
  await action(page, 'background').click();
  await popover.locator('[data-template="dot"]').first().click();
  await expect(popover).toBeVisible();
  await expect(bar(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(popover).toBeHidden();
  await expect(bar(page)).toBeVisible();

  await action(page, 'background').click();
  await pressCanvas(page);
  await expect(popover).toBeHidden();
  await expect(bar(page)).toBeHidden();
});

test('closed from the keyboard, it takes Canvas background along', async ({ page }) => {
  await open(page);
  await tab(page).click();
  await action(page, 'background').click();
  await expect(canvas(page).locator('.devella-bg')).toBeVisible();
  await tab(page).focus();
  await page.keyboard.press('Enter');
  await expect(bar(page)).toBeHidden();
  await expect(canvas(page).locator('.devella-bg')).toBeHidden();
  await expect(tab(page)).toBeFocused();
});

test('tucked away with the focus in it, it hands the keys back to the canvas', async ({ page }) => {
  await open(page, 900);
  const blocks = () =>
    canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getDocument().elements.length);
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    editor.load({ ...editor.getDocument(), elements: [], sheets: [] });
    editor.setViewport({ x: 0, y: 0, zoom: 1 });
    editor.setTool('note');
  });
  await page.mouse.click(400, 400);
  await page.keyboard.type('A note');
  await page.keyboard.press('Escape');
  expect(await blocks()).toBe(1);

  await tab(page).click();
  await action(page, 'in').focus();
  // A press in the quick settings leaves the focus where it is: on a button that is now hidden.
  const quick = canvas(page).getByRole('toolbar', { name: 'Quick settings' });
  await quick.click({ position: { x: 40, y: 3 } });
  await expect(bar(page)).toBeHidden();
  await page.keyboard.press('Delete');
  await expect.poll(blocks).toBe(0);
});

test('reading mode hides the tab too, and it is back after Done', async ({ page }) => {
  await open(page);
  await canvas(page).evaluate((el: DevellaCanvas) => {
    if (!el.editor?.getDocument().sheets.length) el.editor?.addSheet();
  });
  await tab(page).click();
  await canvas(page).locator('.devella-read-open').click();
  await expect(canvas(page).locator('.devella-read')).toBeVisible();
  await expect(tab(page)).toBeHidden();
  await canvas(page).getByRole('button', { name: 'Done' }).click();
  await expect(tab(page)).toBeVisible();
  await expect(bar(page)).toBeHidden();
});

test('the tab moves in by the insets, and an open wide editor needs no lift', async ({ page }) => {
  await open(page, 1280);
  const before = await boxOf(tab(page));
  expect(before.y + before.height).toBe(788);
  await canvas(page).evaluate((el: DevellaCanvas) =>
    el.editor?.setUiInsets({ bottom: 56, left: 20 }),
  );
  await expect.poll(async () => (await boxOf(tab(page))).y).toBe(before.y - 56);
  expect((await boxOf(tab(page))).x).toBe(20);
});
