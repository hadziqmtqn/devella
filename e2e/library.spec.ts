import { expect, type Page, test } from '@playwright/test';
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
    const id = el.editor?.addBlock('text', { x: 500, y: 400 });
    if (id) el.editor?.editText(id);
  });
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
  await editor.evaluate((el) => {
    const id = el.editor?.addBlock('text', { x: 500, y: 400 });
    if (id) el.editor?.editText(id);
  });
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
