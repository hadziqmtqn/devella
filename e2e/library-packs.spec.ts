import { expect, type Page, test } from '@playwright/test';
import { writeZip } from '../packages/core/src/export/zip';
import type { DevellaCanvas } from '../packages/web/src/element';

// Icon packs of the user's own (#260): SVG files, a folder's files or a ZIP dropped on the Library
// or picked there become a named pack under Icons, kept in IndexedDB; it can be renamed and
// removed. Placed icons keep where they came from.

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const pictures = (page: Page) => svg(page).locator('image[data-image]');
const bar = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tools' });
const panel = (page: Page) => canvas(page).locator('.devella-library');
const tiles = (page: Page) => panel(page).locator('.devella-library-item');
const search = (page: Page) => panel(page).getByRole('searchbox', { name: 'Search icons' });

const empty = {
  schemaVersion: 2,
  id: 'doc_packs',
  title: 'Packs',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [],
  assets: {},
};

const FILES: Record<string, string> = {
  'rocket.svg':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 2c4 3 5 8 3 13H9C7 10 8 5 12 2z"/></svg>',
  'Paper Plane.svg':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#333" stroke-width="2"><path d="M2 12 22 3l-7 19-3-8z"/></svg>',
  'flag.svg':
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#1a7" d="M4 2h2v20H4z"/><path fill="#f80" d="M6 3h14l-3 5 3 5H6z"/></svg>',
};

async function openLibrary(page: Page) {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, doc) => {
    el.document = doc;
  }, empty);
  await bar(page).locator('[data-slot="insert"]').click();
  await canvas(page)
    .locator('.devella-tool-menu')
    .getByRole('menuitem', { name: /^Library/ })
    .click();
  await expect(panel(page)).toBeVisible();
}

/** Drops `files` on the Library panel, as a folder's files arrive. */
async function drop(page: Page, files: Record<string, string>) {
  await panel(page).evaluate((el, files) => {
    const data = new DataTransfer();
    for (const [name, text] of Object.entries(files)) {
      data.items.add(new File([text], name, { type: 'image/svg+xml' }));
    }
    el.dispatchEvent(
      new DragEvent('dragover', { dataTransfer: data, bubbles: true, cancelable: true }),
    );
    el.dispatchEvent(
      new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }),
    );
  }, files);
}

test('dropped SVGs become a pack that is searched, placed and still there after a reload', async ({
  page,
}) => {
  await openLibrary(page);
  await drop(page, FILES);
  await expect(panel(page)).toContainText('3 files to turn into icons');
  const name = panel(page).getByRole('textbox', { name: 'Pack name' });
  await expect(name).toHaveValue('My icons');
  await name.fill('Travel');
  await panel(page).getByRole('button', { name: 'Create pack' }).click();
  await expect(panel(page)).toContainText('Added 3 icons to “Travel”.');

  await search(page).fill('plane');
  await expect(tiles(page)).toHaveCount(1);
  await expect(tiles(page)).toHaveAttribute('aria-label', 'paper-plane');
  await tiles(page).click();
  await expect(pictures(page)).toHaveCount(1);
  const placed = await canvas(page).evaluate((el: DevellaCanvas) => {
    const doc = el.editor?.getDocument();
    const image = doc?.elements[0] as { assetId: string; tint?: string } | undefined;
    return { tint: image?.tint, source: doc?.assets[image?.assetId ?? '']?.source };
  });
  expect(placed).toEqual({
    tint: 'auto',
    source: { pack: 'my-travel', icon: 'paper-plane', version: '', license: '' },
  });

  await openLibrary(page);
  await expect(panel(page).locator('.devella-library-pack')).toContainText('Travel · 3 icons');
  await search(page).fill('flag');
  await expect(tiles(page)).toHaveCount(1);
});

test('a ZIP picked with the button; rename, and remove after asking', async ({ page }) => {
  await openLibrary(page);
  const zip = writeZip(
    Object.entries(FILES).map(([name, text]) => ({
      name: `kit/${name}`,
      data: new TextEncoder().encode(text),
    })),
  );
  const chooser = page.waitForEvent('filechooser');
  await panel(page).getByRole('button', { name: 'Add SVG files or ZIP' }).click();
  await (await chooser).setFiles({
    name: 'Brand kit.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(zip),
  });
  await expect(panel(page).getByRole('textbox', { name: 'Pack name' })).toHaveValue('Brand kit');
  await panel(page).getByRole('button', { name: 'Create pack' }).click();
  await expect(panel(page)).toContainText('Added 3 icons to “Brand kit”.');
  const row = panel(page).locator('.devella-library-pack');

  await row.getByRole('button', { name: 'Rename Brand kit' }).click();
  await row.getByRole('textbox', { name: 'Rename Brand kit' }).fill('Logos of ours');
  await row.getByRole('button', { name: 'Save' }).click();
  await expect(row).toContainText('Logos of ours · 3 icons');

  await row.getByRole('button', { name: 'Remove Logos of ours' }).click();
  await expect(row).toContainText('Remove “Logos of ours”?');
  await row.getByRole('button', { name: 'Cancel' }).click();
  await expect(row).toContainText('Logos of ours · 3 icons');
  await row.getByRole('button', { name: 'Remove Logos of ours' }).click();
  await row.getByRole('button', { name: 'Remove Logos of ours' }).click();
  await expect(row).toHaveCount(0);

  // Gone from IndexedDB too.
  await openLibrary(page);
  await expect(panel(page).locator('.devella-library-pack')).toHaveCount(0);
});

test('files that are not SVGs are said, and make no pack', async ({ page }) => {
  await openLibrary(page);
  await drop(page, { 'broken.svg': 'not an svg' });
  await panel(page).getByRole('button', { name: 'Create pack' }).click();
  await expect(panel(page)).toContainText('No SVG icons were found');
  await expect(panel(page)).toContainText('1 file left out: not an SVG that can be shown.');
  await expect(panel(page).locator('.devella-library-pack')).toHaveCount(0);
});
