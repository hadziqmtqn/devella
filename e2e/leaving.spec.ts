// An edit still waiting to be sent when the user turns to the page around the canvas (#296): the
// page hears of it before it hears of the click, so it can save it before it opens something else.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

type Heard = { heard: (string | (string | null)[])[] };

/** What the page heard, in order: the texts in each document sent, its button and its shortcut. */
const heard = (page: Page) => page.evaluate(() => (window as unknown as Heard).heard);

const nextNote = (page: Page) => page.getByRole('button', { name: 'Next note' });

// A button and a shortcut of the page's own, and a new, empty text box being typed in.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  const canvas = page.locator('devella-canvas');
  await expect(canvas.getByRole('toolbar', { name: 'Tools' })).toBeVisible();
  await canvas.evaluate((el: DevellaCanvas) => {
    const heard: Heard['heard'] = [];
    (window as unknown as Heard).heard = heard;
    el.addEventListener('devella-change', ({ detail }) => {
      heard.push(detail.document.elements.map((block) => ('text' in block ? block.text : null)));
    });
    const button = document.createElement('button');
    button.textContent = 'Next note';
    button.style.cssText = 'position: fixed; top: 50%; right: 8px';
    button.addEventListener('click', () => heard.push('click'));
    document.body.append(button);
    // Caught on its way down: keys typed in a text box go no further than that.
    const shortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey && event.key === 'j') && event.key !== 'Escape') return;
      event.preventDefault();
      heard.push('shortcut');
    };
    document.addEventListener('keydown', shortcut, true);
    const id = el.editor?.addBlock('text', { x: 200, y: 200 });
    if (id) el.editor?.editText(id);
  });
  await expect.poll(() => heard(page)).toEqual([['']]);
});

/** Types with the page's clock stopped, so that no change is sent for having waited long enough. */
async function type(page: Page, text: string) {
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.keyboard.type(text);
}

test('what was just typed is sent before the click', async ({ page }) => {
  await type(page, 'hello');
  await nextNote(page).click();
  expect(await heard(page)).toEqual([[''], ['hello'], 'click']);
});

// Escape closes the dialog a page may have the canvas in.
for (const keys of ['Control+j', 'Escape']) {
  test(`and before a shortcut of the page's own: ${keys}`, async ({ page }) => {
    await type(page, 'hello');
    await page.keyboard.press(keys);
    expect(await heard(page)).toEqual([[''], ['hello'], 'shortcut']);
  });
}

test("and before the page hears of the browser's Back", async ({ page }) => {
  await page.evaluate(() => {
    history.pushState(null, '', '#note');
    window.addEventListener('popstate', () => (window as unknown as Heard).heard.push('back'));
  });
  await type(page, 'hello');
  await page.goBack();
  await expect.poll(() => heard(page)).toEqual([[''], ['hello'], 'back']);
});

test('so is the end of an empty text box, which goes as it loses focus', async ({ page }) => {
  await nextNote(page).click();
  expect(await heard(page)).toEqual([[''], [], 'click']);
});
