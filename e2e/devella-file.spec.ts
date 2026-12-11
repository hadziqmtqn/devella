// `.devella` files (#39): a 10-page notebook with a cover, pictures, stickers and tape is saved
// from the canvas's context menu, opened in a fresh browser profile (its own IndexedDB, so the
// pictures can only come from the file), and every page exports exactly as it did before.

import { readFile } from 'node:fs/promises';
import { type Browser, expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');

const common = { rotation: 0, z: 0, locked: false };
const style = { font: 'Patrick Hand', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 };

// Ten pages to the right of an empty stretch of canvas (the context menu opens there); the first
// is a cover.
const sheets = Array.from({ length: 10 }, (_, i) => ({
  id: `p${i + 1}`,
  name: i === 0 ? 'Cover' : `Day ${i}`,
  x: 1200 + i * 900,
  y: 0,
  width: 794,
  height: 1123,
  paper:
    i === 0
      ? { color: '#fffdf9', template: 'cover', spacing: 24, lineColor: '#e2e5ee' }
      : { color: '#fffdf9', template: i % 2 ? 'lined' : 'grid', spacing: 28, lineColor: '#d8d4e8' },
  ...(i === 0 ? { cover: { color: '#2f4a3a', pattern: 'linen' } } : {}),
  order: i,
}));

const elements = sheets.slice(1).flatMap((sheet, i) => [
  {
    ...common,
    id: `t${i}`,
    type: 'text',
    parentId: sheet.id,
    x: 80,
    y: 90,
    text: `Day ${i + 1}: notes for the trip`,
    style,
    width: 500,
    autoWidth: false,
  },
  {
    ...common,
    id: `s${i}`,
    type: 'sticker',
    name: ['star', 'heart', 'sun', 'coffee'][i % 4],
    parentId: sheet.id,
    x: 600,
    y: 60,
    width: 100,
    height: 100,
  },
  {
    ...common,
    id: `w${i}`,
    type: 'tape',
    parentId: sheet.id,
    x: 80,
    y: 300,
    color: '#f4b6c6',
    size: 26,
    pattern: i % 2 ? 'stripes' : 'dots',
    seed: 1000 + i * 37,
    points: [
      [0, 0],
      [240, -12],
    ],
  },
]);

const notebook = {
  schemaVersion: 2,
  id: 'doc_trip',
  title: 'Trip notes',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 0.4 },
  canvas: { color: null, template: 'blank' },
  sheets,
  elements,
  assets: {},
};

async function open(browser: Browser) {
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  return { context, page };
}

// Every page exported as a standalone SVG: pictures and fonts are embedded in it.
const pagesOf = (page: Page) =>
  canvas(page).evaluate(
    async (el: DevellaCanvas, ids) => {
      const editor = el.editor;
      if (!editor) throw new Error('no editor');
      // Text is measured again once the fonts load: export after that, in both profiles.
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const out: string[] = [];
      for (const sheet of ids) {
        out.push(...(await editor.exportSvg({ scope: 'page', sheet })));
      }
      return out;
    },
    sheets.map((s) => s.id),
  );

// Where two exports part, with embedded files shortened: null when they are the same.
function firstDifference(a: string, b: string): string | null {
  const short = (svg: string) =>
    svg.replace(/base64,[A-Za-z0-9+/=]{40,}/g, (m) => `base64,…${m.length}`);
  const [x, y] = [short(a), short(b)];
  if (x === y) return null;
  let i = 0;
  while (x[i] === y[i]) i += 1;
  return `at ${i}: got …${x.slice(i - 80, i + 120)}… expected …${y.slice(i - 80, i + 120)}…`;
}

const notFile = { name: 'notes.devella', mimeType: 'application/zip', buffer: Buffer.from('x') };

const confirm = (page: Page, title: string) =>
  canvas(page).getByRole('alertdialog', { name: title });

async function pickArchive(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  const chooser = page.waitForEvent('filechooser');
  await contextMenu(page, 'Open .devella file…');
  await (await chooser).setFiles(file);
}

async function contextMenu(page: Page, item: string) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.click(box.x + 120, box.y + 300, { button: 'right' });
  await canvas(page).getByRole('menuitem', { name: item }).click();
}

test('a 10-page notebook with pictures opens in a fresh profile, every page the same', async ({
  browser,
}) => {
  test.slow();
  const first = await open(browser);
  await canvas(first.page).evaluate(async (el: DevellaCanvas, doc) => {
    el.document = doc as never;
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    // Two pictures, drawn here so they are real PNG files, on pages 2 and 5.
    const file = (color: string, name: string) =>
      new Promise<File>((resolve) => {
        const c = document.createElement('canvas');
        c.width = 300;
        c.height = 200;
        const ctx = c.getContext('2d') as CanvasRenderingContext2D;
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 300, 200);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(40, 40, 120, 60);
        c.toBlob((blob) => resolve(new File([blob as Blob], name, { type: 'image/png' })));
      });
    const at = (sheet: number) => ({ x: 1200 + sheet * 900 + 400, y: 700 });
    const a = await editor.insertImages([await file('#2f6fd6', 'lake.png')], { at: at(1) });
    const b = await editor.insertImages([await file('#e2557a', 'sunset.png')], { at: at(4) });
    if (a.ids.length !== 1 || b.ids.length !== 1) throw new Error('pictures not inserted');
  }, notebook);
  const before = await pagesOf(first.page);
  expect(before).toHaveLength(10);
  expect(before.filter((page) => page.includes('data:image/'))).toHaveLength(2);

  const download = first.page.waitForEvent('download');
  await contextMenu(first.page, 'Save as .devella file');
  const saved = await download;
  expect(saved.suggestedFilename()).toBe('trip-notes.devella');
  // Read before its profile closes: closing deletes the download.
  const buffer = await readFile(await saved.path());
  await first.context.close();

  // A fresh profile: nothing of the first one's IndexedDB. It has a page of its own, so it asks.
  const second = await open(browser);
  await canvas(second.page).evaluate((el: DevellaCanvas, doc) => {
    el.document = { ...doc, title: 'Other', sheets: doc.sheets.slice(0, 1), elements: [] } as never;
  }, notebook);
  await pickArchive(second.page, {
    name: 'trip-notes.devella',
    mimeType: 'application/zip',
    buffer,
  });
  await confirm(second.page, 'Open trip-notes.devella?')
    .getByRole('button', { name: 'Open' })
    .click();
  await expect(canvas(second.page).getByRole('status')).toHaveText('Opened trip-notes.devella');
  const opened = await canvas(second.page).evaluate((el: DevellaCanvas) => {
    const doc = el.editor?.getDocument();
    return {
      title: doc?.title,
      sheets: doc?.sheets.length,
      assets: Object.keys(doc?.assets ?? {}),
    };
  });
  expect(opened).toMatchObject({ title: 'Trip notes', sheets: 10 });
  expect(opened.assets).toHaveLength(2);

  const after = await pagesOf(second.page);
  for (const [i, page] of after.entries()) {
    expect(firstDifference(page, before[i] ?? ''), `page ${i + 1}`).toBeNull();
  }
  await second.context.close();
});

test('a file that is not a .devella says so and changes nothing', async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, doc) => {
    el.document = doc as never;
  }, notebook);
  await pickArchive(page, notFile);
  await confirm(page, 'Open notes.devella?').getByRole('button', { name: 'Open' }).click();
  await expect(canvas(page).getByRole('status')).toHaveText(
    'notes.devella is not a .devella file this version can open',
  );
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getDocument().title)).toBe(
    'Trip notes',
  );
});

test('opening over a document asks first; Cancel and Esc keep it', async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, doc) => {
    el.document = doc as never;
  }, notebook);
  await pickArchive(page, notFile);
  const dialog = confirm(page, 'Open notes.devella?');
  await expect(dialog).toContainText(
    "It replaces the document you have open. This can't be undone.",
  );
  // Cancel has focus: Enter does not replace the document.
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);

  await pickArchive(page, notFile);
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(canvas(page).getByRole('status')).toHaveCount(0);
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getDocument().title)).toBe(
    'Trip notes',
  );
});
