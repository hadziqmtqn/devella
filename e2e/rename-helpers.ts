// What the specs for renaming the document from the brand bar share: an editor of a given width with
// a titled document, the title and its field, and where the bars across the top are.

import { expect, type Page } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

export const canvas = (page: Page) => page.locator('devella-canvas');
const bar = (page: Page) => canvas(page).locator('.devella-brand');
export const title = (page: Page) => bar(page).locator('.devella-brand-title');
export const field = (page: Page) => bar(page).getByRole('textbox', { name: 'Document name' });

/** Two frames, in which the bars are fitted again after one of them changed size. */
export const settled = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** Opens an editor `width` px wide whose document is called `name`. */
export async function open(page: Page, width: number, name: string) {
  await page.addInitScript(() => {
    const errors: string[] = [];
    (window as unknown as { pageErrors: string[] }).pageErrors = errors;
    window.addEventListener('error', (event) => errors.push(event.message));
  });
  await page.setViewportSize({ width, height: 800 });
  await page.goto('/');
  await load(page, name);
}

/** Gives the document the title `name` and waits for the bar to hear of it. */
export async function load(page: Page, name: string) {
  await canvas(page).evaluate((el: DevellaCanvas, name) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    editor.load({ ...editor.getDocument(), title: name });
  }, name);
  await expect(title(page)).toHaveText(name);
  await settled(page);
}

export const nameNow = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getDocument().title);

/** The page errors since the page was opened. */
export const pageErrors = (page: Page) =>
  page.evaluate(() => (window as unknown as { pageErrors: string[] }).pageErrors);

/** The room on both sides of the toolbar, where it starts, and the width of the text field, px. */
export const row = (page: Page) =>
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
      toolbar: toolbar.left,
      field: el.shadowRoot?.querySelector('.devella-brand-field')?.getBoundingClientRect().width,
    };
  });

/** No bar meets another. */
export async function expectClear(page: Page) {
  const { left, right } = await row(page);
  // The toolbar stands on a whole px, so half a px of the 10 between two bars can be missing.
  expect(left).toBeGreaterThanOrEqual(9.5);
  expect(right).toBeGreaterThanOrEqual(9.5);
}

/** The middle of a button. */
export async function middle(page: Page, selector: string) {
  const box = await canvas(page).locator(selector).boundingBox();
  if (!box) throw new Error(`no ${selector}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * Opens the field and types `name`. The toolbar then stands beside the middle, where it was: more
 * than `off` px from it.
 */
export async function rename(page: Page, name: string, off = 20) {
  const { toolbar } = await row(page);
  await title(page).dblclick();
  await page.keyboard.type(name);
  await settled(page);
  expect((await row(page)).toolbar - toolbar).toBeGreaterThan(off);
}

/** How far the open toolbar menu's middle is from the middle of button `id`, px. */
export const menuOff = (page: Page, id: string) =>
  canvas(page).evaluate((el: DevellaCanvas, id) => {
    const mid = (selector: string) => {
      const box = el.shadowRoot?.querySelector(selector)?.getBoundingClientRect();
      if (!box) throw new Error(`no ${selector}`);
      return box.left + box.width / 2;
    };
    return Math.abs(mid('.devella-tool-menu') - mid(`.devella-toolbar [data-slot=${id}]`));
  }, id);
