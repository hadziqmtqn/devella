// The keyboard focus in the settings panel (#342): it stays on the control that was used while the
// panel draws its rows again, and goes to the canvas when that control's row is gone.

import { expect, type Locator, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { canvas, elements, load, svg } from './arrange-helpers';

const panel = (page: Page) => canvas(page).getByRole('complementary', { name: 'Settings' });
const body = (page: Page) => panel(page).locator('.devella-sp-body');
/** A control by its row and its own id. */
const control = (page: Page, row: string, id: string) =>
  panel(page).locator(`[data-row="${row}"] [data-id="${id}"]`);

const style = { font: 'Patrick Hand', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 };
const base = { parentId: null, rotation: 0, z: 0, locked: false };
const text = {
  ...base,
  id: 't1',
  type: 'text',
  x: 200,
  y: 300,
  text: 'Hello there',
  style,
  width: 200,
  autoWidth: false,
};
const rect = {
  ...base,
  id: 's1',
  type: 'shape',
  shape: 'rect',
  x: 200,
  y: 500,
  width: 160,
  height: 100,
  stroke: '#2f6fd6',
  fill: '#fde4ec',
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
};
const table = {
  ...base,
  id: 'tb',
  type: 'table',
  x: 100,
  y: 100,
  cells: [['Name'], ['a'], ['b'], ['c']],
  colWidths: [120],
  header: true,
  headerFill: '#e8e2ff',
  stroke: 'auto',
  strokeStyle: 'neat',
  seed: 1,
  style,
};

const block = async (page: Page, id: string) =>
  (await elements(page)).find((el) => el.id === id) as unknown as Record<string, unknown> & {
    style: Record<string, unknown>;
  };

/** Selects `ids` and opens the panel with the keyboard. */
async function open(page: Page, ids: string[]) {
  await canvas(page).evaluate((el: DevellaCanvas, ids) => {
    el.editor?.setSelection(ids);
    el.editor?.focus();
  }, ids);
  await page.keyboard.press('Control+Backslash');
  await expect(panel(page)).toBeVisible();
}

/** Runs `act` and waits until the panel has drawn its rows again: `old` is no longer there. */
async function throughRedraw(old: Locator, act: () => Promise<unknown>) {
  const drawn = await old.elementHandle();
  await act();
  await expect.poll(() => drawn?.evaluate((el) => el.isConnected)).toBe(false);
}

/** Focuses `target`, presses `key` on it and waits for the panel to be drawn again. */
async function press(page: Page, target: Locator, key: string) {
  await target.focus();
  await throughRedraw(target, () => page.keyboard.press(key));
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(svg(page)).toBeVisible();
  await load(page, [text, rect]);
});

test('the focus stays on the choice, and Tab goes on from there', async ({ page }) => {
  await open(page, ['t1']);
  const natural = control(page, 'handwriting', 'handwriting-true');
  await press(page, natural, 'Enter');
  expect((await block(page, 't1')).style.natural).toBe(true);
  await expect(natural).toHaveAttribute('aria-pressed', 'true');
  await expect(natural).toBeFocused();
  // Its ring still shows.
  expect(await natural.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
  await page.keyboard.press('Tab');
  const left = control(page, 'align-text', 'align-text-left');
  await expect(left).toBeFocused();
  await page.keyboard.press('Tab');
  const center = control(page, 'align-text', 'align-text-center');
  await throughRedraw(center, () => page.keyboard.press('Space'));
  expect((await block(page, 't1')).style.align).toBe('center');
  await expect(center).toBeFocused();
});

test('Show all colors and the swatches keep the focus in their own row', async ({ page }) => {
  await open(page, ['s1']);
  // Ink, above it, has a Show all colors too.
  const all = control(page, 'fill', 'colors-toggle');
  await press(page, all, 'Enter');
  await expect(all).toHaveAttribute('aria-expanded', 'true');
  await expect(all).toBeFocused();
  const mint = control(page, 'fill', 'fill-#d5f1e7');
  await press(page, mint, 'Enter');
  expect((await block(page, 's1')).fill).toBe('#d5f1e7');
  await expect(mint).toBeFocused();
  // The + of the favourites, a colour field in a label.
  const add = control(page, 'fill', 'fav-add').locator('input');
  await add.focus();
  await throughRedraw(add, () =>
    add.evaluate((el: HTMLInputElement) => {
      el.value = '#123456';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }),
  );
  expect((await block(page, 's1')).fill).toBe('#123456');
  await expect(add).toBeFocused();
});

test('the size slider goes on with every arrow key, − and + with every press', async ({ page }) => {
  await open(page, ['t1']);
  const slider = control(page, 'size', 'size-slider');
  const size = async () => (await block(page, 't1')).style.fontSize;
  for (const expected of [25, 26, 27]) {
    if (expected === 25) await slider.focus();
    await throughRedraw(slider, () => page.keyboard.press('ArrowRight'));
    expect(await size()).toBe(expected);
    await expect(slider).toBeFocused();
  }
  const larger = control(page, 'size', 'size-larger');
  await press(page, larger, 'Enter');
  await expect(larger).toBeFocused();
  // Leaving the px field with Tab applies it; the focus is on the slider then.
  const field = control(page, 'size', 'size-px');
  await field.fill('40');
  await throughRedraw(field, () => page.keyboard.press('Tab'));
  expect(await size()).toBe(40);
  await expect(slider).toBeFocused();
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

test('a button that turns off keeps the focus and does nothing', async ({ page }) => {
  await load(page, [table]);
  await svg(page).locator('[data-id="tb"] [data-part="2:0"]').click();
  await page.keyboard.press('Control+Backslash');
  const up = control(page, 'table-move', 'move-row-up');
  const names = async () =>
    ((await block(page, 'tb')).cells as string[][]).map((row) => row[0]).join(' ');
  await press(page, up, 'Enter');
  expect(await names()).toBe('Name b a c');
  // Under the header now: it can't go further.
  await expect(up).toBeFocused();
  await expect(up).toBeDisabled();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  expect(await names()).toBe('Name b a c');
  await expect(up).toBeFocused();
  // On again once it can move.
  await page.keyboard.press('Tab');
  const down = control(page, 'table-move', 'move-row-down');
  await expect(down).toBeFocused();
  await throughRedraw(down, () => page.keyboard.press('Enter'));
  expect(await names()).toBe('Name a b c');
  await expect(up).toBeEnabled();
  await expect(down).toBeFocused();
});

test('a control that is gone hands the focus to the one in its place', async ({ page }) => {
  await open(page, ['t1', 's1']);
  await press(page, control(page, 'group', 'group'), 'Enter');
  const ungroup = control(page, 'group', 'ungroup');
  await expect(ungroup).toBeFocused();
  await throughRedraw(ungroup, () => page.keyboard.press('Enter'));
  await expect(control(page, 'group', 'group')).toBeFocused();
});

test('a removed favourite hands the focus to the next one, the last one to +', async ({ page }) => {
  await open(page, ['s1']);
  await press(page, control(page, 'fill', 'colors-toggle'), 'Enter');
  // Saving one applies it, so both are recent colours as well and stay in the row when removed.
  const add = control(page, 'fill', 'fav-add').locator('input');
  for (const color of ['#111111', '#222222']) {
    await throughRedraw(add, () =>
      add.evaluate((el: HTMLInputElement, color) => {
        el.value = color;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }, color),
    );
  }
  const edit = control(page, 'fill', 'fav-edit');
  await press(page, edit, 'Enter');
  await expect(edit).toBeFocused();
  const favorites = panel(page).locator('[data-row="fill"] .devella-sp-fav');
  await expect(favorites).toHaveCount(2);
  // Folded with the mouse, the row has nothing to remove: its arrow.
  const toggle = control(page, 'fill', 'colors-toggle');
  await favorites.first().focus();
  await throughRedraw(toggle, () => toggle.click());
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
  await press(page, toggle, 'Enter');
  await press(page, edit, 'Enter');

  const next = await favorites.nth(1).getAttribute('aria-label');
  await press(page, favorites.first(), 'Enter');
  await expect(favorites).toHaveCount(1);
  await expect(favorites).toHaveAttribute('aria-label', next ?? '');
  await expect(favorites).toBeFocused();
  await throughRedraw(favorites, () => page.keyboard.press('Enter'));
  await expect(favorites).toHaveCount(0);
  await expect(add).toBeFocused();
  // Nothing was recoloured on the way.
  expect((await block(page, 's1')).fill).toBe('#222222');
});

test('Delete hands the keyboard to the canvas, so undo works', async ({ page }) => {
  await open(page, ['t1']);
  await control(page, 'footer', 'delete').focus();
  await page.keyboard.press('Enter');
  await expect(panel(page)).toBeHidden();
  await expect(svg(page)).toBeFocused();
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await elements(page)).length).toBe(2);

  // Pinned, the panel stays and shows the canvas instead.
  await open(page, ['t1']);
  await panel(page).locator('[data-panel="pin"]').click();
  await press(page, control(page, 'footer', 'delete'), 'Enter');
  await expect(panel(page).getByRole('heading')).toHaveText('Canvas');
  await expect(svg(page)).toBeFocused();
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await elements(page)).length).toBe(2);
});

test('Duplicate shows the copy with the focus still in view', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  await open(page, ['t1']);
  const duplicate = control(page, 'footer', 'duplicate');
  await press(page, duplicate, 'Enter');
  expect(await elements(page)).toHaveLength(3);
  await expect(duplicate).toBeFocused();
  await expect(duplicate).toBeInViewport({ ratio: 1 });
});

test('rows that come in above the focus do not push it out of view', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  await load(page, [
    { ...text, groupId: 'g' },
    { ...rect, groupId: 'g' },
  ]);
  await open(page, ['t1', 's1']);
  const ungroup = control(page, 'group', 'ungroup');
  await ungroup.focus();
  await body(page).evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(ungroup).toBeInViewport({ ratio: 1 });
  // Two blocks now: Align comes in above.
  await throughRedraw(ungroup, () => page.keyboard.press('Enter'));
  await expect(control(page, 'align', 'align-left')).toHaveCount(1);
  const group = control(page, 'group', 'group');
  await expect(group).toBeFocused();
  await page.waitForTimeout(200);
  await expect(group).toBeInViewport({ ratio: 1 });
});

test('Enter held down presses once, but goes on with − and +', async ({ page }) => {
  /** Holds Enter on `target`: the first press, then what the keyboard repeats. */
  async function hold(target: Locator) {
    await target.focus();
    await throughRedraw(target, () => page.keyboard.down('Enter'));
    for (let i = 0; i < 3; i++) {
      await page.keyboard.down('Enter');
      await page.waitForTimeout(80);
    }
    await page.keyboard.up('Enter');
  }
  await open(page, ['t1']);
  await hold(control(page, 'footer', 'duplicate'));
  expect(await elements(page)).toHaveLength(3);
  // Each press is another one.
  await press(page, control(page, 'footer', 'duplicate'), 'Enter');
  expect(await elements(page)).toHaveLength(4);

  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setSelection(['t1']));
  await hold(control(page, 'size', 'size-larger'));
  expect((await block(page, 't1')).style.fontSize).toBeGreaterThan(26);
});

test('the focus is not taken, and nothing scrolls because of it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  await open(page, ['t1']);
  const natural = control(page, 'handwriting', 'handwriting-true');
  // A click leaves the focus where it is, here on the canvas.
  await throughRedraw(natural, () => natural.click());
  await expect(svg(page)).toBeFocused();

  // The slider keeps the focus after a drag. Scrolled away from it, a choice further down does not
  // bring the panel back to it.
  const slider = control(page, 'size', 'size-slider');
  await slider.scrollIntoViewIfNeeded();
  const box = await slider.boundingBox();
  if (!box) throw new Error('slider not laid out');
  await throughRedraw(slider, async () => {
    await page.mouse.move(box.x + 20, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 40, box.y + box.height / 2);
    await page.mouse.up();
  });
  await expect(slider).toBeFocused();
  await body(page).evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  const scrolled = await body(page).evaluate((el) => el.scrollTop);
  expect(scrolled).toBeGreaterThan(0);
  await expect(slider).not.toBeInViewport();
  const highlight = control(page, 'highlight', 'highlight-#ffe27a');
  await throughRedraw(highlight, () => highlight.click());
  // Safari scrolls to a focused field a moment later, if it does.
  await page.waitForTimeout(200);
  expect(await body(page).evaluate((el) => el.scrollTop)).toBe(scrolled);
  await expect(slider).toBeFocused();

  // A press on another block goes to the canvas, whatever the panel shows then.
  await svg(page).click({ position: { x: 280, y: 130 } });
  await expect(svg(page)).toBeFocused();
});

test('another tool starts at the top, whatever has the focus', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 300 });
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('text'));
  await svg(page).focus();
  await page.keyboard.press('Control+Backslash');
  const slider = control(page, 'size', 'size-slider');
  await slider.focus();
  await body(page).evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(slider).not.toBeInViewport();
  expect(await body(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  // A sticky note has a size too, so the slider still has the focus.
  await throughRedraw(slider, () =>
    canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('note')),
  );
  await expect(slider).toBeFocused();
  await page.waitForTimeout(200);
  expect(await body(page).evaluate((el) => el.scrollTop)).toBe(0);
});

test('the focus on the scrolled rows themselves stays there', async ({ page, browserName }) => {
  test.skip(browserName !== 'firefox', 'only Firefox moves to something that scrolls with Tab');
  await page.setViewportSize({ width: 1280, height: 480 });
  await open(page, ['t1']);
  await panel(page).locator('[data-panel="close"]').focus();
  await page.keyboard.press('Tab');
  await expect(body(page)).toBeFocused();
  await throughRedraw(control(page, 'handwriting', 'handwriting-true'), () =>
    canvas(page).evaluate((el: DevellaCanvas) => el.editor?.moveElements(20, 0, ['t1'])),
  );
  await expect(body(page)).toBeFocused();
});
