// @devella/react in a real browser (#125): the playground's React page keeps the document in
// state, passes it back as the `document` prop, switches the theme and the toolbar, and unmounts
// the canvas.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const toolbar = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tools' });
const editorState = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => ({
    sheets: el.editor?.getDocument().sheets.length,
    canUndo: el.editor?.canUndo(),
  }));

test.beforeEach(async ({ page }) => {
  await page.goto('/react.html');
  await expect(toolbar(page)).toBeVisible();
});

test('one canvas, and an edit kept in React state stays undoable', async ({ page }) => {
  await expect(canvas(page)).toHaveCount(1); // StrictMode mounts once in the end
  await expect(page.getByTestId('changes')).toHaveText('0 changes'); // and that is no change
  const before = (await editorState(page)).sheets ?? 0;
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.addSheet());
  await expect(page.getByTestId('changes')).not.toHaveText('0 changes');
  // The document came back as the prop: it was not loaded again, so undo still works.
  expect(await editorState(page)).toEqual({ sheets: before + 1, canUndo: true });
});

test('the theme prop follows React state', async ({ page }) => {
  await expect(canvas(page)).toHaveAttribute('theme', 'light');
  await page.getByRole('button', { name: 'Theme: light' }).click();
  await expect(canvas(page)).toHaveAttribute('theme', 'dark');
});

test('toolbar false hides the built-in UI and keeps the document', async ({ page }) => {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.addSheet());
  await expect(page.getByTestId('changes')).not.toHaveText('0 changes');
  const { sheets } = await editorState(page);
  await page.getByRole('button', { name: 'Hide toolbar' }).click();
  await expect(toolbar(page)).toHaveCount(0);
  expect((await editorState(page)).sheets).toBe(sheets);
  await page.getByRole('button', { name: 'Show toolbar' }).click();
  await expect(toolbar(page)).toBeVisible();
});

test('what is typed right before a click that unmounts the canvas is in the document onChange sent', async ({
  page,
}) => {
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const id = el.editor?.addBlock('text', { x: 200, y: 200 });
    if (id) el.editor?.editText(id);
  });
  await page.keyboard.type('one ');
  await expect(page.getByTestId('changes')).not.toHaveText('0 changes');
  // With the page's clock stopped, no change is sent for having waited long enough.
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.keyboard.type('hello world');
  await page.getByRole('button', { name: 'Unmount canvas' }).click();
  await expect(canvas(page)).toHaveCount(0);
  await page.clock.resume();
  // Mounted again, it shows the document in React state.
  await page.getByRole('button', { name: 'Mount canvas', exact: true }).click();
  await expect(toolbar(page)).toBeVisible();
  const texts = await canvas(page).evaluate((el: DevellaCanvas) =>
    el.getDocument()?.elements.map((block) => ('text' in block ? block.text : null)),
  );
  expect(texts).toEqual(['one hello world']);
});
