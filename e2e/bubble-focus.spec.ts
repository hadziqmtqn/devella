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

test.describe('favorites', () => {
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
