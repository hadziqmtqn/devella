// Enter and Space on the buttons of the built-in UI (#285): the button the keyboard moved to gets
// them, with a note selected and the pointer over the canvas. After a mouse press on a button the
// canvas keeps them: Space + drag pans, Enter types into the selected note.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const zoomButton = (page: Page, id: string) =>
  canvas(page).locator(`.devella-zoom [data-zoom-action="${id}"]`);
const title = (page: Page) => canvas(page).locator('.devella-brand-title');
const nameField = (page: Page) => canvas(page).getByRole('textbox', { name: 'Document name' });

const NOTE = {
  id: 'n1',
  type: 'note',
  parentId: null,
  rotation: 0,
  z: 0,
  locked: false,
  x: 300,
  y: 300,
  text: 'Remember',
  style: { font: 'Patrick Hand', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 },
  width: 230,
  minHeight: 160,
  color: '#fff2b8',
  padding: 18,
};

const view = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => {
    const { x, y, zoom } = el.editor?.getViewport() ?? { x: 0, y: 0, zoom: 0 };
    return { x, y, zoom };
  });
const typing = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getActivity().typing ?? null);
const select = (page: Page, ids: string[]) =>
  canvas(page).evaluate((el: DevellaCanvas, ids) => el.editor?.setSelection(ids), ids);
// Paper with nothing on it, clear of every bar.
const overCanvas = (page: Page) => page.mouse.move(700, 600);

// Moves the focus on with Tab until it is on the button `selector` names.
async function tabTo(page: Page, selector: string) {
  const there = () =>
    canvas(page).evaluate(
      (el: DevellaCanvas, selector) => el.shadowRoot?.activeElement?.matches(selector) ?? false,
      selector,
    );
  for (let i = 0; i < 60; i++) {
    if (await there()) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab does not reach ${selector}`);
}

async function spaceDrag(page: Page) {
  await overCanvas(page);
  await page.keyboard.down('Space');
  await page.mouse.down();
  await page.mouse.move(760, 640, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Space');
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(svg(page)).toBeVisible();
  await canvas(page).evaluate((el: DevellaCanvas, note) => {
    el.document = {
      schemaVersion: 2,
      id: 'doc_buttons',
      title: 'Buttons',
      layout: { mode: 'free', notebookGap: 48 },
      viewport: { x: 0, y: 0, zoom: 1 },
      canvas: { color: null, template: 'blank' },
      sheets: [],
      elements: [note],
      assets: {},
    };
    el.editor?.focus();
  }, NOTE);
  await expect(title(page)).toHaveText('Buttons');
  await overCanvas(page);
});

test.describe('reached with Tab', () => {
  for (const key of ['Enter', 'Space']) {
    test(`${key} presses the button, whether a note is selected or not`, async ({ page }) => {
      await tabTo(page, '[data-zoom-action="in"]');
      await page.keyboard.press(key);
      await expect.poll(async () => (await view(page)).zoom).toBeCloseTo(1.2);

      await select(page, ['n1']);
      await page.keyboard.press(key);
      await expect.poll(async () => (await view(page)).zoom).toBeCloseTo(1.44);
      expect(await typing(page)).toBeNull();
      await expect(zoomButton(page, 'in')).toBeFocused();
    });

    test(`${key} opens Pages, More and the name field with a note selected`, async ({ page }) => {
      // First off the canvas: there, Tab adds a block next to the selected note.
      await tabTo(page, '.devella-pages-toggle');
      await select(page, ['n1']);
      await page.keyboard.press(key);
      await expect(canvas(page).locator('.devella-pages')).toBeVisible();
      await page.keyboard.press('Escape');

      await tabTo(page, '.devella-brand-title');
      await page.keyboard.press(key);
      await expect(nameField(page)).toBeFocused();
      await expect(nameField(page)).toHaveValue('Buttons');
      await page.keyboard.press('Escape');
      await expect(title(page)).toBeFocused();

      await tabTo(page, '.devella-action-more');
      await page.keyboard.press(key);
      await expect(canvas(page).locator('.devella-more')).toBeVisible();
      expect(await typing(page)).toBeNull();
    });
  }
});

test('Space held down on the title opens its field with the name intact', async ({ page }) => {
  await tabTo(page, '.devella-brand-title');
  // Playwright sends the later ones as the key's repeats.
  for (let i = 0; i < 4; i++) await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  await expect(nameField(page)).toBeFocused();
  await expect(nameField(page)).toHaveValue('Buttons');
});

test('a press elsewhere takes nothing from the button the keyboard moved to', async ({ page }) => {
  await tabTo(page, '[data-zoom-action="in"]');
  await select(page, ['n1']);
  // A press in the quick settings leaves the focus where it is.
  await canvas(page)
    .getByRole('toolbar', { name: 'Quick settings' })
    .locator('button')
    .first()
    .click();
  await expect(zoomButton(page, 'in')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await view(page)).zoom).toBeCloseTo(1.2);
  expect(await typing(page)).toBeNull();
});

test('nor does a right-click on that button', async ({ page }) => {
  await tabTo(page, '[data-zoom-action="in"]');
  await select(page, ['n1']);
  await zoomButton(page, 'in').click({ button: 'right' });
  await page.keyboard.press('Escape');
  await select(page, ['n1']);
  await expect(zoomButton(page, 'in')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await view(page)).zoom).toBeCloseTo(1.2);
  expect(await typing(page)).toBeNull();
});

test('stickers opened with the mouse: Enter places the one with the focus', async ({ page }) => {
  await select(page, ['n1']);
  await canvas(page).getByRole('button', { name: 'Insert' }).click();
  await canvas(page).getByRole('menuitem', { name: 'Stickers' }).click();
  await expect(canvas(page).locator('.devella-sticker').first()).toBeFocused();
  await page.keyboard.press('Enter');
  const kinds = () =>
    canvas(page).evaluate((el: DevellaCanvas) => el.getDocument()?.elements.map((e) => e.type));
  await expect.poll(kinds).toHaveLength(2);
  expect(await typing(page)).toBeNull();
});

test('in a closed shadow root of the page, buttons and the canvas get the same keys', async ({
  page,
}) => {
  // Playwright does not see into the root: the test keeps the element, and presses by position.
  await page.evaluate((note) => {
    const el = document.querySelector('devella-canvas') as DevellaCanvas;
    const doc = { ...JSON.parse(JSON.stringify(el.getDocument())), elements: [note] };
    const host = document.createElement('div');
    el.parentElement?.append(host);
    host.style.cssText = 'position: fixed; inset: 0';
    host.attachShadow({ mode: 'closed' }).append(el);
    el.style.cssText = 'display: block; height: 100%';
    el.document = doc;
    (window as unknown as { inner: DevellaCanvas }).inner = el;
  }, NOTE);
  const inner = <T>(run: (el: DevellaCanvas) => T) =>
    page.evaluate(
      ([source]) => {
        const el = (window as unknown as { inner: DevellaCanvas }).inner;
        return new Function('el', `return (${source})(el)`)(el);
      },
      [run.toString()],
    ) as Promise<T>;
  const zoom = () => inner((el) => el.editor?.getViewport().zoom);
  const box = await inner((el) => {
    const button = el.shadowRoot?.querySelector('.devella-zoom [data-zoom-action="in"]');
    const { x, y, width, height } = (button as Element).getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  });
  await inner((el) => el.editor?.setSelection(['n1']));
  await page.mouse.click(box.x, box.y);
  await expect.poll(zoom).toBeCloseTo(1.2);
  await page.keyboard.press('Enter');
  expect(await inner((el) => el.editor?.getActivity().typing)).toBe('n1');

  // The same button, reached with the keyboard.
  await page.keyboard.press('Escape');
  await inner((el) => el.editor?.setSelection([]));
  await overCanvas(page);
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab');
    const there = await inner((el) =>
      el.shadowRoot?.activeElement?.matches('[data-zoom-action="in"]'),
    );
    if (there) break;
  }
  await page.keyboard.press('Space');
  await expect.poll(zoom).toBeCloseTo(1.44);
});

test('a button pressed, left with Tab and reached again gets the keys', async ({ page }) => {
  await select(page, ['n1']);
  await zoomButton(page, 'in').click();
  await page.keyboard.press('Tab');
  await expect(zoomButton(page, 'in')).not.toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(zoomButton(page, 'in')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await view(page)).zoom).toBeCloseTo(1.44);
  expect(await typing(page)).toBeNull();
});

// Safari on a Mac moves the focus to buttons with Option + Tab only. No engine here does, so the
// test moves it as Safari would.
test('and left with Option + Tab, as in Safari', async ({ page }) => {
  await select(page, ['n1']);
  await zoomButton(page, 'in').click();
  await page.evaluate(() => {
    const steps = ['in'];
    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab' || !event.altKey) return;
      event.preventDefault();
      const root = document.querySelector('devella-canvas')?.shadowRoot;
      root?.querySelector<HTMLElement>(`[data-zoom-action="${steps.shift()}"]`)?.focus();
    });
  });
  // Nor does Safari give a clicked button the focus: it goes nowhere.
  await zoomButton(page, 'in').evaluate((el) => (el as HTMLElement).blur());
  await page.keyboard.press('Alt+Tab');
  await expect(zoomButton(page, 'in')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await view(page)).zoom).toBeCloseTo(1.44);
  expect(await typing(page)).toBeNull();
});

test('a tab pressed, left and reached again with the arrow keys gets the keys', async ({
  page,
}) => {
  await canvas(page).locator('.devella-pages-toggle').click();
  await select(page, ['n1']);
  const tab = (name: string) => canvas(page).locator(`.devella-pages [data-tab="${name}"]`);
  await tab('outline').click();
  await page.keyboard.press('ArrowLeft');
  await expect(tab('pages')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(tab('outline')).toBeFocused();
  await overCanvas(page);
  await page.keyboard.press('Enter');
  expect(await typing(page)).toBeNull();
  await page.keyboard.down('Space');
  await expect(svg(page)).not.toHaveCSS('cursor', 'grab');
  await page.keyboard.up('Space');
});

test.describe('on the canvas', () => {
  test('Enter types into the selected note, Space + drag pans', async ({ page }) => {
    await spaceDrag(page);
    expect(await view(page)).toEqual({ x: 60, y: 40, zoom: 1 });
    await select(page, ['n1']);
    await page.keyboard.press('Enter');
    expect(await typing(page)).toBe('n1');
  });

  test('so they do after a mouse press on a button', async ({ page }) => {
    await zoomButton(page, 'in').click();
    const before = await view(page);
    expect(before.zoom).toBeCloseTo(1.2);
    await spaceDrag(page);
    const after = await view(page);
    expect(after.zoom).toBe(before.zoom);
    expect(after.x - before.x).toBeCloseTo(60);
    expect(after.y - before.y).toBeCloseTo(40);

    await select(page, ['n1']);
    await zoomButton(page, 'in').click();
    await page.keyboard.press('Enter');
    expect(await typing(page)).toBe('n1');
    expect((await view(page)).zoom).toBeCloseTo(1.44);
  });

  // Esc closes Pages from inside it: a mouse gets there by pressing something in it.
  for (const [name, button, opened, within] of [
    ['More', '.devella-action-more', '.devella-more'],
    ['Canvas background', '[data-zoom-action="background"]', '.devella-bg'],
    ['Pages', '.devella-pages-toggle', '.devella-pages', '[data-tab="outline"]'],
  ] as const) {
    test(`and after ${name}, opened with the mouse and closed with Esc`, async ({ page }) => {
      await canvas(page).locator(button).click();
      await expect(canvas(page).locator(opened)).toBeVisible();
      if (within) await canvas(page).locator(opened).locator(within).click();
      await page.keyboard.press('Escape');
      await expect(canvas(page).locator(opened)).toBeHidden();
      await spaceDrag(page);
      expect(await view(page)).toEqual({ x: 60, y: 40, zoom: 1 });
      await expect(canvas(page).locator(opened)).toBeHidden();
    });
  }

  test('and after a click on the title, or a new name', async ({ page }) => {
    await title(page).click();
    // The pointer is still on the title: one click renames nothing, and Space after it neither.
    await expect(svg(page)).toBeFocused();
    await page.keyboard.press('Space');
    await expect(nameField(page)).toHaveCount(0);
    await spaceDrag(page);
    expect(await view(page)).toEqual({ x: 60, y: 40, zoom: 1 });

    await title(page).dblclick();
    await nameField(page).fill('Trip');
    await page.keyboard.press('Enter');
    await expect(title(page)).toHaveText('Trip');
    await expect(svg(page)).toBeFocused();
    await spaceDrag(page);
    expect(await view(page)).toEqual({ x: 120, y: 80, zoom: 1 });
    await expect(nameField(page)).toHaveCount(0);

    // The focus can also go without a key or a press, as when another window comes to the front.
    await title(page).dblclick();
    await nameField(page).fill('Road trip');
    await nameField(page).evaluate((el) => el.blur());
    await expect(title(page)).toHaveText('Road trip');
    await expect(svg(page)).toBeFocused();
    // Also after Ctrl + Tab, where the page hears of it: that switches the browser's tabs.
    await title(page).dblclick();
    await nameField(page).fill('Long trip');
    await nameField(page).evaluate((el) => {
      const key = { key: 'Tab', ctrlKey: true, bubbles: true, composed: true };
      el.dispatchEvent(new KeyboardEvent('keydown', key));
      el.blur();
    });
    await expect(title(page)).toHaveText('Long trip');
    await expect(svg(page)).toBeFocused();
    // Tab goes on from the title.
    await title(page).dblclick();
    await nameField(page).fill('Trip');
    await page.keyboard.press('Tab');
    await expect(title(page)).toHaveText('Trip');
    await expect(svg(page)).not.toBeFocused();

    // Back on the title with Tab, Space is the title's again.
    await tabTo(page, '.devella-brand-title');
    await page.keyboard.press('Space');
    await expect(nameField(page)).toBeFocused();
  });
});
