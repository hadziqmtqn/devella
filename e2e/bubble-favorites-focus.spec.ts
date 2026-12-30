// The keyboard focus in the favourites of a colour sub-bubble (#344): saving, editing and removing
// one draws the row again, and the focus goes on in it.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { canvas, load, svg } from './arrange-helpers';
import { bubble, control, holdEnter, select, sub } from './bar-helpers';
import { block, press, rect, text, throughRedraw } from './settings-panel-helpers';

const inBubble = (page: Page, id: string) => control(bubble(page), id);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(svg(page)).toBeVisible();
  await load(page, [text, rect]);
});

const add = (page: Page) => inBubble(page, 'fav-add').locator('input');
const favorites = (page: Page) => sub(bubble(page)).locator('.devella-fav');
async function save(page: Page, color: string) {
  await throughRedraw(add(page), () =>
    add(page).evaluate((el: HTMLInputElement, color) => {
      el.value = color;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, color),
  );
}

test('+ and Edit keep the focus, a removed one hands it to the next', async ({ page }) => {
  await select(page, ['s1']);
  await inBubble(page, 'fill').focus();
  await page.keyboard.press('Enter');
  await add(page).focus();
  await save(page, '#111111');
  await expect(add(page)).toBeFocused();
  await save(page, '#222222');
  // Also when the check of the new one goes.
  await expect(favorites(page).and(page.locator('[data-flash]'))).toHaveCount(1);
  await expect(favorites(page).and(page.locator('[data-flash]'))).toHaveCount(0);
  await expect(add(page)).toBeFocused();

  const edit = inBubble(page, 'fav-edit');
  await press(page, edit, 'Enter');
  await expect(edit).toHaveText('Done');
  await expect(edit).toBeFocused();
  const next = await favorites(page).nth(1).getAttribute('aria-label');
  // Held down, Enter removes one.
  await holdEnter(page, favorites(page).first());
  await expect(favorites(page)).toHaveCount(1);
  await expect(favorites(page)).toHaveAttribute('aria-label', next ?? '');
  await expect(favorites(page)).toBeFocused();
  await throughRedraw(favorites(page), () => page.keyboard.press('Enter'));
  await expect(favorites(page)).toHaveCount(0);
  await expect(add(page)).toBeFocused();
  // Nothing was recoloured on the way.
  expect((await block(page, 's1')).fill).toBe('#222222');
});

test('a redraw leaves one tab stop, the choice with the focus', async ({ page }) => {
  await select(page, ['s1']);
  await inBubble(page, 'fill').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  const choices = sub(bubble(page)).locator('.devella-bb-choice');
  const at = () => choices.evaluateAll((all) => all.findIndex((el) => el.matches(':focus')));
  const before = await at();
  expect(before).toBeGreaterThanOrEqual(0);
  await throughRedraw(choices.first(), () =>
    canvas(page).evaluate((el: DevellaCanvas) => el.editor?.moveElements(20, 0, ['s1'])),
  );
  expect(await at()).toBe(before);
  expect(
    await choices.evaluateAll((all) =>
      all.flatMap((el, i) => ((el as HTMLElement).tabIndex === 0 ? [i] : [])),
    ),
  ).toEqual([before]);
});
