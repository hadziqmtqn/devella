import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
});

async function expectA5GridLandscape(page: Page, id: string) {
  const sheet = svg(page).locator(`[data-sheet="${id}"]`);
  await expect(sheet).toHaveCount(1);
  const box = await sheet.locator('rect.paper').boundingBox();
  expect(box?.width).toBeCloseTo(794, 0);
  expect(box?.height).toBeCloseTo(559, 0);
  const lines = sheet.locator('.paper-lines[data-template="grid"]');
  await expect(lines).toHaveCount(1);
  // Grid paper is a path, not a <pattern> (see paper.ts).
  await expect(lines.locator('path')).toHaveCount(1);
  await expect(sheet.locator('pattern')).toHaveCount(0);
}

// The playground's <devella-canvas> autosaves to IndexedDB, so a reload brings the page back.
test('add a page, change its size and template, reload', async ({ page }) => {
  const { id, saved } = await canvas(page).evaluate(async (el: DevellaCanvas) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    const written = new Promise<void>((resolve) => {
      el.addEventListener('devella-save', (e) => {
        if (e.detail.document.sheets[0]?.paper.template === 'grid') resolve();
      });
    });
    const id = editor.addSheet({ template: 'blank', size: 'A4' });
    editor.setSheetSize(id, { size: 'A5', orientation: 'landscape' });
    editor.setSheetPaper(id, { template: 'grid' });
    await written;
    return { id, saved: JSON.stringify(editor.getDocument()) };
  });
  await expectA5GridLandscape(page, id);

  await page.reload();
  await expect(svg(page)).toHaveCount(1);
  await expectA5GridLandscape(page, id);
  expect(await canvas(page).evaluate((el: DevellaCanvas) => JSON.stringify(el.document))).toBe(
    saved,
  );
  const sheet = await canvas(page).evaluate((el: DevellaCanvas) => el.document?.sheets[0]);
  expect(sheet).toMatchObject({ name: 'Page 1', size: 'a5', orientation: 'landscape' });
});

test('pages are drawn in their new order; undo puts them back', async ({ page }) => {
  const ids = await canvas(page).evaluate((el: DevellaCanvas) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    const ids = [editor.addSheet(), editor.addSheet(), editor.addSheet()];
    editor.reorderSheet(ids[2] as string, 0);
    return ids;
  });
  const drawnOrder = () =>
    svg(page)
      .locator('[data-layer="sheets"] > [data-sheet]')
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-sheet')));
  await expect.poll(drawnOrder).toEqual([ids[2], ids[0], ids[1]]);
  const first = await svg(page).locator(`[data-sheet="${ids[2]}"] rect.paper`).boundingBox();
  const second = await svg(page).locator(`[data-sheet="${ids[0]}"] rect.paper`).boundingBox();
  expect((second?.x ?? 0) - (first?.x ?? 0)).toBeCloseTo(794 + 90, 0);

  await canvas(page).evaluate((el: DevellaCanvas) => el.undo());
  await expect.poll(drawnOrder).toEqual(ids);
});

test('notebook layout stacks the pages', async ({ page }) => {
  const ids = await canvas(page).evaluate((el: DevellaCanvas) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    const ids = [editor.addSheet(), editor.addSheet()];
    editor.setLayoutMode('notebook');
    // At 100% the second page is below the screen, and culling leaves off-screen pages out of
    // the DOM; at 50% both are on screen.
    editor.setViewport({ x: 0, y: 0, zoom: 0.5 });
    return ids;
  });
  await expect(svg(page).locator(`[data-sheet="${ids[1]}"]`)).toHaveAttribute(
    'transform',
    'translate(0 1171)',
  );
  const top = await svg(page).locator(`[data-sheet="${ids[0]}"] rect.paper`).boundingBox();
  const below = await svg(page).locator(`[data-sheet="${ids[1]}"] rect.paper`).boundingBox();
  expect(below?.x).toBeCloseTo(top?.x ?? 0, 0);
  expect((below?.y ?? 0) - (top?.y ?? 0)).toBeCloseTo((1123 + 48) * 0.5, 0);
});

test('canvas background: lines, dots, colour, and back to the theme colour', async ({ page }) => {
  const desk = svg(page).locator('[data-layer="desk"]');
  await expect(desk).toHaveAttribute('data-template', 'grid');
  // On screen, grid lines are world-space paths in the world group (#118), not a <pattern>: a
  // minor and a major path for each of 9 column and 9 row bands (#137).
  const lines = svg(page).locator('[data-layer="world"] > [data-layer="desk-lines"]');
  await expect(lines.locator('path')).toHaveCount(36);
  await expect(desk.locator('pattern')).toHaveCount(0);
  const themeFill = await desk.locator('rect.desk').evaluate((r) => getComputedStyle(r).fill);
  expect(themeFill).toBe('rgb(239, 238, 245)');

  await canvas(page).evaluate((el: DevellaCanvas) =>
    el.editor?.setCanvas({ template: 'dot', color: '#2a2738' }),
  );
  await expect(desk).toHaveAttribute('data-template', 'dot');
  await expect(desk.locator('rect.desk')).toHaveAttribute('fill', '#2a2738');
  // Dots are a world-space pattern; a pan only moves the world group.
  await expect(lines.locator('pattern circle')).toHaveAttribute(
    'fill',
    'rgba(255, 255, 255, 0.18)',
  );
  const pattern = await lines.locator('pattern').elementHandle();
  const before = await pattern?.evaluate((p) => p.outerHTML);
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const doc = structuredClone(el.document);
    if (doc) el.document = { ...doc, viewport: { x: 30, y: 7, zoom: 1 } };
  });
  await expect(svg(page).locator('[data-layer="world"]')).toHaveAttribute(
    'transform',
    'translate(30 7) scale(1)',
  );
  expect(await pattern?.evaluate((p) => p.isConnected)).toBe(true);
  expect(await pattern?.evaluate((p) => p.outerHTML)).toBe(before);

  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setCanvas({ color: null }));
  await expect(desk.locator('rect.desk')).not.toHaveAttribute('fill', /.*/);
});

test('the watermark ink follows the canvas colour and the theme desk', async ({ page }) => {
  const watermark = canvas(page).locator('[data-devella-watermark]');
  await expect(watermark).toHaveAttribute('data-tone', 'light');

  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setCanvas({ color: '#2a2738' }));
  await expect(watermark).toHaveAttribute('data-tone', 'dark');
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setCanvas({ color: '#fdf6e7' }));
  await expect(watermark).toHaveAttribute('data-tone', 'light');

  // Back to the theme colour: a dark system theme darkens the desk, and the ink turns light.
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setCanvas({ color: null }));
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(watermark).toHaveAttribute('data-tone', 'dark');
  const deskFill = await svg(page)
    .locator('[data-layer="desk"] rect.desk')
    .evaluate((r) => getComputedStyle(r).fill);
  expect(deskFill).toBe('rgb(27, 25, 38)');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(watermark).toHaveAttribute('data-tone', 'light');
});
