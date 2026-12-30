// Typing in the quick settings bubble, a size or a link (#344): a redraw in the middle does not end
// it, and a size applies when the field is left, wherever the next press is.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { canvas, load, svg } from './arrange-helpers';
import { bubble, control, select, sub } from './bar-helpers';
import { block, rect, text, throughRedraw } from './settings-panel-helpers';

const inBubble = (page: Page, id: string) => control(bubble(page), id);
const size = async (page: Page) => (await block(page, 't1')).style.fontSize;
const words = async (page: Page) => (await block(page, 't1')).text;

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(svg(page)).toBeVisible();
  await load(page, [text, rect]);
});

test('a size that was typed applies wherever the next press is', async ({ page }) => {
  await select(page, ['t1']);
  const chip = inBubble(page, 'size');
  const field = inBubble(page, 'size-px');
  const type = async (value: string) => {
    if (await sub(bubble(page)).isHidden()) await chip.click();
    await field.click();
    await field.selectText();
    await page.keyboard.type(value);
  };
  // Another button of the bubble: the field keeps the focus.
  await type('32');
  await throughRedraw(field, () => inBubble(page, 'bold').click());
  expect(await size(page)).toBe(32);
  expect(await words(page)).toBe('**Hello there**');
  await expect(field).toBeFocused();
  await type('40');
  await throughRedraw(field, () => inBubble(page, 'size-larger').click());
  expect(await size(page)).toBe(42);
  // The chip, which closes the size control.
  await type('50');
  await throughRedraw(chip, () => chip.click());
  expect(await size(page)).toBe(50);
  await expect(sub(bubble(page))).toBeHidden();
  await expect(svg(page)).toBeFocused();
  // Esc.
  await type('60');
  await throughRedraw(chip, () => page.keyboard.press('Escape'));
  expect(await size(page)).toBe(60);
  await expect(chip).toBeFocused();
  // The toolbar, and the canvas.
  await type('70');
  await throughRedraw(chip, () =>
    canvas(page).getByRole('toolbar', { name: 'Tools' }).locator('[data-tool="hand"]').click(),
  );
  expect(await size(page)).toBe(70);
  await select(page, ['t1']);
  await type('80');
  await svg(page).click({ position: { x: 900, y: 650 } });
  expect(await size(page)).toBe(80);
  await expect(svg(page)).toBeFocused();
});

test('what is being typed is kept when something else changes', async ({ page }) => {
  await select(page, ['t1']);
  const move = () =>
    canvas(page).evaluate((el: DevellaCanvas) => el.editor?.moveElements(20, 0, ['t1']));
  await inBubble(page, 'size').click();
  const field = inBubble(page, 'size-px');
  await field.focus();
  await field.selectText();
  await page.keyboard.type('4');
  await throughRedraw(field, move);
  await expect(field).toBeFocused();
  await page.keyboard.type('0');
  await expect(field).toHaveValue('40');
  expect(await size(page)).toBe(24);
  await throughRedraw(field, () => page.keyboard.press('Tab'));
  expect(await size(page)).toBe(40);

  await inBubble(page, 'link').click();
  const link = inBubble(page, 'link-field');
  await expect(link).toBeFocused();
  await page.keyboard.type('https://dev');
  await throughRedraw(link, move);
  await expect(link).toBeFocused();
  await page.keyboard.type('ella.app');
  await expect(link).toHaveValue('https://devella.app');
});

test('the size field shows the size in use after an undo', async ({ page }) => {
  await select(page, ['t1']);
  await inBubble(page, 'size').click();
  const field = inBubble(page, 'size-px');
  await field.click();
  await field.selectText();
  await page.keyboard.type('32');
  // Bold applies the size first, and the focus stays in the field.
  await throughRedraw(field, () => inBubble(page, 'bold').click());
  expect(await size(page)).toBe(32);
  const undo = () => canvas(page).evaluate((el: DevellaCanvas) => el.editor?.undo());
  await throughRedraw(field, undo);
  await throughRedraw(field, undo);
  expect(await size(page)).toBe(24);
  await expect(field).toHaveValue('24');
  await expect(field).toBeFocused();
  // Leaving the field does not bring the typed size back.
  await page.keyboard.press('Tab');
  await expect(inBubble(page, 'size-slider')).toBeFocused();
  expect(await size(page)).toBe(24);
});

test('a drag that selects what was typed does not apply it', async ({ page }) => {
  await select(page, ['t1']);
  await inBubble(page, 'size').click();
  const field = inBubble(page, 'size-px');
  await field.click();
  await field.selectText();
  await page.keyboard.type('32');
  const box = await field.boundingBox();
  if (!box) throw new Error('field not laid out');
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  // The end is outside the field, on the sub-bubble's own padding.
  await page.mouse.move(box.x - 4, y, { steps: 4 });
  await page.mouse.up();
  expect(await size(page)).toBe(24);
  await expect(field).toHaveValue('32');
  await expect(field).toBeFocused();
});
