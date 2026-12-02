import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { WATERMARK_HREF } from '../packages/core/src/watermark';
import type { DevellaCanvas } from '../packages/web/src/element';

const example = JSON.parse(
  readFileSync(new URL('../packages/core/test/fixtures/example-v2.json', import.meta.url), 'utf8'),
);

const canvas = (page: Page) => page.locator('devella-canvas');
// The host element sits in the canvas's open shadow root; its own shadow root is closed.
const watermark = (page: Page) => canvas(page).locator('[data-devella-watermark]');

const MARGIN = 16;

// The watermark must be visible, in the bottom-right corner, on top of the canvas.
async function expectInCorner(page: Page) {
  await expect(watermark(page)).toHaveCount(1);
  await expect(watermark(page)).toBeVisible();
  const [host, box] = await Promise.all([
    canvas(page).boundingBox(),
    watermark(page).boundingBox(),
  ]);
  if (!host || !box) throw new Error('no bounding box');
  expect(box.width).toBeGreaterThan(40);
  expect(box.height).toBeGreaterThan(12);
  expect(host.x + host.width - (box.x + box.width)).toBeCloseTo(MARGIN, 0);
  expect(host.y + host.height - (box.y + box.height)).toBeCloseTo(MARGIN, 0);

  const look = await watermark(page).evaluate((el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    // What a click in the middle of the watermark hits (closed shadow content retargets to el).
    const hit = (el.getRootNode() as ShadowRoot).elementFromPoint(
      r.x + r.width / 2,
      r.y + r.height / 2,
    );
    return {
      display: s.display,
      visibility: s.visibility,
      opacity: s.opacity,
      transform: s.transform,
      onTop: hit === el,
    };
  });
  expect(look).toEqual({
    display: 'block',
    visibility: 'visible',
    opacity: '1',
    transform: 'none',
    onTop: true,
  });
  return box;
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(canvas(page).locator('svg.devella-canvas')).toHaveCount(1);
});

test('the watermark is in the bottom-right corner and opens the Devella site', async ({
  page,
  context,
}) => {
  const box = await expectInCorner(page);
  await expect(watermark(page)).toHaveAttribute('data-tone', 'light');

  await context.route(`${WATERMARK_HREF}**`, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Devella</title>' }),
  );
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    page.mouse.click(box.x + box.width / 2, box.y + box.height / 2),
  ]);
  expect(popup.url()).toBe(WATERMARK_HREF);
});

test('it blocks no canvas input outside its own box', async ({ page }) => {
  const box = await expectInCorner(page);
  const hits = await canvas(page).evaluate(
    (el, b) => {
      const root = el.shadowRoot as ShadowRoot;
      const at = (x: number, y: number) => root.elementFromPoint(x, y)?.tagName.toLowerCase();
      return [
        at(b.x - 4, b.y + b.height / 2),
        at(b.x + b.width / 2, b.y - 4),
        at(b.x + b.width + 4, b.y + b.height + 4),
      ];
    },
    { x: box.x, y: box.y, width: box.width, height: box.height },
  );
  expect(hits).toEqual(['svg', 'svg', 'svg']);
});

test('it stays put while the canvas pans and zooms', async ({ page }) => {
  const before = await expectInCorner(page);
  for (const viewport of [
    { x: -800, y: 420, zoom: 3 },
    { x: 1200, y: -600, zoom: 0.25 },
  ]) {
    await canvas(page).evaluate(
      (el: DevellaCanvas, doc) => {
        el.load(doc);
      },
      { ...example, viewport },
    );
    await expect(canvas(page).locator('[data-layer="world"]')).toHaveAttribute(
      'transform',
      `translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom})`,
    );
    expect(await expectInCorner(page)).toEqual(before);
  }
});

test('it switches to light ink on a dark canvas colour', async ({ page }) => {
  await canvas(page).evaluate((el: DevellaCanvas, doc) => {
    el.load({ ...doc, canvas: { ...doc.canvas, color: '#1b1926' } });
  }, example);
  await expect(watermark(page)).toHaveAttribute('data-tone', 'dark');
  await expectInCorner(page);

  await canvas(page).evaluate((el: DevellaCanvas, doc) => {
    el.load({ ...doc, canvas: { ...doc.canvas, color: '#fffdf9' } });
  }, example);
  await expect(watermark(page)).toHaveAttribute('data-tone', 'light');
});

test('it follows a dark theme behind a canvas without its own colour', async ({ page }) => {
  await page.addStyleTag({
    content: '@media (prefers-color-scheme: dark) { devella-canvas { background: #1b1926; } }',
  });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(watermark(page)).toHaveAttribute('data-tone', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(watermark(page)).toHaveAttribute('data-tone', 'light');
});

test('host CSS cannot hide, move or fade it', async ({ page }) => {
  const before = await expectInCorner(page);
  // Rules from the page and from inside the canvas's open shadow root (where core used directly
  // would see host CSS), plus an inline style.
  const hide = `
    display: none !important; visibility: hidden !important; opacity: 0 !important;
    transform: scale(0) !important; position: static !important; clip-path: inset(50%) !important;
    width: 0 !important; height: 0 !important; overflow: hidden !important; color: transparent !important;
    font-size: 0 !important; right: auto !important; left: 0 !important; top: 0 !important;`;
  await page.addStyleTag({ content: `devella-canvas * { ${hide} }` });
  await canvas(page).evaluate((el, css) => {
    const style = document.createElement('style');
    style.textContent = `@layer x { [data-devella-watermark] { ${css} } } [data-devella-watermark], [data-devella-watermark] * { ${css} }`;
    el.shadowRoot?.append(style);
    const host = el.shadowRoot?.querySelector<HTMLElement>('[data-devella-watermark]');
    host?.style.setProperty('display', 'none', 'important');
    host?.style.setProperty('opacity', '0', 'important');
    host?.setAttribute('hidden', '');
  }, hide);
  expect(await expectInCorner(page)).toEqual(before);
});

test('it comes back if a script removes it', async ({ page }) => {
  await canvas(page).evaluate((el) => {
    el.shadowRoot?.querySelector('[data-devella-watermark]')?.remove();
  });
  await expectInCorner(page);
});
