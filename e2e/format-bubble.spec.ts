// The format bubble over selected words while typing, and the format shortcuts (#21): size, bold,
// underline, link (with page names suggested) and highlighter colours; Ctrl/Cmd + B, U, K and
// Shift + 7 / 8.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const surface = (page: Page) => canvas(page).locator('[data-devella-rich]');
const formatBubble = (page: Page) => canvas(page).locator('.devella-format-bubble');
const blockBubble = (page: Page) => canvas(page).locator('.devella-bubble');
const button = (page: Page, id: string) => formatBubble(page).locator(`[data-id="${id}"]`);
const linkField = (page: Page) => formatBubble(page).locator('.devella-bar-field');

const sheet = (id: string, name: string, x: number) => ({
  id,
  name,
  x,
  y: 0,
  width: 400,
  height: 300,
  paper: { color: '#ffffff', template: 'blank', spacing: 32, lineColor: '#dde3ee' },
  order: x,
});

const empty = {
  schemaVersion: 2,
  id: 'doc_format',
  title: 'Format bubble',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [sheet('sh_a', 'Page 1', 2000), sheet('sh_b', 'Packing list', 2600)],
  elements: [],
  assets: {},
};

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const texts = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) =>
    (el.getDocument()?.elements ?? []).map((e) => ('text' in e ? e.text : null)),
  );

const typing = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getActivity().typing ?? null);

// A new text box at (x, y) with `words` typed into it.
async function textBox(page: Page, words: string, x = 120, y = 200) {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('text'));
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.click(box.x + x, box.y + y);
  await expect(surface(page)).toBeFocused();
  await page.keyboard.type(words);
}

// Selects the last `count` characters with Shift + ←.
async function selectBack(page: Page, count: number) {
  for (let i = 0; i < count; i++) await page.keyboard.press('Shift+ArrowLeft');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, empty);
  await page.evaluate(() => document.fonts.ready);
  await frame(page);
});

test('formats a sentence with the bubble: size, bold, underline, highlight and a page link', async ({
  page,
}) => {
  await textBox(page, 'Pack the tent');
  await expect(formatBubble(page)).toBeHidden();
  await selectBack(page, 4);
  // Words selected with Shift + arrows: the format bubble, never the quick-settings bubble.
  await expect(formatBubble(page)).toBeVisible();
  await expect(blockBubble(page)).toBeHidden();
  await expect(button(page, 'size-M')).toHaveAttribute('aria-pressed', 'true');

  await button(page, 'bold').click();
  await expect(surface(page)).toBeFocused();
  expect(await texts(page)).toEqual(['Pack the **tent**']);
  await expect(button(page, 'bold')).toHaveAttribute('aria-pressed', 'true');

  await button(page, 'underline').click();
  expect(await texts(page)).toEqual(['Pack the **<u>tent</u>**']);

  await button(page, 'highlight-pink').click();
  expect(await texts(page)).toEqual([
    'Pack the <mark style="background:#ffc2d4">**<u>tent</u>**</mark>',
  ]);
  await expect(button(page, 'highlight-pink')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'highlight-none').click();
  expect(await texts(page)).toEqual(['Pack the **<u>tent</u>**']);

  // The link box suggests page names; picking one links the words to that page.
  await button(page, 'link').click();
  await expect(linkField(page)).toBeFocused();
  expect(await typing(page)).not.toBeNull();
  const options = formatBubble(page).locator('.devella-bar-option');
  await expect(options).toHaveText(['#Page 1', '#Packing list']);
  await linkField(page).fill('#pack');
  await expect(options).toHaveText(['#Packing list']);
  await options.first().click();
  await expect(surface(page)).toBeFocused();
  expect(await texts(page)).toEqual(['Pack the [**<u>tent</u>**](#Packing%20list)']);

  // A size makes the line a heading; the block's own size is plain text again.
  await button(page, 'size-XL').click();
  expect(await texts(page)).toEqual(['# Pack the [**<u>tent</u>**](#Packing%20list)']);
  await button(page, 'size-M').click();
  expect(await texts(page)).toEqual(['Pack the [**<u>tent</u>**](#Packing%20list)']);

  // Esc ends typing, and the bubble goes with it.
  await page.keyboard.press('Escape');
  await expect(formatBubble(page)).toBeHidden();
  expect(await typing(page)).toBeNull();
});

test('formats a sentence with the shortcuts: Ctrl/Cmd + B, U, K and Shift + 7 / 8', async ({
  page,
}) => {
  await textBox(page, 'Buy fresh bread');
  const keys = page.keyboard;
  await keys.press('ControlOrMeta+Shift+7');
  expect(await texts(page)).toEqual(['1. Buy fresh bread']);
  await keys.press('ControlOrMeta+Shift+8');
  expect(await texts(page)).toEqual(['• Buy fresh bread']);
  await keys.press('ControlOrMeta+Shift+8');
  expect(await texts(page)).toEqual(['Buy fresh bread']);

  await selectBack(page, 5);
  await keys.press('ControlOrMeta+b');
  await keys.press('ControlOrMeta+u');
  expect(await texts(page)).toEqual(['Buy fresh **<u>bread</u>**']);
  await expect(button(page, 'bold')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'underline')).toHaveAttribute('aria-pressed', 'true');

  // Ctrl/Cmd + K opens the link box; Enter applies the address and typing goes on.
  await keys.press('ControlOrMeta+k');
  await expect(linkField(page)).toBeFocused();
  await linkField(page).fill('example.com/bread');
  await keys.press('Enter');
  await expect(surface(page)).toBeFocused();
  expect(await texts(page)).toEqual(['Buy fresh [**<u>bread</u>**](https://example.com/bread)']);
  // The words are still selected: → goes to their end, and typing goes on with their marks.
  await keys.press('ArrowRight');
  await keys.type('!');
  expect(await texts(page)).toEqual(['Buy fresh [**<u>bread!</u>**](https://example.com/bread)']);

  // Esc in the link box closes it without a change, back to typing.
  await selectBack(page, 1);
  await keys.press('ControlOrMeta+k');
  await expect(linkField(page)).toBeFocused();
  await keys.press('Escape');
  await expect(surface(page)).toBeFocused();
  expect(await typing(page)).not.toBeNull();
});

test('a mouse selection shows the bubble once the button is released', async ({ page }) => {
  await textBox(page, 'Walk the dog');
  await frame(page);
  await frame(page);
  const box = await surface(page).boundingBox();
  if (!box) throw new Error('surface not laid out');
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width - 4, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, y, { steps: 4 });
  await page.mouse.move(box.x + 4, y, { steps: 4 });
  await frame(page);
  await expect(formatBubble(page)).toBeHidden();
  await page.mouse.up();
  await expect(formatBubble(page)).toBeVisible();
  // The bubble sits above the words.
  const bubble = await formatBubble(page).boundingBox();
  expect(bubble && bubble.y + bubble.height).toBeLessThanOrEqual(box.y + 1);
});

test('a click outside while the link box is open ends typing', async ({ page }) => {
  await textBox(page, 'Call mum');
  await selectBack(page, 3);
  await page.keyboard.press('ControlOrMeta+k');
  await expect(linkField(page)).toBeFocused();
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.click(box.x + 600, box.y + 500);
  await expect(formatBubble(page)).toBeHidden();
  expect(await typing(page)).toBeNull();
  expect(await texts(page)).toEqual(['Call mum']);
});

test('Ctrl/Cmd + \\ opens the settings panel while typing; the bubble keeps clear of it', async ({
  page,
}) => {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await textBox(page, 'Water the plants on the balcony', box.width - 260, 300);
  await page.keyboard.press('ControlOrMeta+\\');
  const panel = canvas(page).locator('.devella-settings');
  await expect(panel).toBeVisible();
  await expect(surface(page)).toBeFocused();
  await selectBack(page, 7);
  await expect(formatBubble(page)).toBeVisible();
  const bubble = await formatBubble(page).boundingBox();
  const side = await panel.boundingBox();
  if (!bubble || !side) throw new Error('not laid out');
  expect(bubble.x + bubble.width).toBeLessThanOrEqual(side.x);
});
