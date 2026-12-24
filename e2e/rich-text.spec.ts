// Rich text in text boxes and sticky notes (#20): typing lists and headings, bold and underline,
// links between pages, highlights and checklists, stored as compact Markdown.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const surface = (page: Page) => canvas(page).locator('[data-devella-rich]');
const textarea = (page: Page) => canvas(page).locator('textarea[data-devella-text-editor]');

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
  id: 'doc_rich',
  title: 'Rich text',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [],
  assets: {},
};

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const texts = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) =>
    (el.getDocument()?.elements ?? []).map((e) => ('text' in e ? e.text : null)),
  );

async function click(
  page: Page,
  x: number,
  y: number,
  modifiers: ('ControlOrMeta' | 'Shift')[] = [],
) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.move(box.x + x, box.y + y);
  for (const key of modifiers) await page.keyboard.down(key);
  await page.mouse.down();
  await page.mouse.up();
  for (const key of modifiers) await page.keyboard.up(key);
}

// A new text box at (x, y), typing.
async function textBox(page: Page, x = 100, y = 100) {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('text'));
  await click(page, x, y);
  await expect(surface(page)).toBeFocused();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, empty);
  // The browser downloads a font the first time text uses it, and the editor redraws every text
  // block once it arrives, putting new nodes in place of the old ones. Loading the default font
  // here keeps that redraw out of the tests: without it, the first block a test draws starts the
  // download, and a locator can find a marker that is replaced before the click lands (#104).
  await page.evaluate(() => document.fonts.load('24px "Patrick Hand"'));
  await page.evaluate(() => document.fonts.ready);
  await frame(page);
});

test('markers typed at the start of a line make headings and lists; Enter goes on with them', async ({
  page,
}) => {
  await textBox(page);
  const keys = page.keyboard;
  await keys.type('# Plan');
  await keys.press('Enter');
  await keys.type('- milk');
  await keys.press('Enter');
  await keys.type('eggs');
  await keys.press('Enter');
  // Enter on an empty item ends the list.
  await keys.press('Enter');
  await keys.type('1. one');
  await keys.press('Enter');
  await keys.type('two');
  await keys.press('Enter');
  // Backspace at the start of an item takes its marker away; then "[] " starts a checklist.
  await keys.press('Backspace');
  await keys.type('[] call');
  expect(await texts(page)).toEqual(['# Plan\n• milk\n• eggs\n1. one\n2. two\n☐ call']);
  // What shows has no Markdown markers.
  await expect(surface(page)).not.toContainText('#');
  await expect(surface(page).locator('[data-kind="heading"]')).toHaveCSS('font-size', '44px');
  await keys.press('Escape');
  await frame(page);
  const drawn = svg(page).locator('[data-rich]');
  await expect(drawn.locator('[data-marker="bullet"]')).toHaveCount(2);
  await expect(drawn.locator('[data-marker="number"]')).toHaveText(['1.', '2.']);
  await expect(drawn.locator('[data-marker="check"]')).toHaveCount(1);
});

test('bold and underline on selected words; literal markers are escaped', async ({ page }) => {
  await textBox(page);
  const keys = page.keyboard;
  await keys.type('make it **bold**');
  expect(await texts(page)).toEqual(['make it \\*\\*bold\\*\\*']);
  for (let i = 0; i < 8; i++) await keys.press('Backspace');
  await keys.type('bold');
  for (let i = 0; i < 4; i++) await keys.press('Shift+ArrowLeft');
  await keys.press('ControlOrMeta+b');
  await keys.press('ControlOrMeta+u');
  expect(await texts(page)).toEqual(['make it **<u>bold</u>**']);
  await keys.press('ArrowRight');
  await keys.type('!');
  // Typing on takes the marks of the letter before.
  expect(await texts(page)).toEqual(['make it **<u>bold!</u>**']);
  // Undo while typing steps back through the formatting.
  await keys.press('ControlOrMeta+z');
  await keys.press('ControlOrMeta+z');
  expect(await texts(page)).toEqual(['make it **bold**']);
  await keys.press('Escape');
  await frame(page);
  await expect(svg(page).locator('[data-text] tspan[font-weight="700"]')).toHaveText('bold');
});

test('undo while typing puts the caret back to where the typing began', async ({ page }) => {
  await textBox(page);
  const keys = page.keyboard;
  await keys.type('one three');
  await keys.press('Escape');
  await canvas(page).evaluate((el: DevellaCanvas) => {
    el.editor?.editText(el.getDocument()?.elements[0]?.id ?? '');
  });
  for (let i = 0; i < 5; i++) await keys.press('ArrowLeft');
  await keys.type('two ');
  expect(await texts(page)).toEqual(['one two three']);
  await keys.press('ControlOrMeta+z');
  await keys.type('2');
  expect(await texts(page)).toEqual(['one 2three']);
});

test('highlights and links; Ctrl/Cmd + click on a page link shows that page', async ({ page }) => {
  await canvas(page).evaluate(
    (el: DevellaCanvas, sheets) => {
      el.document = { ...el.getDocument(), sheets } as never;
    },
    [sheet('sh_a', 'Page 1', 0), sheet('sh_b', 'Ideas board', 2000)],
  );
  await frame(page);
  await textBox(page, 40, 400);
  await page.keyboard.type('see ideas now');
  // The word around the caret, then a selection.
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  const done = await canvas(page).evaluate((el: DevellaCanvas) => [
    el.editor?.formatText({ link: '#Ideas board' }),
    el.editor?.formatText({ highlight: '#ffc2d4' }),
    el.editor?.formatText({ link: 'javascript:alert(1)' }),
    el.editor?.getTextFormat()?.highlight,
  ]);
  expect(done).toEqual([true, true, false, '#ffc2d4']);
  expect(await texts(page)).toEqual([
    'see [<mark style="background:#ffc2d4">ideas</mark>](#Ideas%20board) now',
  ]);
  await expect(surface(page).locator('[data-link] mark')).toHaveText('ideas');
  await page.keyboard.press('Escape');
  await frame(page);
  await expect(svg(page).locator('[data-highlight]')).toHaveCount(1);
  const link = svg(page).locator('tspan[data-link="#Ideas board"]');
  await expect(link).toHaveText('ideas');
  await expect(link).toBeVisible();

  // A plain click selects; Ctrl/Cmd + click follows the link to its page.
  const before = await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getViewport());
  // Aimed at the link's underline: Firefox gives a nested <tspan> with per-glyph `rotate` (natural
  // handwriting) a bogus box under `text-rendering: geometricPrecision`.
  const box = await svg(page).locator('[data-link-line]').boundingBox();
  const origin = await svg(page).boundingBox();
  if (!box || !origin) throw new Error('not drawn');
  const x = box.x - origin.x + box.width / 2;
  // A little above the line, on the word.
  const y = box.y - origin.y - 6;
  await click(page, x, y);
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getViewport())).toEqual(
    before,
  );
  await click(page, x, y, ['ControlOrMeta']);
  await frame(page);
  const after = await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getViewport());
  // The page at x 2000 is now on screen.
  expect(after?.x).toBeLessThan(-1000);
});

test('a click on a checklist box ticks it, on the canvas and while typing', async ({ page }) => {
  await canvas(page).evaluate((el: DevellaCanvas) => {
    el.document = {
      ...el.getDocument(),
      elements: [
        {
          id: 'list',
          type: 'note',
          parentId: null,
          x: 100,
          y: 100,
          rotation: 0,
          z: 0,
          locked: false,
          text: 'Today\n☐ write\n☐ read',
          style: {
            font: 'Patrick Hand',
            fontSize: 24,
            color: 'auto',
            align: 'left',
            lineHeight: 1.3,
          },
          width: 240,
          minHeight: 100,
          color: '#fff2b8',
          padding: 18,
        },
      ],
    } as never;
  });
  await frame(page);
  const boxes = svg(page).locator('[data-marker="check"]');
  await expect(boxes).toHaveCount(2);
  // A plain press on the second box (the overlay lies over the canvas, so no hit check).
  await boxes.nth(1).click({ force: true });
  await expect.poll(() => texts(page)).toEqual(['Today\n☐ write\n☑ read']);
  await expect(svg(page).locator('[data-marker="check"][data-checked]')).toHaveCount(1);

  // While typing, the box in the surface ticks too.
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.editText('list'));
  await expect(surface(page)).toBeFocused();
  const item = surface(page).locator('[data-kind="check"]').first();
  await expect(item).toBeVisible();
  await frame(page);
  const at = await item.boundingBox();
  if (!at) throw new Error('not shown');
  await page.mouse.click(at.x + 6, at.y + at.height / 2);
  await expect.poll(() => texts(page)).toEqual(['Today\n☑ write\n☑ read']);
});

test('formatting a selected block applies to all its text, in one undo step', async ({ page }) => {
  await textBox(page);
  await page.keyboard.type('one\ntwo');
  await page.keyboard.press('Escape');
  const result = await canvas(page).evaluate((el: DevellaCanvas) => {
    const editor = el.editor;
    if (!editor) return null;
    const changed = [
      editor.formatText({ list: 'number' }),
      editor.formatText({ bold: true }),
      editor.formatText({ heading: 'M' }), // the block's own size: stays plain text
    ];
    const format = editor.getTextFormat();
    editor.undo();
    return { changed, format };
  });
  expect(result?.changed).toEqual([true, true, false]);
  expect(result?.format).toMatchObject({ bold: true, list: 'number', heading: null });
  expect(await texts(page)).toEqual(['1. one\n2. two']);
});

test('shape labels stay plain text', async ({ page }) => {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('rect'));
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.move(box.x + 100, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + 300, box.y + 200, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.press('Enter');
  await expect(textarea(page)).toBeFocused();
  await page.keyboard.type('- not a list **x**');
  await page.keyboard.press('Escape');
  const label = await canvas(page).evaluate(
    (el: DevellaCanvas) =>
      (el.getDocument()?.elements[0] as { label?: { text: string } } | undefined)?.label?.text,
  );
  expect(label).toBe('- not a list **x**');
});
