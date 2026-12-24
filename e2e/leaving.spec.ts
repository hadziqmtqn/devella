// An edit still waiting to be sent when the user turns to the page around the canvas (#296): the
// page hears of it before it hears of the click, so it can save it before it opens something else.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

type Heard = { heard: (string | (string | null)[])[] };

/** What the page heard, in order: the texts in each document sent, and clicks on its button. */
const heard = (page: Page) => page.evaluate(() => (window as unknown as Heard).heard);

const nextNote = (page: Page) => page.getByRole('button', { name: 'Next note' });

// A button of the page's own beside the canvas, and a new, empty text box being typed in.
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
    const id = el.editor?.addBlock('text', { x: 200, y: 200 });
    if (id) el.editor?.editText(id);
  });
  await expect.poll(() => heard(page)).toEqual([['']]);
});

test('what was just typed is sent before the click', async ({ page }) => {
  // The page's clock stands still, so the change is not sent for having waited long enough.
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.keyboard.type('hello');
  await nextNote(page).click();
  expect(await heard(page)).toEqual([[''], ['hello'], 'click']);
});

test('so is the end of an empty text box, which goes as it loses focus', async ({ page }) => {
  await nextNote(page).click();
  expect(await heard(page)).toEqual([[''], [], 'click']);
});
