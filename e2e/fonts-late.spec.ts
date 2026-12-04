// Text measured while its font is still downloading is measured again once the font arrives (#83):
// its line breaks, its height and its selection box then match a page that had the font all along.
//
// The text is in Kalam, held back by the route below, with Patrick Hand already loaded as the
// fallback, so the "before" layout is the same in every engine and on every OS: "Late fonts wrap
// text" is 176 px wide in Patrick Hand and 212 px in Kalam, so a 195 px box holds it on one line
// before Kalam arrives and on two after.
//
// WebKit garbage-collects a `document.fonts` wrapper that no script holds, and the listeners added
// to it go with it (#83: after a collection, 6 of 6 such listeners heard no `loading` event on
// macOS WebKit; 0 of 6 with a reference; Chromium and Firefox keep them). The editor holds its own
// reference while it listens; `collectGarbage` runs collections between mounting and the font load,
// as a page that stays open does.

import { type Browser, expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');

const TEXT = 'Late fonts wrap text';
const lateDoc = {
  schemaVersion: 2,
  id: 'doc_late_fonts',
  title: 'Late fonts',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [
    {
      id: 'late',
      type: 'text',
      parentId: null,
      x: 100,
      y: 100,
      z: 1,
      rotation: 0,
      locked: false,
      width: 195,
      autoWidth: false,
      text: TEXT,
      style: { font: 'Kalam', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 },
    },
  ],
  assets: {},
};

// Holds back Kalam's regular file until `release` is called.
async function holdKalam(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/kalam-latin-400-normal.woff2', async (route) => {
    await held;
    await route.continue();
  });
  return release;
}

// Whether a Kalam face has loaded (only the regular one is used).
const kalamLoaded = (page: Page) =>
  page.evaluate(() =>
    [...document.fonts].some(
      (face) => face.family.replace(/"/g, '') === 'Kalam' && face.status === 'loaded',
    ),
  );

// Fills and drops a few hundred megabytes, so the engine runs full garbage collections, as it does
// sooner or later on a real page.
const collectGarbage = (page: Page) =>
  page.evaluate(async () => {
    for (let round = 0; round < 4; round++) {
      const heap: number[][] = [];
      for (let i = 0; i < 300; i++) heap.push(new Array(100_000).fill(i));
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  });

const frames = (page: Page) =>
  page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );

// The block's drawn lines and the height of its selection box.
async function layout(page: Page) {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setSelection(['late']));
  await frames(page);
  return canvas(page).evaluate((el: DevellaCanvas) => {
    const root = el.shadowRoot?.querySelector('svg.devella-canvas');
    const lines = [...(root?.querySelectorAll('[data-id="late"] [data-text] tspan') ?? [])].map(
      (line) => line.textContent,
    );
    const box = root?.querySelector('[data-selected="late"]');
    return { lines, boxHeight: Number(box?.getAttribute('height')) };
  });
}

// What the block looks like on a page that had Kalam before the document arrived. A context of its
// own, so neither its autosave nor its cached Kalam reach the page under test.
async function expected(browser: Browser) {
  const context = await browser.newContext();
  const reference = await context.newPage();
  await reference.goto('/');
  await expect(svg(reference)).toHaveCount(1);
  await reference.evaluate(() => document.fonts.load('24px Kalam'));
  await canvas(reference).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, lateDoc);
  const settled = await layout(reference);
  await context.close();
  expect(settled.lines).toEqual(['Late fonts wrap', 'text']);
  return settled;
}

// The fallback is Patrick Hand, which puts the text on one line.
async function expectFallback(page: Page) {
  const before = await layout(page);
  expect(before.lines).toEqual([TEXT]);
  expect(await kalamLoaded(page)).toBe(false);
  return before;
}

test('text set after the editor mounts is measured again when its font arrives', async ({
  browser,
  page,
}) => {
  const settled = await expected(browser);
  const release = await holdKalam(page);
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await page.evaluate(() => document.fonts.load('24px "Patrick Hand"'));
  await collectGarbage(page);

  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, lateDoc);
  const before = await expectFallback(page);

  release();
  await expect.poll(() => kalamLoaded(page)).toBe(true);
  await expect.poll(() => layout(page)).toEqual(settled);
  expect(settled.boxHeight).toBeGreaterThan(before.boxHeight);
});

test('a document the editor mounts with is measured again when its font arrives', async ({
  browser,
  page,
}) => {
  const settled = await expected(browser);
  const release = await holdKalam(page);
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  // The first editor registers the fonts; the one mounted below starts with the document.
  await page.evaluate(() => document.fonts.load('24px "Patrick Hand"'));
  await page.evaluate((d) => {
    const first = document.querySelector('devella-canvas');
    const element = document.createElement('devella-canvas') as DevellaCanvas;
    element.document = d;
    element.style.height = '600px';
    first?.replaceWith(element);
  }, lateDoc);
  await expect(svg(page)).toHaveCount(1);
  const before = await expectFallback(page);

  release();
  await expect.poll(() => kalamLoaded(page)).toBe(true);
  await expect.poll(() => layout(page)).toEqual(settled);
  expect(settled.boxHeight).toBeGreaterThan(before.boxHeight);
});
