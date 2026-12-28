// Reading mode fits its page in the room the insets leave (#325): a host's bar, the safe areas and
// the reading bar, raised above the watermark or not, all end where the page does not reach.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

type Insets = { top?: number; right?: number; bottom?: number; left?: number; safeArea?: boolean };
type Ui = DevellaCanvas['ui'];

const canvas = (page: Page) => page.locator('devella-canvas');
const PAGE = { width: 794, height: 1123 };

const sheet = (id: string, name: string, order: number) => ({
  id,
  name,
  x: order * 900,
  y: 0,
  ...PAGE,
  paper: { color: '#fffdf9', template: 'blank', spacing: 24, lineColor: '#e2e5ee' },
  order,
});
const notebook = {
  schemaVersion: 2,
  id: 'doc_reading_insets',
  title: 'Reading',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 40, y: 40, zoom: 0.5 },
  canvas: { color: null, template: 'blank' },
  sheets: [sheet('p1', 'Intro', 0), sheet('p2', 'A page with a name too long for the bar', 1)],
  elements: [],
  assets: {},
};

async function open(
  page: Page,
  [width, height]: readonly [number, number],
  { insets, ui, toolbar = true }: { insets?: Insets; ui?: Ui; toolbar?: boolean } = {},
) {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await expect(canvas(page).locator('[data-devella-watermark]')).toBeVisible();
  // The watermark's font may land late and widen it.
  await page.evaluate(() => document.fonts.ready);
  await canvas(page).evaluate(
    (el: DevellaCanvas, [doc, options, tools]) => {
      if (options || !tools) {
        // `ui` and `toolbar` are read when the element joins the page.
        const parent = el.parentNode;
        el.remove();
        el.ui = options;
        el.toolbar = tools;
        parent?.append(el);
      }
      el.document = doc;
    },
    [notebook, ui, toolbar] as const,
  );
  if (insets) await setInsets(page, insets);
}

const setInsets = (page: Page, insets: Insets) =>
  canvas(page).evaluate((el: DevellaCanvas, value) => el.editor?.setUiInsets(value), insets);

/**
 * Where the page being read, the bar and its lift are, px from the editor's corner. `enter` starts
 * reading first, in the same task: what is measured is what the first frame draws.
 */
const measure = (page: Page, enter?: 'enter') =>
  canvas(page).evaluate((el: DevellaCanvas, start) => {
    const { editor } = el;
    if (!editor) throw new Error('no editor');
    if (start) editor.enterReadingMode('p1');
    const { sheets, viewport } = editor.getDocument();
    const read = sheets.find((s) => s.id === editor.getReadingPage()?.id) ?? sheets[0];
    if (!read) throw new Error('no page');
    const bar = el.shadowRoot?.querySelector<HTMLElement>('.devella-read');
    const box = bar?.getBoundingClientRect();
    const left = viewport.x + read.x * viewport.zoom;
    const top = viewport.y + read.y * viewport.zoom;
    return {
      left,
      top,
      right: left + read.width * viewport.zoom,
      bottom: top + read.height * viewport.zoom,
      zoom: viewport.zoom,
      bar: box?.width ? { left: box.left, right: box.right, top: box.top } : null,
      lifted: bar?.hasAttribute('data-lifted') ?? false,
    };
  }, enter);

const settled = async (page: Page) => {
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  return measure(page);
};

// The issue's sizes, then those where the bar's place and the editor's width do not go together: a
// side inset brings the bar up in a wide editor, and at 600 px it stays down.
const cases: {
  size: readonly [number, number];
  insets: Insets;
  lifted: boolean;
}[] = [
  { size: [1280, 800], insets: {}, lifted: false },
  { size: [1280, 800], insets: { bottom: 60 }, lifted: false },
  { size: [844, 390], insets: { bottom: 60 }, lifted: false },
  { size: [430, 500], insets: {}, lifted: true },
  { size: [430, 500], insets: { bottom: 60 }, lifted: true },
  { size: [740, 800], insets: { right: 100 }, lifted: true },
  { size: [600, 500], insets: {}, lifted: false },
  { size: [600, 500], insets: { bottom: 60 }, lifted: false },
];
for (const { size, insets, lifted } of cases) {
  const name = `${size.join(' × ')} px, insets ${JSON.stringify(insets)}`;
  test(`${name}: the page ends 18 px above the bar`, async ({ page }) => {
    await open(page, size, { insets });
    const first = await measure(page, 'enter');
    expect(first.lifted).toBe(lifted);
    // The height decides at these sizes. The bar is 47 or 48 px high, as its hairline is drawn.
    const gap = (first.bar?.top ?? 0) - first.bottom;
    expect(gap).toBeGreaterThanOrEqual(17);
    expect(gap).toBeLessThanOrEqual(20);
    expect(first.bottom).toBeCloseTo(size[1] - (insets.bottom ?? 0) - (lifted ? 112 : 84), 0);
    expect(first.top).toBeCloseTo(28, 1);
    // Nothing moves once the observers have had their turn.
    const later = await settled(page);
    expect(later).toEqual(first);

    // The same with the widest bar.
    await canvas(page).locator('.devella-read').getByRole('button', { name: 'Next page' }).click();
    const next = await settled(page);
    expect(next.lifted).toBe(lifted);
    expect(next.bottom).toBeCloseTo(first.bottom, 1);
    expect(next.bottom).toBeLessThan(next.bar?.top ?? 0);
  });
}

test('without insets, from 700 px wide, the page is shown as it was before the insets counted', async ({
  page,
}) => {
  await open(page, [1280, 800]);
  const fit = await measure(page, 'enter');
  const zoom = (800 - 28 - 84) / PAGE.height;
  expect(fit.zoom).toBeCloseTo(zoom, 6);
  expect(fit.top).toBeCloseTo(28, 3);
  expect(fit.left).toBeCloseTo((1280 - PAGE.width * zoom) / 2, 3);
});

test('at every edge the page keeps to the room left, centred as the bar is', async ({ page }) => {
  await open(page, [1280, 800], { insets: { top: 30, right: 100, bottom: 50, left: 300 } });
  const fit = await measure(page, 'enter');
  expect(fit.top).toBeCloseTo(58, 1);
  expect(fit.bottom).toBeCloseTo(800 - 50 - 84, 1);
  expect((fit.left + fit.right) / 2).toBeCloseTo((300 + 1180) / 2, 1);
  expect(((fit.bar?.left ?? 0) + (fit.bar?.right ?? 0)) / 2).toBeCloseTo(740, 0);

  // Where the width decides, the side insets make the page smaller.
  await page.setViewportSize({ width: 900, height: 1200 });
  await expect.poll(async () => (await measure(page)).left).toBeCloseTo(316, 1);
  expect((await measure(page)).right).toBeCloseTo(900 - 100 - 16, 1);
});

test('the page is fitted again when the insets change while reading', async ({ page }) => {
  await open(page, [430, 500]);
  const before = await measure(page, 'enter');
  await setInsets(page, { bottom: 60 });
  expect((await measure(page)).bottom).toBeCloseTo(before.bottom - 60, 1);
  await setInsets(page, { top: 40 });
  const top = await measure(page);
  expect(top.top).toBeCloseTo(68, 1);
  expect(top.bottom).toBeCloseTo(before.bottom, 1);
  await setInsets(page, {});
  expect(await measure(page)).toEqual(before);

  // The bar goes up with a right inset and down again without it: so does the page's end.
  await page.setViewportSize({ width: 740, height: 800 });
  await expect.poll(async () => (await measure(page)).bottom).toBeCloseTo(800 - 84, 1);
  await setInsets(page, { right: 100 });
  expect(await measure(page)).toMatchObject({ lifted: true });
  expect((await measure(page)).bottom).toBeCloseTo(800 - 112, 1);
  await setInsets(page, {});
  expect((await measure(page)).bottom).toBeCloseTo(800 - 84, 1);
});

test('leaving on another page keeps it where it was shown', async ({ page }) => {
  await open(page, [430, 500], { insets: { bottom: 60, left: 20 } });
  await measure(page, 'enter');
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setReadingPage('p2'));
  const viewport = () =>
    canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getDocument().viewport);
  const shown = await viewport();
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.exitReadingMode());
  await settled(page);
  expect(await viewport()).toEqual(shown);
});

for (const [name, options] of [
  ['the reading bar', { ui: { reading: false } }],
  ['the built-in UI', { toolbar: false }],
] as const) {
  test(`without ${name} the insets count, and no room is kept for a raised bar`, async ({
    page,
  }) => {
    await open(page, [390, 420], options);
    expect((await measure(page, 'enter')).bottom).toBeCloseTo(420 - 84, 1);
    await setInsets(page, { bottom: 60 });
    const fit = await measure(page);
    expect(fit.bar).toBeNull();
    expect(fit.bottom).toBeCloseTo(420 - 60 - 84, 1);
  });
}

// Only Chromium can pretend to have system bars. The values are what a phone's gesture bar gives.
for (const toolbar of [true, false]) {
  test(`safe areas count, also when they change while reading (toolbar: ${toolbar})`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'safe areas can only be emulated in Chromium');
    await open(page, [430, 500], { toolbar });
    const before = await measure(page, 'enter');
    const cdp = await page.context().newCDPSession(page);
    const safeAreas = (insets: Insets) =>
      cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });

    await safeAreas({ top: 47, bottom: 34 });
    await expect.poll(async () => (await measure(page)).bottom).toBeCloseTo(before.bottom - 34, 1);
    expect((await measure(page)).top).toBeCloseTo(before.top + 47, 1);

    // A phone turned from one landscape side to the other: the cutout swaps sides, and nothing
    // changes size.
    const middle = async () => {
      const { left, right } = await measure(page);
      return (left + right) / 2;
    };
    await safeAreas({ top: 47, bottom: 34, left: 40, right: 0 });
    await expect.poll(middle).toBeCloseTo(235, 1);
    await safeAreas({ top: 47, bottom: 34, left: 0, right: 40 });
    await expect.poll(middle).toBeCloseTo(195, 1);
    // The same from the bottom to the top.
    await safeAreas({ top: 34, bottom: 47, left: 0, right: 40 });
    await expect.poll(async () => (await measure(page)).top).toBeCloseTo(before.top + 34, 1);
    await safeAreas({ top: 47, bottom: 34 });
    await expect.poll(middle).toBeCloseTo(215, 1);

    // They are added to a host's insets, unless turned off.
    await setInsets(page, { bottom: 30 });
    expect((await measure(page)).bottom).toBeCloseTo(before.bottom - 64, 1);
    await setInsets(page, { bottom: 30, safeArea: false });
    expect((await measure(page)).bottom).toBeCloseTo(before.bottom - 30, 1);
    expect((await measure(page)).top).toBeCloseTo(before.top, 1);
  });
}
