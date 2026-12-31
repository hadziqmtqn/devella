import { expect, type Page } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// What the Library's specs share: its parts, and opening it on an empty document with one pack.

export const canvas = (page: Page) => page.locator('devella-canvas');
export const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
export const pictures = (page: Page) => svg(page).locator('image[data-image]');
export const bar = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tools' });
export const panel = (page: Page) => canvas(page).locator('.devella-library');
export const tiles = (page: Page) => panel(page).locator('.devella-library-item');

const empty = {
  schemaVersion: 2,
  id: 'doc_library',
  title: 'Library',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [],
  assets: {},
};

const PACK = {
  prefix: 'e2e-icons',
  info: { name: 'E2E Icons', version: '2.0.0', license: { title: 'MIT License', spdx: 'MIT' } },
  width: 24,
  height: 24,
  icons: {
    house: {
      body: '<path fill="none" stroke="currentColor" stroke-width="2" d="M4 11l8-7 8 7v9H4z"/>',
    },
    arrow: {
      body: '<path fill="none" stroke="currentColor" stroke-width="2" d="M4 12h16m-6-6 6 6-6 6"/>',
    },
    // A script in a pack never runs: icons are sanitized before they are kept.
    sneaky: {
      body: '<script>window.__pwned = 1</script><circle cx="12" cy="12" r="8" fill="currentColor"/>',
    },
  },
  aliases: { home: { parent: 'house' } },
};

export const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

export async function openLibrary(page: Page) {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate(
    (el: DevellaCanvas, { doc, pack }) => {
      el.document = doc;
      // Only this test's pack (the playground registers a sample one).
      for (const p of el.editor?.getIconPacks() ?? []) el.editor?.unregisterIconPack(p.prefix);
      el.editor?.registerIconPack(pack);
      // Heard after the panel, which draws My assets anew at a `change`.
      el.editor?.on('change', ({ document: { elements } }) => {
        const pictures = elements.filter((e) => e.type === 'image').length;
        el.setAttribute('data-told', String(pictures));
      });
    },
    { doc: empty, pack: PACK },
  );
  await frame(page);
  await bar(page).locator('[data-slot="insert"]').click();
  await canvas(page)
    .locator('.devella-tool-menu')
    .getByRole('menuitem', { name: /^Library/ })
    .click();
  await expect(panel(page)).toBeVisible();
}

/**
 * Waits for `count` pictures on the canvas, and for the `change` that says so, which comes a moment
 * later: My assets is drawn anew then, also between a press and its click.
 */
export async function settled(page: Page, count: number) {
  await expect(pictures(page)).toHaveCount(count);
  await expect(canvas(page)).toHaveAttribute('data-told', String(count));
}
