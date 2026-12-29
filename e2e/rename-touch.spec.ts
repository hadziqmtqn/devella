// Renaming the document from the brand bar on a touch screen (#333). The bars are wider there, so
// at some tablet widths there is no room for the whole text field beside the toolbar: it takes the
// room there is. It used to widen the bar until the title had to give way, and closed with it.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// Firefox can't emulate a tablet (isMobile), so it can't match pointer: coarse here.
test.skip(({ browserName }) => browserName === 'firefox', 'no touch emulation in Firefox');
test.use({ hasTouch: true, isMobile: true });

const canvas = (page: Page) => page.locator('devella-canvas');
const bar = (page: Page) => canvas(page).locator('.devella-brand');
const title = (page: Page) => bar(page).locator('.devella-brand-title');
const field = (page: Page) => bar(page).getByRole('textbox', { name: 'Document name' });

/** Two frames, in which the bars are fitted again after one of them changed size. */
const settled = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

async function open(page: Page, width: number, name: string) {
  await page.addInitScript(() => {
    const errors: string[] = [];
    (window as unknown as { pageErrors: string[] }).pageErrors = errors;
    window.addEventListener('error', (event) => errors.push(event.message));
  });
  await page.setViewportSize({ width, height: 800 });
  await page.goto('/');
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
  await load(page, name);
}

/** Gives the document the title `name` and waits for the bar to hear of it. */
async function load(page: Page, name: string) {
  await canvas(page).evaluate((el: DevellaCanvas, name) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    editor.load({ ...editor.getDocument(), title: name });
  }, name);
  await expect(title(page)).toHaveText(name);
  await settled(page);
}

/** The page errors since the page was opened. */
const pageErrors = (page: Page) =>
  page.evaluate(() => (window as unknown as { pageErrors: string[] }).pageErrors);

/** The room between the bars across the top, px, and the width of the text field. */
const row = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => {
    const box = (name: string) => {
      const found = el.shadowRoot?.querySelector(`.devella-${name}`);
      if (!found) throw new Error(`no ${name}`);
      return found.getBoundingClientRect();
    };
    const [brand, toolbar, actions] = [box('brand'), box('toolbar'), box('actions')];
    return {
      left: toolbar.left - brand.right,
      right: actions.left - toolbar.right,
      field: box('brand-field').width,
    };
  });

/** The field is open and in use, and no bar meets another. Returns the field's width. */
async function expectOpen(page: Page) {
  await settled(page);
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toBeVisible();
  const { left, right, field: width } = await row(page);
  // The toolbar stands on a whole px, so half a px of the 10 between two bars can be missing.
  expect(left).toBeGreaterThanOrEqual(9.5);
  expect(right).toBeGreaterThanOrEqual(9.5);
  return width;
}

const nameNow = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getDocument().title);

// 1112 and 1133 px are a 10.5-inch iPad and an iPad mini 6 held sideways.
for (const width of [1100, 1112, 1133, 1160, 1280]) {
  test(`${width} px: the field stays open, and Enter keeps the new name`, async ({ page }) => {
    await open(page, width, 'Untitled');
    for (const name of ['Untitled', 'Notes']) {
      await load(page, name);
      await title(page).dblclick();
      const wide = await expectOpen(page);
      // Room for a name everywhere, and the whole field as soon as it fits.
      expect(wide).toBeGreaterThan(110);
      if (width >= 1160) expect(wide).toBe(180);

      await page.keyboard.type('Road trip');
      await expectOpen(page);
      await page.keyboard.press('Enter');
      await expect(field(page)).toHaveCount(0);
      await expect(title(page)).toHaveText('Road trip');
      await expect(title(page)).toBeVisible();
      expect(await nameNow(page)).toBe('Road trip');
    }
    expect(await pageErrors(page)).toEqual([]);
  });
}

test('the title stays away while the field is open, also when the host changes it', async ({
  page,
}) => {
  await open(page, 1133, 'Untitled');
  await title(page).dblclick();
  const wide = await expectOpen(page);
  await load(page, 'Week 3');
  expect(await expectOpen(page)).toBe(wide);
  await expect(title(page)).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(title(page)).toBeVisible();
  expect(await nameNow(page)).toBe('Week 3');
});

test('the field follows the room when the editor changes width', async ({ page }) => {
  // Too long to be shown at 1100 px, but not to be renamed there once the field is open.
  await open(page, 1280, 'Trip notes for the week');
  await title(page).dblclick();
  expect(await expectOpen(page)).toBe(180);
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect.poll(async () => (await row(page)).field).toBeLessThan(180);
  await expectOpen(page);
  await page.setViewportSize({ width: 1200, height: 800 });
  await expect.poll(async () => (await row(page)).field).toBe(180);
  await expectOpen(page);

  await page.setViewportSize({ width: 1100, height: 800 });
  await expect.poll(async () => (await row(page)).field).toBeLessThan(180);
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveCount(0);
  await expect(title(page)).toBeHidden();
  await settled(page);
  expect(await pageErrors(page)).toEqual([]);
});
