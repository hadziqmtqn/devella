import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const example = JSON.parse(
  readFileSync(new URL('../packages/core/test/fixtures/example-v2.json', import.meta.url), 'utf8'),
);

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
});

test('setting document draws its sheets and elements', async ({ page }) => {
  await canvas(page).evaluate((el: DevellaCanvas, doc) => {
    el.document = doc;
  }, example);

  const sheet = svg(page).locator('[data-sheet="sh_1"]');
  await expect(sheet).toHaveCount(1);
  await expect(sheet.locator('rect.paper')).toHaveAttribute('fill', example.sheets[0].paper.color);
  // Elements sit inside the sheet's clipped group, in z order: the text drawn, the shape still a
  // placeholder.
  await expect(sheet.locator('[data-id]')).toHaveCount(2);
  await expect(sheet.locator('[data-id="el_1"] [data-text] tspan')).toHaveText([
    example.elements[0].text,
  ]);
  await expect(sheet.locator('[data-id="el_2"] [data-placeholder="shape"]')).toBeVisible();

  const box = await sheet.locator('rect.paper').boundingBox();
  expect(box?.width).toBeCloseTo(example.sheets[0].width, 0);
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.document?.title)).toBe(
    example.title,
  );
});

test('loading another document redraws, fires devella-change and starts history over', async ({
  page,
}) => {
  const result = await canvas(page).evaluate(async (el: DevellaCanvas, doc) => {
    el.document = doc;
    const changed = new Promise<{ origin: string; title: string; frozen: boolean }>((resolve) => {
      el.addEventListener('devella-change', (e) =>
        resolve({
          origin: e.detail.origin,
          title: e.detail.document.title,
          frozen: Object.isFrozen(e.detail.document),
        }),
      );
    });
    el.load({
      ...doc,
      title: 'Second',
      elements: doc.elements.slice(1),
      viewport: { x: 40, y: 10, zoom: 2 },
    });
    return { event: await changed, undo: el.undo(), redo: el.redo() };
  }, example);

  expect(result).toEqual({
    event: { origin: 'api', title: 'Second', frozen: true },
    undo: false,
    redo: false,
  });
  await expect(svg(page).locator('[data-id]')).toHaveCount(1);
  await expect(svg(page).locator('[data-layer="world"]')).toHaveAttribute(
    'transform',
    'translate(40 10) scale(2)',
  );
});

test('a broken document is refused and the shown one stays', async ({ page }) => {
  const error = await canvas(page).evaluate((el: DevellaCanvas, doc) => {
    el.document = doc;
    try {
      el.document = { ...doc, schemaVersion: 7 };
      return null;
    } catch (e) {
      return (e as Error).name;
    }
  }, example);
  expect(error).toBe('DocumentError');
  await expect(svg(page).locator('[data-id]')).toHaveCount(2);
});

test('a document set before the element is on the page is shown, and survives a move', async ({
  page,
}) => {
  const ids = await page.evaluate((doc) => {
    const el = document.createElement('devella-canvas');
    el.style.height = '200px';
    el.document = doc;
    document.body.append(el);
    const drawn = () =>
      [...(el.shadowRoot?.querySelectorAll('[data-id]') ?? [])].map((n) =>
        n.getAttribute('data-id'),
      );
    const before = drawn();
    el.remove();
    document.body.prepend(el);
    return { before, after: drawn() };
  }, example);
  expect(ids).toEqual({ before: ['el_1', 'el_2'], after: ['el_1', 'el_2'] });
});
