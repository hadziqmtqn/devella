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
      // The canvas, or the desk drawn in it (#118).
      const at = (x: number, y: number) => {
        const hit = root.elementFromPoint(x, y);
        return hit?.closest('svg.devella-canvas') ? 'canvas' : hit?.tagName.toLowerCase();
      };
      return [
        at(b.x - 4, b.y + b.height / 2),
        at(b.x + b.width / 2, b.y - 4),
        at(b.x + b.width + 4, b.y + b.height + 4),
      ];
    },
    { x: box.x, y: box.y, width: box.width, height: box.height },
  );
  expect(hits).toEqual(['canvas', 'canvas', 'canvas']);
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

// WCAG contrast ratio between two "rgb(r, g, b)" colours, after the ink is laid over the surface
// at the link's opacity (what the eye sees).
function contrast(ink: string, surface: string, opacity: number): number {
  const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  const s = rgb(surface);
  const seen = rgb(ink).map((v, i) => v * opacity + (s[i] ?? 0) * (1 - opacity));
  const lum = (c: number[]) => {
    const [r = 0, g = 0, b = 0] = c.map((v) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [a, b] = [lum(seen), lum(s)].sort((x, y) => y - x) as [number, number];
  return (a + 0.05) / (b + 0.05);
}

test('it takes light ink over a dark page on a light desk, and dark ink again off it', async ({
  page,
}) => {
  // The link sits in a closed shadow root; for this test only, keep a handle on closed roots so
  // the ink's computed colour can be read.
  await page.addInitScript(() => {
    const attach = Element.prototype.attachShadow;
    const roots: ShadowRoot[] = [];
    (window as unknown as { __roots: ShadowRoot[] }).__roots = roots;
    Element.prototype.attachShadow = function (init) {
      const root = attach.call(this, init);
      roots.push(root);
      return root;
    };
  });
  await page.reload();
  await expect(canvas(page).locator('svg.devella-canvas')).toHaveCount(1);
  const host = await canvas(page).boundingBox();
  if (!host) throw new Error('no bounding box');

  const DARK_PAPER = '#1b1926';
  const desk = '#fffdf9';
  const doc = {
    ...example,
    layout: { mode: 'free', notebookGap: 48 },
    canvas: { ...example.canvas, color: desk },
    elements: [],
    sheets: [
      {
        id: 'dark',
        name: 'Dark',
        x: 0,
        y: 0,
        width: 400,
        height: 300,
        paper: { color: DARK_PAPER, template: 'blank', spacing: 24, lineColor: '#3a3542' },
        order: 0,
      },
    ],
    // The page's top-left 300 × 200 px in from the bottom-right: it covers the corner.
    viewport: { x: host.width - 300, y: host.height - 200, zoom: 1 },
  };
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.load(d);
  }, doc);

  const ink = () =>
    page.evaluate(() => {
      const roots = (window as unknown as { __roots: ShadowRoot[] }).__roots;
      const link = roots.map((r) => r.querySelector('a[data-tone]')).find(Boolean);
      if (!link) throw new Error('no watermark link');
      const s = getComputedStyle(link);
      return { color: s.color, opacity: Number(s.opacity) };
    });

  await expect(watermark(page)).toHaveAttribute('data-tone', 'dark');
  const onPaper = await ink();
  expect(contrast(onPaper.color, 'rgb(27, 25, 38)', onPaper.opacity)).toBeGreaterThan(3);
  await expectInCorner(page);

  // Pan the page away to the top-left: the desk is under the corner again.
  await canvas(page).evaluate((el: DevellaCanvas) => {
    el.editor?.setViewport({ x: 0, y: 0, zoom: 1 });
  });
  await expect(watermark(page)).toHaveAttribute('data-tone', 'light');
  const onDesk = await ink();
  expect(contrast(onDesk.color, 'rgb(255, 253, 249)', onDesk.opacity)).toBeGreaterThan(2.5);
  // And the ink differs from the one on the dark paper.
  expect(onDesk.color).not.toBe(onPaper.color);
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
