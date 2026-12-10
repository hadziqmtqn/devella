// Opening on the first page and the page indicator (#150), from the prototype of 10 Dec.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const pill = (page: Page) => canvas(page).locator('.devella-page-ind');

const sheet = (id: string, order: number, x: number, name = `Page ${order + 1}`) => ({
  id,
  name,
  order,
  x,
  y: 0,
  width: 794,
  height: 1123,
  paper: { color: '#ffffff', template: 'blank', spacing: 32, lineColor: '#d8dde6' },
});

// Mounts the element again with `sheets`, as a host opening a saved file does.
async function open(page: Page, sheets: unknown[], viewport = { x: 0, y: 0, zoom: 1 }) {
  await canvas(page).evaluate(
    (el: DevellaCanvas, { sheets, viewport }) => {
      const parent = el.parentElement as HTMLElement;
      el.remove();
      el.document = {
        schemaVersion: 2,
        id: 'doc_pages',
        title: 'Pages',
        layout: { mode: 'free', notebookGap: 48 },
        viewport,
        canvas: { color: null, template: 'blank' },
        sheets,
        elements: [],
        assets: {},
      } as never;
      parent.append(el);
    },
    { sheets, viewport },
  );
  await expect(svg(page)).toBeVisible();
}

const three = [sheet('p1', 0, 0), sheet('p2', 1, 900, 'Ideas'), sheet('p3', 2, 1800)];

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(svg(page)).toBeVisible();
});

test('a document never looked at opens on its first page, nothing selected', async ({ page }) => {
  await open(page, three);
  const view = await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getViewport());
  const zoom = 750 / 1153;
  expect(view?.zoom).toBeCloseTo(zoom, 4);
  expect(view?.x).toBeCloseTo((1440 - 794 * zoom) / 2, 1);
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getSelection())).toEqual([]);
  await expect(canvas(page).getByRole('complementary', { name: 'Settings' })).toHaveCount(0);
});

test('a saved view wins', async ({ page }) => {
  await open(page, three, { x: -500, y: 40, zoom: 0.5 });
  const view = await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getViewport());
  expect(view).toEqual({ x: -500, y: 40, zoom: 0.5 });
});

test('the indicator counts the page in the middle and opens the pages list', async ({ page }) => {
  await open(page, three);
  await expect(pill(page)).toHaveText('1 / 3');
  await expect(pill(page)).toHaveAccessibleName('Current page. Open the pages list');
  const box = await pill(page).boundingBox();
  expect(box?.x).toBe(12);
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.zoomToSheet('p2'));
  await expect(pill(page)).toHaveText('2 / 3');
  await expect(pill(page)).toHaveAttribute('title', 'Ideas');

  await pill(page).click();
  await expect(canvas(page).locator('.devella-pages-toggle')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await pill(page).click();
  await expect(canvas(page).locator('.devella-pages-toggle')).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

test('hidden with one page, and while reading', async ({ page }) => {
  await open(page, [sheet('p1', 0, 0)]);
  await expect(pill(page)).toBeHidden();
  await open(page, three);
  await expect(pill(page)).toBeVisible();
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.enterReadingMode());
  await expect(pill(page)).toBeHidden();
});

test('with the toolbar at the bottom it sits above it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, three);
  await expect(pill(page)).toBeVisible();
  const ind = await pill(page).boundingBox();
  const bar = await canvas(page).getByRole('toolbar', { name: 'Tools' }).boundingBox();
  expect((ind?.y ?? 0) + (ind?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
});
