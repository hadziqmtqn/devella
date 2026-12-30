// Typing a size in the settings panel (#342): a redraw in the middle of a number does not end it,
// and it applies when the field is left or a button is clicked.

import { expect, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { canvas, elements, load, svg } from './arrange-helpers';
import { block, control, open, panel, rect, text, throughRedraw } from './settings-panel-helpers';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(svg(page)).toBeVisible();
  await load(page, [text, rect]);
});

test('a size that is being typed is kept when something else changes', async ({ page }) => {
  await open(page, ['t1']);
  const field = control(page, 'size', 'size-px');
  const size = async () => (await block(page, 't1')).style.fontSize;
  // The second time, what is typed so far is the size in use: 40, on the way to 400 (200 at most).
  for (const [first, rest, before, after] of [
    ['4', '0', 24, 40],
    ['40', '0', 40, 200],
  ] as const) {
    await field.focus();
    await field.selectText();
    await page.keyboard.type(first);
    await throughRedraw(field, () =>
      canvas(page).evaluate((el: DevellaCanvas) => el.editor?.moveElements(20, 0, ['t1'])),
    );
    await expect(field).toBeFocused();
    await page.keyboard.type(rest);
    await expect(field).toHaveValue(first + rest);
    expect(await size()).toBe(before);
    await throughRedraw(field, () => page.keyboard.press('Tab'));
    expect(await size()).toBe(after);
  }

  // Not on other blocks.
  await field.focus();
  await field.selectText();
  await page.keyboard.type('9');
  await throughRedraw(field, () =>
    canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setSelection(['s1'])),
  );
  await expect(panel(page).getByRole('heading')).toHaveText('Shape');
  await expect(field).not.toHaveValue('9');
  expect(await size()).toBe(200);
});

test('a typed size applies before the button that is clicked next', async ({ page }) => {
  await open(page, ['t1']);
  const field = control(page, 'size', 'size-px');
  const type = async (size: string) => {
    await field.focus();
    await field.selectText();
    await page.keyboard.type(size);
  };
  const natural = control(page, 'handwriting', 'handwriting-true');
  await type('32');
  await throughRedraw(field, () => natural.click());
  expect((await block(page, 't1')).style).toMatchObject({ fontSize: 32, natural: true });
  await type('40');
  await throughRedraw(field, () => control(page, 'size', 'size-larger').click());
  expect((await block(page, 't1')).style.fontSize).toBe(42);
  // The panel shows the copy then, and another tool's settings after that.
  await type('50');
  await throughRedraw(field, () => control(page, 'footer', 'duplicate').click());
  const sizes = async () =>
    (await elements(page)).flatMap((el) =>
      el.type === 'text' ? [(el as unknown as typeof text).style.fontSize] : [],
    );
  expect(await sizes()).toEqual([50, 50]);
  await type('60');
  await throughRedraw(field, () =>
    canvas(page).getByRole('toolbar', { name: 'Tools' }).locator('[data-tool="note"]').click(),
  );
  expect(await sizes()).toEqual([50, 60]);
});

test('a size that was applied is not kept: the field shows the one in use', async ({ page }) => {
  await open(page, ['t1']);
  const field = control(page, 'size', 'size-px');
  const size = async () => (await block(page, 't1')).style.fontSize;
  const change = (act: 'undo' | 'move') =>
    canvas(page).evaluate((el: DevellaCanvas, act) => {
      if (act === 'undo') el.editor?.undo();
      else el.editor?.moveElements(20, 0, ['t1']);
    }, act);
  await field.focus();
  await field.selectText();
  await page.keyboard.type('32');
  await throughRedraw(field, () => control(page, 'handwriting', 'handwriting-true').click());
  await throughRedraw(field, () => change('undo'));
  await throughRedraw(field, () => change('undo'));
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('24');
  await control(page, 'size', 'size-smaller').focus();
  expect(await size()).toBe(24);

  // Nothing typed yet: what is there is still selected, as after Tab.
  await field.focus();
  await field.selectText();
  await throughRedraw(field, () => change('move'));
  await page.keyboard.type('30');
  await expect(field).toHaveValue('30');
});

test('selecting the typed text with the mouse applies nothing', async ({ page }) => {
  await open(page, ['t1']);
  const field = control(page, 'size', 'size-px');
  await field.focus();
  await field.selectText();
  await page.keyboard.type('40');
  const box = await field.boundingBox();
  if (!box) throw new Error('no size field');
  // The drag ends on the slider next to it: that is a click on the row, for the browser.
  await page.mouse.move(box.x + 4, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 30, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  expect((await block(page, 't1')).style.fontSize).toBe(24);
  await expect(field).toBeFocused();
  await page.keyboard.type('50');
  await expect(field).toHaveValue('50');
});
