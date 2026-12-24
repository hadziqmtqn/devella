// An edit that ends where it began leaves nothing to undo, and what could be redone stays (#297).
// Typing is stored letter by letter, so that takes more than doing nothing: a letter typed and
// deleted, a word cancelled while it is composed (Japanese input does that on Esc), a new text box
// left empty, a drag cancelled half-way.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
// The surface of text boxes and notes, or the textarea of the other blocks.
const field = (page: Page) => canvas(page).locator('[data-devella-text-editor]:not([hidden])');
const button = (page: Page, name: string) =>
  canvas(page)
    .getByRole('toolbar', { name: 'Tools', exact: true })
    .getByRole('button', { name, exact: true });

const common = { parentId: null, rotation: 0, locked: false };
const box = {
  ...common,
  id: 'box',
  type: 'text',
  x: 200,
  y: 200,
  z: 0,
  text: 'Hello',
  style: { font: 'Patrick Hand', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 },
  width: 60,
  autoWidth: true,
};
const shape = {
  ...common,
  id: 'shape',
  type: 'shape',
  shape: 'rect',
  x: 200,
  y: 300,
  z: 1,
  width: 200,
  height: 100,
  stroke: 'auto',
  fill: '#fde4ec',
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
};
const saved = {
  schemaVersion: 2,
  id: 'doc_typing_undo',
  title: 'Typing and undo',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [box, shape],
  assets: {},
};

const elements = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) =>
    JSON.parse(JSON.stringify(el.getDocument()?.elements ?? [])),
  );

// How many pages there are, and whether anything can be undone and redone.
const state = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => ({
    pages: el.getDocument()?.sheets.length,
    undo: el.editor?.canUndo(),
    redo: el.editor?.canRedo(),
  }));
const untouched = { pages: 0, undo: false, redo: true };

async function at(page: Page, x: number, y: number) {
  const area = await svg(page).boundingBox();
  if (!area) throw new Error('canvas not laid out');
  return [area.x + x, area.y + y] as const;
}

// Types into the block at (x, y), its caret at the end.
async function edit(page: Page, x: number, y: number) {
  await page.mouse.dblclick(...(await at(page, x, y)));
  await expect(field(page)).toBeFocused();
}

async function leave(page: Page) {
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveCount(0);
}

// A page was added and that is undone: it can be redone.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
    el.editor?.addSheet();
    el.undo();
  }, saved);
  expect(await state(page)).toEqual(untouched);
});

test('a letter typed and deleted leaves nothing to undo, and Redo still works', async ({
  page,
}) => {
  await edit(page, 220, 215);
  await page.keyboard.type('x');
  expect(await state(page)).toEqual({ pages: 0, undo: true, redo: false });
  await expect(button(page, 'Undo')).not.toHaveAttribute('aria-disabled');
  await expect(button(page, 'Redo')).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Backspace');
  await leave(page);
  expect(await state(page)).toEqual(untouched);
  expect(await elements(page)).toEqual(saved.elements);
  await expect(button(page, 'Undo')).toHaveAttribute('aria-disabled', 'true');
  await expect(button(page, 'Redo')).not.toHaveAttribute('aria-disabled');
  await button(page, 'Redo').click();
  expect(await state(page)).toEqual({ pages: 1, undo: true, redo: false });
});

test('the same when Ctrl + Z in the text takes the letters back', async ({ page }) => {
  await edit(page, 220, 215);
  await page.keyboard.type(' you');
  await page.keyboard.press('ControlOrMeta+z');
  await leave(page);
  expect(await state(page)).toEqual(untouched);
});

test("the same for a shape's first label", async ({ page }) => {
  await edit(page, 300, 350);
  await page.keyboard.type('x');
  expect(await state(page)).toEqual({ pages: 0, undo: true, redo: false });
  await page.keyboard.press('Backspace');
  await leave(page);
  expect(await state(page)).toEqual(untouched);
  expect(await elements(page)).toEqual(saved.elements);
});

test('the same for a word cancelled while it is composed', async ({ page, browserName }) => {
  await edit(page, 220, 215);
  if (browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    const compose = (text: string) =>
      cdp.send('Input.imeSetComposition', {
        text,
        selectionStart: text.length,
        selectionEnd: text.length,
      });
    await compose('に');
    await compose('にほ');
    expect(await state(page)).toEqual({ pages: 0, undo: true, redo: false });
    await compose('');
  } else {
    // Playwright has no input method there: what one does to the page.
    await field(page).evaluate((el) => {
      el.dispatchEvent(new CompositionEvent('compositionstart'));
      document.execCommand('insertText', false, 'にほ');
    });
    expect(await state(page)).toEqual({ pages: 0, undo: true, redo: false });
    await field(page).evaluate((el) => {
      for (const _ of 'にほ') document.execCommand('delete');
      el.dispatchEvent(new CompositionEvent('compositionend'));
    });
  }
  await leave(page);
  expect(await state(page)).toEqual(untouched);
  expect(await elements(page)).toEqual(saved.elements);
});

// The line's stored end was worked out with the fallback font, and typing works it out again.
test('the same for a text box with a line attached, its font loaded after the document', async ({
  page,
}) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/kalam-latin-400-normal.woff2', async (route) => {
    await held;
    await route.continue();
  });
  const line = {
    ...{ ...shape, id: 'line', shape: 'line', fill: null, route: 'straight', z: 2 },
    startBinding: { elementId: 'box' },
    endBinding: { elementId: 'shape' },
  };
  await canvas(page).evaluate(
    (el: DevellaCanvas, d) => {
      el.document = d;
    },
    { ...saved, elements: [{ ...box, style: { ...box.style, font: 'Kalam' } }, shape, line] },
  );
  const start = async () => (await elements(page))[2].x;
  const fallback = await start();
  release();
  await page.evaluate(async () => {
    await document.fonts.load('24px Kalam');
    await document.fonts.ready;
  });
  await canvas(page).evaluate((el: DevellaCanvas) => {
    el.editor?.addSheet();
    el.undo();
  });
  await edit(page, 220, 215);
  await page.keyboard.type('x');
  await page.keyboard.press('Backspace');
  await leave(page);
  expect(await start()).not.toBe(fallback);
  expect(await state(page)).toEqual(untouched);
});

test('a new text box left empty is as if it was never made', async ({ page }) => {
  await svg(page).focus();
  await page.keyboard.press('t');
  await page.mouse.click(...(await at(page, 500, 200)));
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('x');
  expect(await state(page)).toEqual({ pages: 0, undo: true, redo: false });
  await page.keyboard.press('Backspace');
  await leave(page);
  expect(await state(page)).toEqual(untouched);
  expect(await elements(page)).toEqual(saved.elements);
});

// The text size is an undo step of its own, and the letter is deleted in another one after it.
test('a new text box left empty goes, also after its text size was changed', async ({ page }) => {
  await svg(page).focus();
  await page.keyboard.press('t');
  await page.mouse.click(...(await at(page, 500, 200)));
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('x');
  await page.keyboard.press('ControlOrMeta+\\');
  await canvas(page)
    .getByRole('complementary', { name: 'Settings' })
    .getByRole('button', { name: 'Larger text', exact: true })
    .click();
  await page.keyboard.press('Backspace');
  await leave(page);
  expect(await elements(page)).toEqual(saved.elements);
});

test('a drag cancelled with Esc leaves nothing to undo, and keeps what could be redone', async ({
  page,
}) => {
  await page.mouse.move(...(await at(page, 300, 350)));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, 380, 400)), { steps: 4 });
  expect(await state(page)).toEqual({ pages: 0, undo: true, redo: false });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await state(page)).toEqual(untouched);
  expect(await elements(page)).toEqual(saved.elements);
});

// The corner's place is worked out from the opposite one, which costs it its last digit.
test('a block resized and back leaves nothing to undo', async ({ page }) => {
  const odd = { ...shape, x: 300.1, y: 300.3, width: 200.7, height: 100.9 };
  await canvas(page).evaluate(
    (el: DevellaCanvas, d) => {
      el.document = d;
      el.editor?.setSelection(['shape']);
      el.editor?.addSheet();
      el.undo();
    },
    { ...saved, elements: [odd] },
  );
  await page.mouse.move(...(await at(page, 300, 300)));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, 240, 260)), { steps: 4 });
  expect((await elements(page))[0].width).toBeGreaterThan(250);
  expect(await state(page)).toEqual({ pages: 0, undo: true, redo: false });
  await page.mouse.move(...(await at(page, 300, 300)), { steps: 4 });
  await page.mouse.up();
  expect(await state(page)).toEqual(untouched);
  expect(await elements(page)).toEqual([odd]);
});

test('a real change is one undo step', async ({ page }) => {
  await edit(page, 220, 215);
  await page.keyboard.type('x');
  await page.keyboard.press('Backspace');
  await page.keyboard.type(' you');
  await leave(page);
  expect(await state(page)).toEqual({ pages: 0, undo: true, redo: false });
  expect(await elements(page)).toMatchObject([{ text: 'Hello you' }, {}]);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await elements(page)).toMatchObject([{ text: 'Hello' }, {}]);
  expect(await state(page)).toEqual(untouched);
});
