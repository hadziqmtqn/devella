// A word being composed (a phone's keyboard, Japanese input) is stored letter by letter (#294),
// because its edit can end first. The browser says that a word is finished with `compositionend`.
// That comes after the blur when the window loses focus, and never to a text field taken out of
// the page, as when an Obsidian tab is closed.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
// The surface of text boxes and notes, or the textarea of the other blocks.
const field = (page: Page) => canvas(page).locator('[data-devella-text-editor]:not([hidden])');

const block = { parentId: null, rotation: 0, locked: false };
const saved = {
  schemaVersion: 2,
  id: 'doc_composing',
  title: 'Composing',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [
    {
      ...block,
      id: 'box',
      type: 'text',
      x: 100,
      y: 100,
      z: 0,
      text: 'one ',
      style: { font: 'Patrick Hand', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 },
      width: 60,
      autoWidth: true,
    },
    {
      ...block,
      id: 'shape',
      type: 'shape',
      shape: 'rect',
      x: 100,
      y: 200,
      z: 1,
      width: 200,
      height: 100,
      stroke: 'auto',
      fill: null,
      strokeStyle: 'neat',
      wobble: 0,
      seed: 1,
    },
  ],
  assets: {},
};

// The words of the text box and the shape's label.
const words = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) =>
    (el.getDocument()?.elements ?? []).map((e) =>
      e.type === 'text' ? e.text : e.type === 'shape' ? (e.label?.text ?? '') : null,
    ),
  );

// Types into block `id`, its caret at the end.
async function edit(page: Page, id: string) {
  await canvas(page).evaluate((el: DevellaCanvas, id) => el.editor?.editText(id), id);
  await expect(field(page)).toBeFocused();
}

// Leaves `word` unfinished at the caret: with Chromium's own input method, letter by letter, and
// elsewhere, where Playwright has none, with what one does to the page.
async function compose(page: Page, browserName: string, word: string) {
  if (browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    for (let end = 1; end <= word.length; end += 1) {
      const caret = { selectionStart: end, selectionEnd: end };
      await cdp.send('Input.imeSetComposition', { text: word.slice(0, end), ...caret });
    }
  } else {
    await field(page).evaluate((el, word) => {
      el.dispatchEvent(new CompositionEvent('compositionstart'));
      document.execCommand('insertText', false, word);
    }, word);
  }
  await expect
    .poll(() => field(page).evaluate((el) => (el as HTMLTextAreaElement).value ?? el.textContent))
    .toContain(word);
}

// Takes the canvas out of the page with the edit still open. Only Chromium tells the field that it
// lost focus, so a host does it itself, as the Obsidian plugin does.
async function takeOut(page: Page) {
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const root = el.shadowRoot?.querySelector('.root');
    const field = root?.querySelector('[data-devella-text-editor]:not([hidden])');
    root?.remove();
    if (el.editor?.getActivity().typing) field?.dispatchEvent(new FocusEvent('blur'));
  });
}

const show = (page: Page, document: unknown) =>
  canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, document);

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await show(page, saved);
});

test('storing the letters does not break the word off', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Playwright composes in Chromium only');
  await edit(page, 'box');
  const events = await field(page).evaluateHandle((el) => {
    const seen: string[] = [];
    for (const type of ['compositionstart', 'compositionend']) {
      el.addEventListener(type, () => seen.push(type));
    }
    return seen;
  });
  await compose(page, browserName, 'two');
  expect(await words(page)).toEqual(['one two', '']);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.insertText', { text: 'two' });
  await page.keyboard.type('!');
  expect(await words(page)).toEqual(['one two!', '']);
  expect(await events.jsonValue()).toEqual(['compositionstart', 'compositionend']);
});

test('Ctrl + Z takes the word back, and the caret to where it began', async ({
  page,
  browserName,
}) => {
  const [box, ...rest] = saved.elements;
  await show(page, { ...saved, elements: [{ ...box, text: 'one three' }, ...rest] });
  await edit(page, 'box');
  for (let i = 0; i < 'three'.length; i += 1) await page.keyboard.press('ArrowLeft');
  await compose(page, browserName, 'two ');
  // The browser finishes the word.
  if (browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.insertText', { text: 'two ' });
  } else {
    await field(page).evaluate((el) => el.dispatchEvent(new CompositionEvent('compositionend')));
  }
  await page.keyboard.type('2');
  expect(await words(page)).toEqual(['one two 2three', '']);
  // Typed within a second: one step.
  await page.keyboard.press('ControlOrMeta+z');
  expect(await words(page)).toEqual(['one three', '']);
  await page.keyboard.type('2');
  expect(await words(page)).toEqual(['one 2three', '']);
});

test('the text box grows with the word', async ({ page, browserName }) => {
  await edit(page, 'box');
  await compose(page, browserName, 'strawberries');
  // None of the text is scrolled out of the surface.
  expect(await field(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

test('the word is kept when the canvas leaves the page, in one undo step', async ({
  page,
  browserName,
}) => {
  await edit(page, 'box');
  await compose(page, browserName, 'two');
  await takeOut(page);
  expect(await words(page)).toEqual(['one two', '']);
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.undo())).toBe(true);
  expect(await words(page)).toEqual(['one ', '']);
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.undo())).toBe(false);
});

test('the word is kept when the window loses focus', async ({ page, browserName }) => {
  await edit(page, 'box');
  await compose(page, browserName, 'two');
  // In the order Chromium sends them; Playwright's pages never lose focus themselves.
  await field(page).evaluate((el) => {
    el.dispatchEvent(new FocusEvent('blur'));
    el.dispatchEvent(new CompositionEvent('compositionend'));
  });
  await expect(field(page)).toHaveCount(0);
  expect(await words(page)).toEqual(['one two', '']);
});

test('what is typed once the canvas is back is stored too', async ({ page, browserName }) => {
  await edit(page, 'box');
  await compose(page, browserName, 'two');
  const root = await canvas(page).evaluateHandle((el) => el.shadowRoot?.querySelector('.root'));
  await takeOut(page);
  await canvas(page).evaluate((el, root) => el.shadowRoot?.append(root as Element), root);
  await edit(page, 'box');
  await page.keyboard.type(' three');
  expect(await words(page)).toEqual(['one two three', '']);
});

test('the word is kept when <devella-canvas> leaves the page and comes back', async ({
  page,
  browserName,
}) => {
  await edit(page, 'box');
  await compose(page, browserName, 'two');
  await canvas(page).evaluate((el) => {
    const parent = el.parentNode;
    el.remove();
    parent?.append(el);
  });
  expect(await words(page)).toEqual(['one two', '']);
  await expect(svg(page).locator('[data-id="box"] [data-text]')).toHaveText('one two');
});

test('the word is kept when the editor ends the edit itself', async ({ page, browserName }) => {
  await edit(page, 'box');
  await compose(page, browserName, 'two');
  await edit(page, 'shape');
  expect(await words(page)).toEqual(['one two', '']);
  // The rest goes to the block being typed in now.
  await page.keyboard.type('label');
  expect(await words(page)).toEqual(['one two', 'label']);
});

test('the word is kept when focus goes to another field, which gets the next keys', async ({
  page,
  browserName,
}) => {
  await page.evaluate(() => {
    const input = document.createElement('input');
    input.id = 'host-field';
    input.style.cssText = 'position: fixed; left: 8px; bottom: 8px; z-index: 1';
    document.body.append(input);
  });
  await edit(page, 'box');
  await compose(page, browserName, 'two');
  await page.locator('#host-field').focus();
  await page.keyboard.type('host');
  await expect(page.locator('#host-field')).toHaveValue('host');
  expect(await words(page)).toEqual(['one two', '']);
});

test('the word is kept when a checklist box is ticked in the middle of it', async ({
  page,
  browserName,
}) => {
  const [box, ...rest] = saved.elements;
  await show(page, { ...saved, elements: [{ ...box, text: '☐ one ' }, ...rest] });
  await edit(page, 'box');
  await compose(page, browserName, 'two');
  await field(page)
    .locator('[data-kind="check"]')
    .click({ position: { x: 6, y: 14 } });
  expect(await words(page)).toEqual(['☑ one two', '']);
  // Typing goes on, and the surface's keys work again: each step can be taken back.
  await page.keyboard.type(' three');
  expect(await words(page)).toEqual(['☑ one two three', '']);
  for (const text of ['☑ one two', '☐ one two', '☐ one ']) {
    await page.keyboard.press('ControlOrMeta+z');
    expect(await words(page)).toEqual([text, '']);
  }
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveCount(0);
});

test('the word is kept in a plain textarea', async ({ page, browserName }) => {
  await edit(page, 'shape');
  await compose(page, browserName, 'two');
  await takeOut(page);
  expect(await words(page)).toEqual(['one ', 'two']);
});
