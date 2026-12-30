// The keyboard focus in the tool strip (#344): it stays on the control that was used while the strip
// draws its buttons again, and goes to the canvas when the strip hides or the mouse was used.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { canvas, load, svg } from './arrange-helpers';
import { control, dragSlider, holdEnter, setTool, spaceDrag, strip, sub } from './bar-helpers';
import { press, throughRedraw } from './settings-panel-helpers';

const inStrip = (page: Page, id: string) => control(strip(page), id);
const pen = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getDrawingDefaults('pen'));
const BLUE = 'color-#5a9de6';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.evaluate(() => localStorage.removeItem('devella-recent-colors'));
  await expect(svg(page)).toBeVisible();
  await load(page, []);
  await setTool(page, 'pen');
  await expect(strip(page)).toBeVisible();
});

test('the focus stays on the colour, and Tab goes on from there', async ({ page }) => {
  const blue = inStrip(page, BLUE);
  await press(page, blue, 'Enter');
  expect((await pen(page))?.color).toBe('#5a9de6');
  await expect(blue).toHaveAttribute('aria-pressed', 'true');
  await expect(blue).toBeFocused();
  expect(await blue.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
  await page.keyboard.press('Shift+Tab');
  await expect(blue).not.toBeFocused();
  await page.keyboard.press('Tab');
  await expect(blue).toBeFocused();
  // The colour picker, a field in a label; a recent colour comes in before it.
  const picker = inStrip(page, 'picker').locator('input');
  await picker.focus();
  await throughRedraw(picker, () =>
    picker.evaluate((el: HTMLInputElement) => {
      el.value = '#123456';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }),
  );
  await expect(inStrip(page, 'recent-#123456')).toHaveCount(1);
  await expect(picker).toBeFocused();
});

test('the thickness goes on with every press, also with Enter held down', async ({ page }) => {
  const chip = inStrip(page, 'thickness');
  await chip.focus();
  await page.keyboard.press('Enter');
  await expect(inStrip(page, 'size-px')).toBeFocused();
  const larger = inStrip(page, 'size-larger');
  await press(page, larger, 'Enter');
  await expect(larger).toBeFocused();
  const once = (await pen(page))?.size ?? 0;
  await holdEnter(page, larger);
  expect((await pen(page))?.size).toBeGreaterThan(once + 1);
  await expect(larger).toBeFocused();

  const slider = inStrip(page, 'size-slider');
  await slider.focus();
  for (let i = 0; i < 3; i++) {
    const before = (await pen(page))?.size ?? 0;
    await throughRedraw(slider, () => page.keyboard.press('ArrowLeft'));
    expect((await pen(page))?.size).toBe(before - 0.5);
    await expect(slider).toBeFocused();
  }
  const field = inStrip(page, 'size-px');
  await field.fill('9');
  await throughRedraw(field, () => page.keyboard.press('Tab'));
  expect((await pen(page))?.size).toBe(9);
  await expect(slider).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sub(strip(page))).toBeHidden();
  await expect(chip).toBeFocused();
});

test('a choice in a sub-bubble puts the focus on its chip', async ({ page }) => {
  await setTool(page, 'text');
  const font = inStrip(page, 'font');
  await expect(font).toBeVisible();
  await font.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await throughRedraw(font, () => page.keyboard.press('Enter'));
  await expect(sub(strip(page))).toBeHidden();
  await expect(font).toBeFocused();
});

test('another tool keeps the focus on the same control only', async ({ page }) => {
  const chip = inStrip(page, 'thickness');
  await chip.focus();
  await throughRedraw(chip, () => page.keyboard.press('h'));
  await expect(chip).toBeFocused();
  await throughRedraw(chip, () => page.keyboard.press('p'));
  const blue = inStrip(page, BLUE);
  await blue.focus();
  // The highlighter has other colours.
  await throughRedraw(blue, () => page.keyboard.press('h'));
  await expect(strip(page)).toBeVisible();
  await expect(svg(page)).toBeFocused();
});

test('when the strip hides, the canvas gets the keyboard', async ({ page }) => {
  await inStrip(page, BLUE).focus();
  await page.keyboard.press('v');
  await expect(strip(page)).toBeHidden();
  await expect(svg(page)).toBeFocused();
  await page.keyboard.press('p');
  await expect(strip(page)).toBeVisible();
});

test('the mouse leaves the keys to the canvas', async ({ page }) => {
  const blue = inStrip(page, BLUE);
  await throughRedraw(blue, () => blue.click());
  await expect(svg(page)).toBeFocused();
  await inStrip(page, 'thickness').click();
  await dragSlider(page, inStrip(page, 'size-slider'));
  expect((await pen(page))?.size).toBeGreaterThan(3.5);
  await expect(svg(page)).toBeFocused();
  // Nothing is drawn: Space + drag pans.
  expect(await spaceDrag(page)).toEqual({ x: 60, y: 40 });
  expect(
    await canvas(page).evaluate((el: DevellaCanvas) => el.getDocument()?.elements.length),
  ).toBe(0);
});

test('a press on the slider right after typing a thickness drags it', async ({ page }) => {
  await inStrip(page, 'thickness').click();
  const field = inStrip(page, 'size-px');
  await field.click();
  await field.selectText();
  await page.keyboard.type('9');
  await dragSlider(page, inStrip(page, 'size-slider'));
  const size = (await pen(page))?.size ?? 0;
  expect(size).toBeGreaterThan(3.5);
  expect(size).not.toBe(9);
  await expect(inStrip(page, 'thickness')).toHaveText(String(size));
  await expect(svg(page)).toBeFocused();
});
