// Text in the scene takes no hit testing or selection (#113): core finds what is under the pointer
// from the model, so hover, a click to select, a double-click to type, checklist ticks and
// Ctrl/Cmd + click on links work on natural handwriting as before.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const surface = (page: Page) => canvas(page).locator('[data-devella-rich]');

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const NOTE_TEXT = 'Today plans\n☐ write\nsee [ideas](#Ideas%20board) now';

const doc = {
  schemaVersion: 2,
  id: 'doc_natural_hit',
  title: 'Natural hit',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [
    {
      id: 'sh_ideas',
      name: 'Ideas board',
      x: 2000,
      y: 0,
      width: 400,
      height: 300,
      paper: { color: '#ffffff', template: 'blank', spacing: 32, lineColor: '#dde3ee' },
      order: 0,
    },
  ],
  elements: [
    {
      id: 'n',
      type: 'note',
      parentId: null,
      x: 100,
      y: 100,
      rotation: 0,
      z: 0,
      locked: false,
      text: NOTE_TEXT,
      style: {
        font: 'Patrick Hand',
        fontSize: 24,
        color: 'auto',
        align: 'left',
        lineHeight: 1.3,
        natural: true,
      },
      width: 260,
      minHeight: 160,
      color: '#fff2b8',
      padding: 18,
    },
  ],
  assets: {},
};

const state = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => ({
    selection: [...(el.editor?.getSelection() ?? [])],
    text: (el.getDocument()?.elements[0] as { text?: string } | undefined)?.text,
    viewport: el.editor?.getViewport(),
  }));

// The centre of the box of `selector` in the canvas, in page coordinates.
async function centre(page: Page, selector: string, dy = 0) {
  const box = await svg(page).locator(selector).first().boundingBox();
  if (!box) throw new Error(`${selector} not drawn`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 + dy };
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await page.evaluate(() => document.fonts.load('24px "Patrick Hand"'));
  await page.evaluate(() => document.fonts.ready);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d as never;
  }, doc);
  await frame(page);
  await expect(svg(page).locator('[data-id="n"] tspan[rotate]').first()).toBeAttached();
});

test('natural text takes no hit testing or selection; its card does', async ({ page }) => {
  const result = await canvas(page).evaluate((el: DevellaCanvas) => {
    const root = el.shadowRoot as ShadowRoot;
    const text = root.querySelector('[data-id="n"] [data-text]') as SVGTextElement;
    const tspan = text.querySelector('tspan') as SVGTSpanElement;
    const style = getComputedStyle(text);
    // The middle of the first line: on the letters.
    const r = tspan.getBoundingClientRect();
    const hit = root.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      text: style.pointerEvents,
      tspan: getComputedStyle(tspan).pointerEvents,
      select: style.userSelect || style.getPropertyValue('-webkit-user-select'),
      hit: hit?.tagName.toLowerCase(),
      card: hit?.hasAttribute('data-note'),
    };
  });
  expect(result).toEqual({ text: 'none', tspan: 'none', select: 'none', hit: 'rect', card: true });
});

test('hover, click, link, checklist and double-click work on natural text', async ({ page }) => {
  const words = await centre(page, '[data-id="n"] [data-text] tspan');

  // Hover: the select tool's cursor over a block.
  await page.mouse.move(words.x, words.y);
  await expect.poll(() => svg(page).evaluate((el) => el.style.cursor)).toBe('move');

  // A click on the letters selects the note.
  await page.mouse.click(words.x, words.y);
  await expect.poll(async () => (await state(page)).selection).toEqual(['n']);

  // Ctrl/Cmd + click on the link (a little above its underline, on the word) shows its page.
  const before = (await state(page)).viewport;
  const link = await centre(page, '[data-link-line]', -6);
  await page.mouse.move(link.x, link.y);
  await page.keyboard.down('ControlOrMeta');
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.up('ControlOrMeta');
  await expect.poll(async () => (await state(page)).viewport?.x).toBeLessThan(-1000);
  await canvas(page).evaluate((el: DevellaCanvas, v) => el.editor?.setViewport(v as never), before);
  await frame(page);

  // A press on the checkbox ticks it. (The view moved, so the note is redrawn once it settles.)
  await expect(svg(page).locator('[data-id="n"] tspan[rotate]').first()).toBeAttached();
  const check = await centre(page, '[data-marker="check"]');
  await page.mouse.click(check.x, check.y);
  await expect
    .poll(async () => (await state(page)).text)
    .toBe('Today plans\n☑ write\nsee [ideas](#Ideas%20board) now');

  // A double-click on the letters (where they were: the view is back) starts typing in the note.
  await page.mouse.dblclick(words.x, words.y);
  await expect(surface(page)).toBeFocused();
});
