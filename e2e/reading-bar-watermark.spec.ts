// Reading mode's bar keeps clear of the watermark (#292). In a narrow editor the two share the
// bottom row and the watermark lay over Done, so a tap there opened its link. The watermark may not
// move, so the bar rises above it, as the zoom bar does (zoom-bar-watermark.spec.ts).

import { expect, type Locator, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const bar = (page: Page) => canvas(page).locator('.devella-read');
const done = (page: Page) => bar(page).getByRole('button', { name: 'Done' });
const watermark = (page: Page) => canvas(page).locator('[data-devella-watermark]');

async function boxOf(target: Locator) {
  const box = await target.boundingBox();
  if (!box) throw new Error('not shown');
  return { ...box, right: box.x + box.width, bottom: box.y + box.height };
}
// Room between `target` and the bottom of the window, which the editor fills.
async function gapBelow(page: Page, target: Locator) {
  const { height } = page.viewportSize() as { height: number };
  return Math.round(height - (await boxOf(target)).bottom);
}

const sheet = (id: string, name: string, order: number) => ({
  id,
  name,
  x: order * 900,
  y: 0,
  width: 794,
  height: 1123,
  paper: { color: '#fffdf9', template: 'blank', spacing: 24, lineColor: '#e2e5ee' },
  order,
});
const notebook = {
  schemaVersion: 2,
  id: 'doc_reading_bar',
  title: 'Reading',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 40, y: 40, zoom: 0.5 },
  canvas: { color: null, template: 'blank' },
  sheets: [sheet('p1', 'Intro', 0), sheet('p2', 'A page with a name too long for the bar', 1)],
  elements: [],
  assets: {},
};

async function open(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await expect(watermark(page)).toBeVisible();
  await canvas(page).evaluate((el: DevellaCanvas, doc) => {
    el.document = doc;
  }, notebook);
  // The watermark's font may land late and widen it.
  await page.evaluate(() => document.fonts.ready);
}
const read = async (page: Page) => {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.enterReadingMode());
  await expect(bar(page)).toBeVisible();
};

// The bar is wholly above the watermark, which stays 16 px in from the corner and `inset` up.
async function expectClear(page: Page, inset = 0) {
  await expect
    .poll(async () => (await boxOf(watermark(page))).y - (await boxOf(bar(page))).bottom)
    .toBeGreaterThanOrEqual(4);
  const mark = await boxOf(watermark(page));
  expect((page.viewportSize()?.width ?? 0) - mark.right).toBeCloseTo(16, 0);
  expect(await gapBelow(page, watermark(page))).toBe(16 + inset);
}

// What a press gets at each point of Done, its rounded corners left out.
const missedOnDone = (page: Page) =>
  done(page).evaluate((el) => {
    const { left, top, right, bottom } = el.getBoundingClientRect();
    const missed: string[] = [];
    for (let x = left + 4; x <= right - 4; x += 2) {
      for (let y = top + 4; y <= bottom - 4; y += 2) {
        const hit = (el.getRootNode() as ShadowRoot).elementFromPoint(x, y);
        if (hit !== el) missed.push(`${x - left},${y - top}`);
      }
    }
    return missed;
  });

// The issue's sizes: phones, and a tablet's split view.
for (const [width, height] of [
  [360, 800],
  [390, 844],
  [430, 932],
  [520, 800],
] as const) {
  test(`${width} px: the bar rises above the watermark and all of Done closes it`, async ({
    page,
  }) => {
    await open(page, width, height);
    await read(page);
    await expectClear(page);
    expect(await missedOnDone(page)).toEqual([]);

    // On the page with the widest bar too.
    await bar(page).getByRole('button', { name: 'Next page' }).click();
    await expect(bar(page).locator('.devella-read-position')).toHaveText('2 / 2');
    await expectClear(page);
    expect(await missedOnDone(page)).toEqual([]);

    // The corner the watermark lay over.
    const b = await boxOf(done(page));
    await page.mouse.click(b.right - 5, b.bottom - 5);
    await expect(bar(page)).toBeHidden();
    await expect(canvas(page).locator('.devella-zoom')).toBeVisible();
  });
}

// Sizes where the page's height decides how large it is shown, so it ends where its room does.
for (const [width, height] of [
  [360, 420],
  [430, 500],
  [520, 800],
] as const) {
  test(`${width} × ${height} px: the page ends above the raised bar`, async ({ page }) => {
    await open(page, width, height);
    await read(page);
    await expectClear(page);
    const pageBottom = await canvas(page).evaluate((el: DevellaCanvas) => {
      const doc = el.editor?.getDocument();
      return doc ? doc.viewport.y + (doc.sheets[0]?.height ?? 0) * doc.viewport.zoom : 0;
    });
    expect(pageBottom).toBeGreaterThan(height / 2);
    expect(pageBottom).toBeLessThan((await boxOf(bar(page))).y);
  });
}

// A host's bar at the right brings the watermark within reach of the bar with a long page name,
// but not with a short one.
test('the bar stays at one height as pages with short and long names turn', async ({ page }) => {
  await open(page, 680, 800);
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setUiInsets({ right: 60 }));
  await read(page);
  const name = bar(page).locator('.devella-read-name');
  const short = await boxOf(bar(page));
  await expect(bar(page)).toHaveAttribute('data-lifted', '');

  await bar(page).getByRole('button', { name: 'Next page' }).click();
  await expect(name).toHaveText('A page with a name too long for the bar');
  await expect.poll(async () => (await boxOf(bar(page))).width).toBeGreaterThan(short.width + 20);
  expect((await boxOf(bar(page))).y).toBeCloseTo(short.y, 0);

  await bar(page).getByRole('button', { name: 'Previous page' }).click();
  await expect(name).toHaveText('Intro');
  await expect.poll(async () => (await boxOf(bar(page))).width).toBeCloseTo(short.width, 0);
  expect((await boxOf(bar(page))).y).toBeCloseTo(short.y, 0);
});

test('above a host’s bar it keeps clear too, also when the inset comes while reading', async ({
  page,
}) => {
  await open(page, 390, 844);
  await read(page);
  await expectClear(page);
  const before = await gapBelow(page, bar(page));
  const setInsets = (bottom: number) =>
    canvas(page).evaluate((el: DevellaCanvas, b) => el.editor?.setUiInsets({ bottom: b }), bottom);

  await setInsets(60);
  await expect.poll(() => gapBelow(page, bar(page))).toBe(before + 60);
  await expectClear(page, 60);
  expect(await missedOnDone(page)).toEqual([]);

  await setInsets(0);
  await expect.poll(() => gapBelow(page, bar(page))).toBe(before);
  await expectClear(page);
});

test('without the zoom bar it keeps clear too', async ({ page }) => {
  await open(page, 390, 844);
  await canvas(page).evaluate((el: DevellaCanvas) => {
    // `ui` is read when the element joins the page.
    const parent = el.parentNode;
    el.remove();
    el.ui = { zoom: false };
    parent?.append(el);
  });
  await canvas(page).evaluate((el: DevellaCanvas, doc) => {
    el.document = doc;
  }, notebook);
  await read(page);
  await expectClear(page);
  expect(await missedOnDone(page)).toEqual([]);
});

test('a message shows above the raised bar, not over it', async ({ page }) => {
  await open(page, 390, 844);
  // A picture that cannot be read gives a message; it is still there when reading starts.
  await canvas(page)
    .locator('svg.devella-canvas')
    .evaluate((node) => {
      const data = new DataTransfer();
      data.items.add(new File(['not a picture'], 'photo.png', { type: 'image/png' }));
      for (const type of ['dragover', 'drop']) {
        const event = new Event(type, { bubbles: true, cancelable: true, composed: true });
        Object.assign(event, { clientX: 200, clientY: 300 });
        Object.defineProperty(event, 'dataTransfer', { value: data });
        node.dispatchEvent(event);
      }
    });
  const toast = canvas(page).locator('.devella-toast');
  await expect(toast).toBeVisible();
  await read(page);
  // Measured in one go, once it has slid in: the message goes by itself.
  const [messageBottom, barTop] = await toast.evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((animation) => animation.finished));
    const reading = el.parentElement?.querySelector('.devella-read');
    return [el.getBoundingClientRect().bottom, reading?.getBoundingClientRect().top ?? 0];
  });
  expect(messageBottom).toBeGreaterThan(0);
  expect(messageBottom).toBeLessThanOrEqual((barTop as number) + 0.5);
});

// At 600 px the longest name would reach the watermark, but the bar has no room to grow that wide.
for (const width of [600, 768, 1280]) {
  test(`${width} px: the bar stays 18 px from the bottom`, async ({ page }) => {
    await open(page, width, 800);
    await read(page);
    await expect(bar(page)).not.toHaveAttribute('data-lifted', '');
    expect(await gapBelow(page, bar(page))).toBe(18);
    expect((await boxOf(bar(page))).right).toBeLessThan((await boxOf(watermark(page))).x);
  });
}

test('in a wider window while reading, the bar goes back down, and up again', async ({ page }) => {
  await open(page, 390, 844);
  await read(page);
  await expectClear(page);
  await page.setViewportSize({ width: 844, height: 600 });
  await expect.poll(() => gapBelow(page, bar(page))).toBe(18);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectClear(page);
  // A phone turned to landscape: the bar goes to the side (reading-bar-side.spec.ts), not up.
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(bar(page)).toHaveAttribute('data-side', '');
  await expect(bar(page)).not.toHaveAttribute('data-lifted', '');
  await page.setViewportSize({ width: 390, height: 844 });
  await expectClear(page);
});
