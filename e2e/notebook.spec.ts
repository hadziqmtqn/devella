import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { type Case, canvas, type Doc, expectExportMatchesScreen } from './export-compare';

// Notebook templates, covers and paper grain (#33): each is chosen the way a user chooses it
// (the page's settings panel, the Pages panel's Add cover), and each exports as it shows on
// screen (the comparison of export-matches-screen.spec, in every engine).

const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const panel = (page: Page) => canvas(page).getByRole('complementary', { name: 'Settings' });
const inPanel = (page: Page, name: string) =>
  panel(page).getByRole('button', { name, exact: true });

const common = { rotation: 0, z: 0, locked: false };
const style = { font: 'Patrick Hand', fontSize: 22, color: 'auto', align: 'left', lineHeight: 1.3 };

// A5, so the comparison stays quick; Weekly also landscape (four columns).
const A5 = { width: 559, height: 794 };
const A5_WIDE = { width: 794, height: 559 };

const sheet = (id: string, paper: Doc, size = A5, extra: Doc = {}) => ({
  id,
  name: id,
  x: 0,
  y: 0,
  ...size,
  paper: { color: '#fffdf9', spacing: 32, lineColor: '#d6e0ef', ...paper },
  order: 0,
  ...extra,
});

const text = (id: string, parentId: string, x: number, y: number, value: string) => ({
  ...common,
  id,
  parentId,
  type: 'text',
  x,
  y,
  text: value,
  style: { ...style, ruled: 32 },
  width: 260,
  autoWidth: false,
});

const page = (name: string, paper: Doc, size = A5, extra: Doc = {}, title = 'Notebook'): Case => ({
  name,
  scope: 'page',
  sheet: 'p',
  doc: {
    title,
    canvas: { color: null, template: 'blank' },
    sheets: [sheet('p', paper, size, extra)],
    elements: paper.template === 'cover' ? [] : [text('t', 'p', 270, 140, 'Notes on the lines')],
  },
});

const CASES: Case[] = [
  page('Cornell', { template: 'cornell' }),
  page('Daily', { template: 'daily' }),
  page('Weekly, portrait', { template: 'weekly' }),
  page('Weekly, landscape', { template: 'weekly' }, A5_WIDE),
  page('a grainy Lined page', { template: 'lined', texture: 'grain', color: '#fdf6e7' }),
  // The screen's watermark follows the desk under the window's corner, an export's the page
  // under the frame's (export-matches-screen.spec): under the dark navy and forest covers the
  // dark theme makes both light.
  ...(['plain', 'linen', 'dots', 'stripes'] as const).map(
    (pattern, i): Case => ({
      ...page(
        `a ${pattern} cover`,
        { template: 'cover', ...(i === 3 ? { texture: 'grain' } : {}) },
        A5,
        { cover: { color: ['#2f4a6d', '#3d6b56', '#cf8296', '#c98f22'][i], pattern } },
        i === 2 ? 'A rather long notebook title' : 'Field notes',
      ),
      theme: i < 2 ? 'dark' : 'light',
    }),
  ),
];

for (const scale of [1, 2]) {
  test.describe(`at scale ${scale}`, () => {
    test.use({ deviceScaleFactor: scale });
    test.beforeEach(async ({ page }) => {
      await page.goto('/');
      await expect(svg(page)).toHaveCount(1);
    });

    for (const c of CASES) {
      test(`export matches the screen: ${c.name}`, async ({ page, browserName }, info) => {
        await expectExportMatchesScreen(page, c, scale, browserName, info);
      });
    }
  });
}

async function load(page: Page, doc: Doc) {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    editor.load({ ...structuredClone(editor.getDocument()), ...d });
    editor.focus();
  }, doc);
}

const firstSheet = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => {
    const doc = el.editor?.getDocument();
    return doc?.sheets.find((s) => s.order === 0);
  });

async function exportedPage(page: Page, id: string): Promise<string> {
  return canvas(page).evaluate(async (el: DevellaCanvas, sheet) => {
    const [file] = (await el.editor?.exportSvg({ scope: 'page', sheet, scale: 1 })) ?? [];
    return file as string;
  }, id);
}

test('templates and texture are chosen in the page settings; the export draws them', async ({
  page,
}) => {
  await load(page, {
    title: 'Week planner',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 0.6 },
    sheets: [{ ...sheet('p', { template: 'blank' }), x: 400, y: 60 }],
    elements: [],
  });
  const paper = svg(page).locator('[data-sheet="p"] rect.paper');
  await paper.click({ button: 'right', position: { x: 120, y: 200 } });
  await canvas(page).getByRole('menuitem', { name: 'Page settings', exact: true }).click();
  await expect(panel(page).getByRole('heading')).toHaveText('p');

  for (const [name, template] of [
    ['Cornell', 'cornell'],
    ['Daily', 'daily'],
    ['Weekly', 'weekly'],
  ] as const) {
    await inPanel(page, name).click();
    await expect.poll(async () => (await firstSheet(page))?.paper.template).toBe(template);
    await expect(svg(page).locator(`[data-sheet="p"] [data-template="${template}"]`)).toHaveCount(
      1,
    );
    expect(await exportedPage(page, 'p')).toContain(`data-template="${template}"`);
  }
  await expect(inPanel(page, 'Weekly')).toHaveAttribute('aria-pressed', 'true');

  await inPanel(page, 'Fine paper grain').click();
  await expect.poll(async () => (await firstSheet(page))?.paper.texture).toBe('grain');
  await expect(svg(page).locator('[data-sheet="p"] .paper-grain')).toHaveCount(1);
  expect(await exportedPage(page, 'p')).toContain('class="paper-grain"');
  await inPanel(page, 'Smooth paper').click();
  await expect(svg(page).locator('[data-sheet="p"] .paper-grain')).toHaveCount(0);
});

test('a cover shows the document title; its colour and pattern come from the panel', async ({
  page,
}) => {
  await load(page, {
    title: 'Field notes',
    layout: { mode: 'free', notebookGap: 48 },
    viewport: { x: 0, y: 0, zoom: 0.5 },
    sheets: [{ ...sheet('p', { template: 'lined' }), x: 700, y: 60 }],
    elements: [],
  });
  await canvas(page).locator('.devella-pages-toggle').click();
  await canvas(page).locator('.devella-pages').getByRole('button', { name: 'Add cover' }).click();
  const cover = await firstSheet(page);
  if (!cover) throw new Error('no cover');
  expect(cover.paper.template).toBe('cover');
  const title = svg(page).locator(`[data-sheet="${cover.id}"] [data-cover-title]`);
  await expect(title).toHaveText('Field notes');

  await page.keyboard.press('Escape');
  const plate = svg(page).locator(`[data-sheet="${cover.id}"] rect.paper`);
  await plate.click({ button: 'right', position: { x: 40, y: 40 } });
  await canvas(page).getByRole('menuitem', { name: 'Page settings', exact: true }).click();
  await inPanel(page, 'Terracotta').click();
  await inPanel(page, 'Stripes').click();
  await expect
    .poll(async () => (await firstSheet(page))?.cover)
    .toEqual({ color: '#b5563b', pattern: 'stripes' });
  const file = await exportedPage(page, cover.id);
  expect(file).toContain('fill="#b5563b"');
  expect(file).toContain('>Field notes</text>');
});
