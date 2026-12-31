import { expect, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import {
  bar,
  canvas,
  frame,
  openLibrary,
  panel,
  pictures,
  settled,
  tiles,
} from './library-helpers';

// The pictures of the Library's tiles (#312): they are drawn in turns, so that a slow phone does
// not freeze. Every tile gets its own, keeps it when the panel is drawn again, and one that could
// not be loaded is tried again.

test('every icon gets its picture, and keeps it when the panel is drawn again', async ({
  page,
}) => {
  await openLibrary(page);
  // More icons than the first page shows.
  const register = (prefix: string, count: number) =>
    canvas(page).evaluate(
      (el: DevellaCanvas, { prefix, count }) => {
        const icons = Object.fromEntries(
          Array.from({ length: count }, (_, i) => [
            `${prefix}-${i}`,
            { body: `<path fill="currentColor" d="M2 2h${4 + (i % 16)}v${4 + (i >> 4)}H2z"/>` },
          ]),
        );
        el.editor?.registerIconPack({ prefix, width: 24, height: 24, icons });
      },
      { prefix, count },
    );
  await register('many', 150);
  await expect(tiles(page)).toHaveCount(120);
  const complete = () =>
    tiles(page)
      .locator('img')
      .evaluateAll(
        (imgs: HTMLImageElement[]) => imgs.filter((i) => i.complete && i.naturalWidth > 0).length,
      );
  await expect.poll(complete).toBe(120);
  // The tiles fit the panel: no scrolling sideways.
  const sideways = await panel(page)
    .locator('.devella-library-body')
    .evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(sideways).toBe(0);

  // Another pack comes in: the pictures are the ones already there, not drawn again.
  await tiles(page)
    .locator('img')
    .evaluateAll((imgs) => {
      for (const img of imgs) img.setAttribute('data-kept', '');
    });
  await register('more', 5);
  await expect(panel(page).locator('img[data-kept]')).toHaveCount(120);
  expect(await complete()).toBe(120);

  // Closed and opened again, and after a search and back: every picture is there.
  await panel(page).getByRole('button', { name: 'Close library' }).click();
  await bar(page).locator('[data-slot="insert"]').click();
  await canvas(page)
    .locator('.devella-tool-menu')
    .getByRole('menuitem', { name: /^Library/ })
    .click();
  await expect.poll(complete).toBe(120);
  const search = panel(page).getByRole('searchbox', { name: 'Search icons' });
  await search.pressSequentially('many 14');
  await expect(tiles(page)).toHaveCount(11);
  await expect.poll(complete).toBe(11);
  await search.fill('');
  await expect(tiles(page)).toHaveCount(120);
  await expect.poll(complete).toBe(120);
});

test('what a source finds after the panel closed shows when it opens again', async ({ page }) => {
  await openLibrary(page);
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const preview =
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="9"/></svg>';
    el.editor?.registerIconSource({
      id: 'slow',
      label: 'Slow',
      search: () =>
        new Promise((resolve) => {
          (window as unknown as { __found: () => void }).__found = () =>
            resolve([{ id: '1', name: 'zebra', preview }]);
        }),
      load: async () => preview,
    });
  });
  await panel(page).getByRole('searchbox', { name: 'Search icons' }).fill('zebra');
  await panel(page).locator('[data-source="slow"]').click();
  await panel(page).getByRole('button', { name: 'Close library' }).click();
  await page.evaluate(() => (window as unknown as { __found: () => void }).__found());
  await frame(page);
  await frame(page);
  await expect(tiles(page)).toHaveCount(0);

  await bar(page).locator('[data-slot="insert"]').click();
  await canvas(page)
    .locator('.devella-tool-menu')
    .getByRole('menuitem', { name: /^Library/ })
    .click();
  await expect(tiles(page)).toHaveCount(1);
  await expect
    .poll(() =>
      tiles(page)
        .locator('img')
        .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth),
    )
    .toBe(24);
});

test('in a narrow panel the icons stay inside their tiles', async ({ page }) => {
  await openLibrary(page);
  const sizes = () =>
    tiles(page).evaluateAll((all) =>
      all.map((tile) => {
        const img = tile.querySelector('img')?.getBoundingClientRect();
        const { width } = tile.getBoundingClientRect();
        return { tile: width, width: img?.width ?? 0, height: img?.height ?? 0 };
      }),
    );
  expect((await sizes()).every(({ width, height }) => width === 27 && height === 27)).toBe(true);
  await canvas(page).evaluate((el) => {
    el.style.width = '220px';
  });
  await expect.poll(async () => (await sizes())[0]?.tile ?? 0).toBeLessThan(27);
  for (const { tile, width, height } of await sizes()) {
    expect(width).toBeGreaterThan(8);
    // 7px of padding at each side.
    expect(width).toBeLessThanOrEqual(tile - 13);
    expect(height).toBeCloseTo(width, 2);
  }
});

test('My assets keeps its pictures while the document changes', async ({ page }) => {
  await openLibrary(page);
  await tiles(page).nth(0).click();
  await tiles(page).nth(1).click();
  await settled(page, 2);
  await panel(page).getByRole('tab', { name: 'My assets' }).click();
  const shown = panel(page).locator('.devella-library-item img[src]');
  await expect(shown).toHaveCount(2);
  await tiles(page).evaluateAll((all) => {
    for (const tile of all) {
      tile.setAttribute('data-old', '');
      tile.querySelector('img')?.setAttribute('data-kept', '');
    }
  });
  await canvas(page).evaluate((el: DevellaCanvas) => {
    el.editor?.addBlock('text', { x: 500, y: 400 });
  });
  // The tiles are new ones; the pictures are not.
  await expect(panel(page).locator('[data-old]')).toHaveCount(0);
  await expect(shown).toHaveCount(2);
  await expect(tiles(page).locator('img[data-kept]')).toHaveCount(2);
});

test('a picture that could not be loaded is tried again', async ({ page }) => {
  let online = false;
  await page.route('**/remote-icon.svg', (route) =>
    online
      ? route.fulfill({
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="9"/></svg>',
        })
      : route.abort(),
  );
  await openLibrary(page);
  await canvas(page).evaluate((el: DevellaCanvas) => {
    el.editor?.registerIconSource({
      id: 'remote',
      label: 'Remote',
      search: async () => [{ id: '1', name: 'zebra', preview: '/remote-icon.svg' }],
      load: async () => '<svg/>',
    });
  });
  const search = panel(page).getByRole('searchbox', { name: 'Search icons' });
  await search.fill('zebra');
  await panel(page).locator('[data-source="remote"]').click();
  const width = () =>
    tiles(page)
      .locator('img')
      .evaluate((img: HTMLImageElement) => (img.complete ? img.naturalWidth : -1));
  await expect(tiles(page)).toHaveCount(1);
  await expect.poll(width).toBe(0);
  online = true;
  await search.fill('');
  await expect(tiles(page)).toHaveCount(3);
  await search.fill('zebra');
  await panel(page).locator('[data-source="remote"]').click();
  await expect(tiles(page)).toHaveCount(1);
  await expect.poll(width).toBe(24);
});

test('an icon dragged as the panel is drawn again still shows its picture', async ({ page }) => {
  await openLibrary(page);
  await expect(tiles(page).nth(1).locator('img')).toHaveJSProperty('naturalWidth', 24);
  const from = await tiles(page).nth(1).boundingBox();
  if (!from) throw new Error('no layout');
  await page.mouse.move(from.x + 10, from.y + 10);
  await page.mouse.down();
  // Another pack comes in after the press: every tile is a new one.
  await tiles(page).evaluateAll((all) => {
    for (const tile of all) tile.setAttribute('data-old', '');
  });
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const icons = { late: { body: '<path d="M2 2h20v20H2z"/>' } };
    el.editor?.registerIconPack({ prefix: 'late', width: 24, height: 24, icons });
  });
  await expect(panel(page).locator('[data-old]')).toHaveCount(0);
  await page.mouse.move(from.x + 22, from.y + 22, { steps: 3 });
  await expect(canvas(page).locator('.devella-library-ghost')).toHaveJSProperty('naturalWidth', 24);
  await page.mouse.up();
});

test('a picture in My assets that comes in after the press follows the pointer', async ({
  page,
}) => {
  await openLibrary(page);
  // Its `change` first: later, it would draw My assets again at any time, also during the press.
  const changed = canvas(page).evaluate(
    (el: DevellaCanvas) => new Promise<void>((resolve) => el.editor?.on('change', () => resolve())),
  );
  await tiles(page).nth(1).click();
  await changed;
  await expect(pictures(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const { editor } = el;
    if (!editor) return;
    const read = editor.getAssetFile.bind(editor);
    const wait = new Promise<void>((resolve) => Object.assign(window, { __read: resolve }));
    editor.getAssetFile = async (id) => {
      await wait;
      return read(id);
    };
  });
  await panel(page).getByRole('tab', { name: 'My assets' }).click();
  await expect(tiles(page)).toHaveCount(1);
  const from = await tiles(page).boundingBox();
  if (!from) throw new Error('no layout');
  await page.mouse.move(from.x + 10, from.y + 10);
  await page.mouse.down();
  await expect(tiles(page).locator('img[src]')).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { __read: () => void }).__read());
  await expect(tiles(page).locator('img')).toHaveJSProperty('naturalWidth', 24);
  await page.mouse.move(from.x + 22, from.y + 22, { steps: 3 });
  await expect(canvas(page).locator('.devella-library-ghost')).toHaveJSProperty('naturalWidth', 24);
  await page.mouse.up();
});
