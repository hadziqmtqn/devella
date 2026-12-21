import { expect, type Page, type Route, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// Iconify in the Library (#261). The playground registers the source; the API is mocked here.
// Nothing is asked until the user turns the source on; then searches go only to the allowed sets,
// a placed icon keeps its set and licence, and the choice is remembered.

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const pictures = (page: Page) => svg(page).locator('image[data-image]');
const bar = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tools' });
const panel = (page: Page) => canvas(page).locator('.devella-library');
const tiles = (page: Page) => panel(page).locator('.devella-library-item');
const search = (page: Page) => panel(page).getByRole('searchbox', { name: 'Search icons' });

const empty = {
  schemaVersion: 2,
  id: 'doc_iconify',
  title: 'Iconify',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [],
  assets: {},
};

const SETS = {
  lucide: { name: 'Lucide', license: { title: 'ISC', spdx: 'ISC' }, category: 'UI 24px' },
  credit: { name: 'Credit Me', license: { title: 'CC BY 4.0', spdx: 'CC-BY-4.0' } },
  nc: { name: 'Not Commercial', license: { title: 'CC BY-NC 4.0', spdx: 'CC-BY-NC-4.0' } },
};

/** Mocks the Iconify API; returns the URLs asked. */
async function mockIconify(page: Page, fail = false) {
  const asked: URL[] = [];
  await page.route('https://api.iconify.design/**', async (route: Route) => {
    const url = new URL(route.request().url());
    asked.push(url);
    if (fail) return route.fulfill({ status: 503, body: 'down' });
    if (url.pathname === '/collections') return route.fulfill({ json: SETS });
    if (url.pathname === '/search') {
      const allowed = new Set(url.searchParams.get('prefixes')?.split(','));
      const icons = ['lucide:house', 'credit:home', 'nc:home'].filter((id) =>
        allowed.has(id.split(':')[0] ?? ''),
      );
      return route.fulfill({ json: { icons, total: icons.length } });
    }
    const prefix = /^\/([a-z0-9-]+)\.json$/.exec(url.pathname)?.[1];
    const names = url.searchParams.get('icons')?.split(',') ?? [];
    return route.fulfill({
      json: {
        prefix,
        width: 24,
        height: 24,
        icons: Object.fromEntries(
          names.map((n) => [n, { body: '<path fill="currentColor" d="M2 2h20v20H2z"/>' }]),
        ),
      },
    });
  });
  return asked;
}

async function openLibrary(page: Page) {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, doc) => {
    el.document = doc;
    // Only Iconify's results: the playground's sample pack is taken away.
    for (const p of el.editor?.getIconPacks() ?? []) el.editor?.unregisterIconPack(p.prefix);
  }, empty);
  await bar(page).locator('[data-slot="insert"]').click();
  await canvas(page)
    .locator('.devella-tool-menu')
    .getByRole('menuitem', { name: /^Library/ })
    .click();
  await expect(panel(page)).toBeVisible();
}

test('off until turned on; then searches the allowed sets and places with provenance', async ({
  page,
}) => {
  const asked = await mockIconify(page);
  await openLibrary(page);
  await search(page).fill('home');
  await expect(panel(page)).toContainText('Your search is sent to api.iconify.design');
  await page.waitForTimeout(600);
  expect(asked).toHaveLength(0);

  await panel(page).getByRole('button', { name: 'Turn on Iconify' }).click();
  await expect(tiles(page)).toHaveCount(2);
  expect(asked.find((u) => u.pathname === '/search')?.searchParams.get('prefixes')).toBe(
    'lucide,credit',
  );
  await expect(tiles(page).first()).toHaveAttribute('aria-label', 'house');
  await tiles(page).nth(1).hover();
  await expect(panel(page).locator('.devella-library-info')).toContainText(
    'home · Credit Me · License: CC-BY-4.0 · Credit the author',
  );

  await tiles(page).first().click();
  await expect(pictures(page)).toHaveCount(1);
  const source = await canvas(page).evaluate((el: DevellaCanvas) => {
    const doc = el.editor?.getDocument();
    return Object.values(doc?.assets ?? {})[0]?.source;
  });
  expect(source).toEqual({ pack: 'lucide', icon: 'house', version: '', license: 'ISC' });

  // Remembered: after a reload the source searches straight away.
  await openLibrary(page);
  await search(page).fill('house');
  await expect(tiles(page)).toHaveCount(2);

  await panel(page).getByRole('button', { name: 'Turn off Iconify' }).click();
  await expect(panel(page).getByRole('button', { name: 'Turn on Iconify' })).toBeVisible();
  await expect(tiles(page)).toHaveCount(0);
});

test('an unreachable API is said in the panel', async ({ page }) => {
  await mockIconify(page, true);
  await openLibrary(page);
  await search(page).fill('home');
  await panel(page).getByRole('button', { name: 'Turn on Iconify' }).click();
  await expect(panel(page)).toContainText('Iconify could not be reached.');
  await expect(tiles(page)).toHaveCount(0);
});
