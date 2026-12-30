// The keyboard focus in the quick settings bubble (#344): it stays on the control that was used
// while the bubble draws its buttons again, goes to the chip when a choice closes its sub-bubble,
// and to the canvas when the bubble hides or the mouse was used.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { canvas, elements, load, svg } from './arrange-helpers';
import { bubble, control, dragSlider, holdEnter, select, spaceDrag, sub } from './bar-helpers';
import { block, press, rect, table, text, throughRedraw } from './settings-panel-helpers';

const inBubble = (page: Page, id: string) => control(bubble(page), id);
const size = async (page: Page) => (await block(page, 't1')).style.fontSize;
const words = async (page: Page) => (await block(page, 't1')).text;

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(svg(page)).toBeVisible();
  await load(page, [text, rect]);
});

test.describe('with the keyboard', () => {
  test('the focus stays on the button, and Tab goes on from there', async ({ page }) => {
    await select(page, ['t1']);
    const bold = inBubble(page, 'bold');
    await press(page, bold, 'Enter');
    expect(await words(page)).toBe('**Hello there**');
    await expect(bold).toHaveAttribute('aria-pressed', 'true');
    await expect(bold).toBeFocused();
    // Its ring still shows.
    expect(await bold.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
    await page.keyboard.press('Tab');
    const underline = inBubble(page, 'underline');
    await expect(underline).toBeFocused();
    await throughRedraw(underline, () => page.keyboard.press('Space'));
    await expect(underline).toHaveAttribute('aria-pressed', 'true');
    await expect(underline).toBeFocused();
  });

  test('a size goes on with every press of + and every arrow key', async ({ page }) => {
    await select(page, ['t1']);
    await inBubble(page, 'size').focus();
    await page.keyboard.press('Enter');
    const larger = inBubble(page, 'size-larger');
    await press(page, larger, 'Enter');
    expect(await size(page)).toBe(25);
    await expect(larger).toBeFocused();
    await throughRedraw(larger, () => page.keyboard.press('Enter'));
    expect(await size(page)).toBe(26);
    await expect(larger).toBeFocused();

    const slider = inBubble(page, 'size-slider');
    await slider.focus();
    for (const expected of [27, 28, 29]) {
      await throughRedraw(slider, () => page.keyboard.press('ArrowRight'));
      expect(await size(page)).toBe(expected);
      await expect(slider).toBeFocused();
    }
    // Leaving the px field with Tab applies it; the focus is on the slider then.
    const field = inBubble(page, 'size-px');
    await field.fill('40');
    await throughRedraw(field, () => page.keyboard.press('Tab'));
    expect(await size(page)).toBe(40);
    await expect(slider).toBeFocused();
  });

  test('a choice closes its sub-bubble and puts the focus on the chip', async ({ page }) => {
    await select(page, ['t1']);
    const font = inBubble(page, 'font');
    await font.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await expect(inBubble(page, 'font-Caveat')).toBeFocused();
    await throughRedraw(font, () => page.keyboard.press('Enter'));
    expect((await block(page, 't1')).style.font).toBe('Caveat');
    await expect(sub(bubble(page))).toBeHidden();
    await expect(font).toBeFocused();

    const ink = inBubble(page, 'ink');
    await ink.focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowRight');
    await throughRedraw(ink, () => page.keyboard.press('Space'));
    expect((await block(page, 't1')).style.color).not.toBe('auto');
    await expect(sub(bubble(page))).toBeHidden();
    await expect(ink).toBeFocused();
  });

  test('so does a link', async ({ page }) => {
    await select(page, ['t1']);
    const link = inBubble(page, 'link');
    await link.focus();
    await page.keyboard.press('Enter');
    await expect(inBubble(page, 'link-field')).toBeFocused();
    await page.keyboard.type('https://devella.app');
    await throughRedraw(link, () => page.keyboard.press('Enter'));
    expect(await words(page)).toContain('https://devella.app');
    await expect(link).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(inBubble(page, 'link-field')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(sub(bubble(page))).toBeHidden();
    await expect(link).toBeFocused();
  });

  test('Enter held down presses once, but goes on with − and +', async ({ page }) => {
    await select(page, ['t1']);
    const bold = inBubble(page, 'bold');
    await holdEnter(page, bold);
    expect(await words(page)).toBe('**Hello there**');
    await expect(bold).toBeFocused();
    // What it opens stays open, a field too, and nothing in it is chosen.
    await holdEnter(page, inBubble(page, 'font'));
    await expect(inBubble(page, 'font-Patrick Hand')).toBeFocused();
    await page.keyboard.press('Escape');
    await holdEnter(page, inBubble(page, 'link'));
    await expect(inBubble(page, 'link-field')).toBeFocused();
    await page.keyboard.press('Escape');
    await holdEnter(page, inBubble(page, 'size'));
    await expect(inBubble(page, 'size-px')).toBeFocused();
    await holdEnter(page, inBubble(page, 'size-larger'));
    expect(await size(page)).toBeGreaterThan(26);
    await expect(inBubble(page, 'size-larger')).toBeFocused();
  });

  test('Delete hands the keyboard to the canvas, so undo works', async ({ page }) => {
    await select(page, ['t1']);
    await inBubble(page, 'delete').focus();
    await page.keyboard.press('Enter');
    await expect(bubble(page)).toBeHidden();
    await expect(svg(page)).toBeFocused();
    expect(await elements(page)).toHaveLength(1);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => (await elements(page)).length).toBe(2);
  });

  test('the find bar opened from the bubble has the focus', async ({ page }) => {
    await select(page, ['t1']);
    await inBubble(page, 'bold').focus();
    await page.keyboard.press('ControlOrMeta+f');
    await expect(bubble(page)).toBeHidden();
    await expect(canvas(page).getByRole('search').locator('input').first()).toBeFocused();
  });

  test('a button that starts typing leaves the focus to the text', async ({ page }) => {
    const line = {
      ...rect,
      id: 'l1',
      shape: 'line',
      fill: null,
      points: [
        [0, 0],
        [160, 0],
      ],
    };
    await load(page, [line]);
    await select(page, ['l1']);
    await inBubble(page, 'label').focus();
    await page.keyboard.press('Enter');
    await expect(bubble(page)).toBeHidden();
    await page.keyboard.type('yes');
    await page.keyboard.press('Escape');
    expect(((await block(page, 'l1')).label as { text: string }).text).toBe('yes');
  });

  test('a control that is gone hands the focus to the one in its place', async ({ page }) => {
    await select(page, ['t1', 's1']);
    await press(page, inBubble(page, 'group'), 'Enter');
    const ungroup = inBubble(page, 'ungroup');
    await expect(ungroup).toBeFocused();
    await throughRedraw(ungroup, () => page.keyboard.press('Enter'));
    await expect(inBubble(page, 'group')).toBeFocused();
  });

  test('a button that turns off keeps the focus and does nothing', async ({ page }) => {
    await load(page, [table]);
    await svg(page).locator('[data-id="tb"] [data-part="1:0"]').click();
    const above = inBubble(page, 'insert-row-above');
    const rows = async () => ((await block(page, 'tb')).cells as string[][]).length;
    await expect(above).toBeEnabled();
    await above.focus();
    // The header is the active cell then: nothing goes above it.
    await throughRedraw(above, () =>
      canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setActiveTableCell('tb', 0, 0)),
    );
    await expect(above).toBeFocused();
    await expect(above).toBeDisabled();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    expect(await rows()).toBe(4);
  });

  test('another selection keeps the focus on the same control only', async ({ page }) => {
    const note = { ...text, id: 'n1', type: 'note', y: 80, minHeight: 100, color: '#fff2b8' };
    await load(page, [text, rect, { ...note, padding: 18 }]);
    await select(page, ['t1']);
    const setSelection = (ids: string[]) =>
      canvas(page).evaluate((el: DevellaCanvas, ids) => el.editor?.setSelection(ids), ids);
    const bold = inBubble(page, 'bold');
    await bold.focus();
    await throughRedraw(bold, () => setSelection(['n1']));
    await expect(bold).toBeFocused();
    await throughRedraw(bold, () => setSelection(['s1']));
    await expect(bubble(page)).toBeVisible();
    await expect(svg(page)).toBeFocused();
    // From a sub-bubble, which closes: its chip.
    await setSelection(['t1']);
    const sizes = inBubble(page, 'size');
    await sizes.focus();
    await page.keyboard.press('Enter');
    await expect(inBubble(page, 'size-px')).toBeFocused();
    await throughRedraw(sizes, () => setSelection(['n1']));
    await expect(sub(bubble(page))).toBeHidden();
    await expect(sizes).toBeFocused();
  });
});

test.describe('with the mouse', () => {
  test('a click leaves the focus where it is', async ({ page }) => {
    await select(page, ['t1']);
    const bold = inBubble(page, 'bold');
    await throughRedraw(bold, () => bold.click());
    await expect(svg(page)).toBeFocused();
    const font = inBubble(page, 'font');
    await font.click();
    await throughRedraw(font, () => inBubble(page, 'font-Caveat').click());
    await expect(svg(page)).toBeFocused();
    await inBubble(page, 'size').click();
    const larger = inBubble(page, 'size-larger');
    await throughRedraw(larger, () => larger.click());
    await expect(svg(page)).toBeFocused();
    // Nor does it take the focus from a button the keyboard moved to.
    await inBubble(page, 'underline').focus();
    await throughRedraw(bold, () => bold.click());
    await expect(inBubble(page, 'underline')).toBeFocused();

    await canvas(page).evaluate((el: DevellaCanvas) => {
      el.editor?.addFavoriteColor('#111111');
      el.editor?.focus();
    });
    await inBubble(page, 'ink').click();
    const edit = inBubble(page, 'fav-edit');
    await throughRedraw(edit, () => edit.click());
    await expect(edit).toHaveText('Done');
    await expect(svg(page)).toBeFocused();
  });

  test('after a drag of the size slider the canvas has the keys', async ({ page }) => {
    await select(page, ['t1']);
    await inBubble(page, 'size').click();
    await dragSlider(page, inBubble(page, 'size-slider'));
    expect(await size(page)).toBeGreaterThan(24);
    await expect(svg(page)).toBeFocused();
    await expect(sub(bubble(page))).toBeVisible();
    expect(await spaceDrag(page)).toEqual({ x: 60, y: 40 });
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => size(page)).toBe(24);
  });
});

test('the page does not scroll to what has the focus', async ({ page }) => {
  await select(page, ['t1']);
  await inBubble(page, 'size').focus();
  await page.keyboard.press('Enter');
  const slider = inBubble(page, 'size-slider');
  await slider.focus();
  await page.evaluate(() => {
    const spacer = document.createElement('div');
    spacer.style.height = '3000px';
    document.documentElement.style.cssText = 'height: auto; overflow: auto';
    document.body.style.cssText = 'height: auto; overflow: visible';
    document.body.append(spacer);
    const host = document.querySelector('devella-canvas') as HTMLElement;
    host.style.cssText = 'display: block; position: static; height: 800px';
    window.scrollTo(0, 900);
  });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(900);
  await expect(slider).not.toBeInViewport();
  await throughRedraw(slider, () =>
    canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTextStyle({ fontSize: 30 }, ['t1'])),
  );
  await expect(slider).toBeFocused();
  // Safari scrolls to a focused field a moment later, if it does.
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.scrollY)).toBe(900);
});
