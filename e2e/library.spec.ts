import { expect, type JSHandle, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// The Library (#259): Insert → Library opens the panel at the left; search finds icons by name
// and alias; a click places an icon in the middle of the screen, a drag where it is let go, Enter
// from the keyboard; each is one undo step, keeps where it came from, and the panel stays open.

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const pictures = (page: Page) => svg(page).locator('image[data-image]');
const bar = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tools' });
const panel = (page: Page) => canvas(page).locator('.devella-library');
const tiles = (page: Page) => panel(page).locator('.devella-library-item');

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

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

async function openLibrary(page: Page) {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate(
    (el: DevellaCanvas, { doc, pack }) => {
      el.document = doc;
      // Only this test's pack (the playground registers a sample one).
      for (const p of el.editor?.getIconPacks() ?? []) el.editor?.unregisterIconPack(p.prefix);
      el.editor?.registerIconPack(pack);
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

const elements = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => {
    const doc = el.editor?.getDocument();
    return (doc?.elements ?? []).map((e) => ({
      ...(e as { x: number; y: number; width: number; height: number; tint?: string }),
      source: doc?.assets[(e as { assetId: string }).assetId]?.source,
    }));
  });

test('search, click and undo; the panel stays open', async ({ page }) => {
  await openLibrary(page);
  await expect(panel(page).getByRole('tab', { name: 'Icons' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(tiles(page)).toHaveCount(3);
  await panel(page).getByRole('searchbox', { name: 'Search icons' }).fill('home');
  await expect(tiles(page)).toHaveCount(1);
  await expect(tiles(page)).toHaveAttribute('aria-label', 'house');

  await tiles(page).click();
  await expect(pictures(page)).toHaveCount(1);
  const [placed] = await elements(page);
  expect(placed?.source).toEqual({
    pack: 'e2e-icons',
    icon: 'house',
    version: '2.0.0',
    license: 'MIT',
  });
  expect(placed?.tint).toBe('auto');
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).locator('.devella-library-info')).toContainText('License: MIT');

  // A click on the canvas leaves the panel open.
  await svg(page).click({ position: { x: 700, y: 600 } });
  await expect(panel(page)).toBeVisible();

  await page.keyboard.press('ControlOrMeta+z');
  await expect(pictures(page)).toHaveCount(0);
});

test('an icon dragged onto the canvas lands where it is let go', async ({ page }) => {
  await openLibrary(page);
  const tile = tiles(page).nth(1);
  await expect(tile).toHaveAttribute('aria-label', 'arrow');
  const from = await tile.boundingBox();
  const box = await svg(page).boundingBox();
  if (!from || !box) throw new Error('no layout');
  const to = { x: box.x + 640, y: box.y + 420 };
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x - 100, to.y - 50, { steps: 5 });
  await page.mouse.move(to.x, to.y, { steps: 5 });
  // Its picture follows the pointer.
  await expect(canvas(page).locator('.devella-library-ghost')).toHaveJSProperty('naturalWidth', 24);
  await page.mouse.up();
  await expect(pictures(page)).toHaveCount(1);
  const [placed] = await elements(page);
  if (!placed) throw new Error('nothing placed');
  // The viewport is at 0, 0 and 100%: world = screen inside the canvas.
  expect(Math.abs(placed.x + placed.width / 2 - 640)).toBeLessThan(2);
  expect(Math.abs(placed.y + placed.height / 2 - 420)).toBeLessThan(2);
  expect(placed.source?.icon).toBe('arrow');
});

test('keyboard: Down from the search, arrows between icons, Enter places, Esc closes', async ({
  page,
}) => {
  await openLibrary(page);
  const search = panel(page).getByRole('searchbox', { name: 'Search icons' });
  await expect(search).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(tiles(page).first()).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(tiles(page).nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(pictures(page)).toHaveCount(1);
  await expect(tiles(page).nth(1)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
});

test('a script in a pack never runs, and My assets lists what the document has', async ({
  page,
}) => {
  await openLibrary(page);
  await panel(page).getByRole('searchbox', { name: 'Search icons' }).fill('sneaky');
  await tiles(page).click();
  await expect(pictures(page)).toHaveCount(1);
  const stored = await pictures(page).evaluate(async (image) =>
    (await fetch(image.getAttribute('href') ?? '')).text(),
  );
  expect(stored).not.toMatch(/script/i);
  expect(
    await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned),
  ).toBeUndefined();

  await panel(page).getByRole('tab', { name: 'My assets' }).click();
  await panel(page).getByRole('searchbox', { name: 'Search icons' }).fill('');
  await expect(tiles(page)).toHaveCount(1);
  await tiles(page).click();
  await expect(pictures(page)).toHaveCount(2);
});

/**
 * Adds a text and starts typing in it. Its `change` comes first: sent later, by a timer from before
 * the clock is stopped, it would draw My assets again at any time, also between a press and its click.
 */
const editNewText = (editor: JSHandle<DevellaCanvas>) =>
  editor.evaluate(async (el) => {
    const changed = new Promise<void>((resolve) => el.editor?.on('change', () => resolve()));
    const id = el.editor?.addBlock('text', { x: 500, y: 400 });
    await changed;
    if (id) el.editor?.editText(id);
  });

test('a click on a picture in My assets right after typing places it, in Safari too', async ({
  page,
}) => {
  await openLibrary(page);
  await tiles(page).first().click();
  await expect(pictures(page)).toHaveCount(1);
  await panel(page).getByRole('tab', { name: 'My assets' }).click();
  await expect(tiles(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas) => {
    // Safari gives a pressed button no focus: the text box loses it to nothing.
    const root = el.shadowRoot;
    root?.addEventListener('mousedown', (event) => {
      event.preventDefault();
      (root.activeElement as HTMLElement | null)?.blur();
    });
  });
  await editNewText(await canvas(page).evaluateHandle((el: DevellaCanvas) => el));
  // The panel follows the document a moment after an edit: not while the clock stands still.
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.keyboard.type('hello');
  await tiles(page).click();
  await page.clock.resume();
  await expect(pictures(page)).toHaveCount(2);
});

test('and one with the editor inside a closed shadow root of the page', async ({ page }) => {
  await openLibrary(page);
  await tiles(page).first().click();
  await expect(pictures(page)).toHaveCount(1);
  const editor = await canvas(page).evaluateHandle((el: DevellaCanvas) => el);
  await editor.evaluate((el) => {
    const host = document.createElement('div');
    // The page's styles do not reach into a closed root.
    host.style.height = el.style.height = '100%';
    document.body.append(host);
    host.attachShadow({ mode: 'closed' }).append(el);
    // Nor do locators: the editor, built again on the move, is asked itself.
    const click = (selector: string, text = '') =>
      [...(el.shadowRoot?.querySelectorAll<HTMLElement>(selector) ?? [])]
        .find((found) => found.textContent?.includes(text))
        ?.click();
    click('[data-slot="insert"]');
    click('[role="menuitem"]', 'Library');
    click('.devella-library [role="tab"]', 'My assets');
  });
  const count = () =>
    editor.evaluate((el) => el.shadowRoot?.querySelectorAll('svg image[data-image]').length);
  await expect.poll(count).toBe(1);
  const tile = () =>
    editor.evaluate((el) => {
      const box = el.shadowRoot?.querySelector('.devella-library-item')?.getBoundingClientRect();
      return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null;
    });
  await expect.poll(tile).not.toBeNull();
  await editNewText(editor);
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.keyboard.type('hello');
  const { x, y } = (await tile()) ?? { x: 0, y: 0 };
  await page.mouse.click(x, y);
  await page.clock.resume();
  await expect.poll(count).toBe(2);
});

test('`ui: { library: false }` leaves no trace of it in Insert (#305)', async ({ page }) => {
  await page.goto('/');
  const insert = bar(page).locator('[data-slot="insert"]');
  // The tooltip's text.
  await expect(insert).toHaveAttribute('data-tip', /library/);
  // The option is read when the element joins the page.
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const parent = el.parentElement;
    el.remove();
    el.ui = { library: false };
    parent?.append(el);
  });
  await expect(insert).toHaveAttribute(
    'data-tip',
    'Insert: to-do list, table, image, stickers, washi tape',
  );
  await insert.click();
  const items = canvas(page).locator('.devella-tool-menu').getByRole('menuitem');
  await expect(items).toHaveText([/^To-do list/, /^Table/, /^Image/, /^Stickers/, /^Washi tape/]);
  await expect(panel(page)).toHaveCount(0);
});

test('every icon gets its picture, and keeps it when the panel is drawn again (#312)', async ({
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

test('what a source finds after the panel closed shows when it opens again (#312)', async ({
  page,
}) => {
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

test('in a narrow panel the icons stay inside their tiles (#312)', async ({ page }) => {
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

test('My assets keeps its pictures while the document changes (#312)', async ({ page }) => {
  await openLibrary(page);
  await tiles(page).nth(0).click();
  await tiles(page).nth(1).click();
  await expect(pictures(page)).toHaveCount(2);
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

test('a picture that could not be loaded is tried again (#312)', async ({ page }) => {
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
