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
      if (!event.ctrlKey || event.key !== 'j') return;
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

test("and before a shortcut of the page's own", async ({ page }) => {
  await type(page, 'hello');
  await page.keyboard.press('Control+j');
  expect(await heard(page)).toEqual([[''], ['hello'], 'shortcut']);
});

test('so is the end of an empty text box, which goes as it loses focus', async ({ page }) => {
  await nextNote(page).click();
  expect(await heard(page)).toEqual([[''], [], 'click']);
});

test('a drag is sent once it is over, not half-way at a shortcut', async ({ page }) => {
  const canvas = page.locator('devella-canvas');
  const note = await canvas.evaluate((el: DevellaCanvas) => {
    const id = el.editor?.addBlock('note', { x: 500, y: 200 });
    return id ? el.editor?.getScreenBounds([id]) : null;
  });
  const at = await canvas.boundingBox();
  if (!note || !at) throw new Error('No note to drag');
  // The note is in, and the empty text box is gone.
  await expect.poll(async () => (await heard(page)).at(-1)).toEqual(['']);
  const before = await heard(page);
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.mouse.move(at.x + note.x + note.width / 2, at.y + note.y + note.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + note.x + 200, at.y + note.y + 150, { steps: 4 });
  expect(await canvas.evaluate((el: DevellaCanvas) => el.editor?.getActivity().dragging)).toBe(
    true,
  );
  await page.keyboard.press('Control+j');
  expect(await heard(page)).toEqual([...before, 'shortcut']);
  await page.mouse.up();
  await page.keyboard.press('Control+j');
  expect(await heard(page)).toEqual([...before, 'shortcut', [''], 'shortcut']);
});
