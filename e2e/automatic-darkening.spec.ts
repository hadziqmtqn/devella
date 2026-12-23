import { readFileSync } from 'node:fs';
import { type CDPSession, expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// Browsers that darken pages by themselves (#282): WebViews on Android phones with a forced dark
// mode, Chrome with its automatic dark theme on. The editor has a dark theme of its own and picks
// its ink for the paper, so nothing in it may change: not the watermark, not text being typed.

const example = JSON.parse(
  readFileSync(new URL('../packages/core/test/fixtures/example-v2.json', import.meta.url), 'utf8'),
);

const canvas = (page: Page) => page.locator('devella-canvas');
const typing = (page: Page) => canvas(page).locator('[data-devella-text-editor]:not([hidden])');

// White paper from a little inside the top-left to past the bottom-right corner: the watermark and
// the text are on paper, the page's name is on the desk.
const doc = {
  ...example,
  layout: { mode: 'free', notebookGap: 48 },
  canvas: { ...example.canvas, color: null },
  elements: [],
  sheets: [
    {
      id: 'page',
      name: 'Page name',
      x: 0,
      y: 0,
      width: 1400,
      height: 1000,
      paper: { color: '#ffffff', template: 'blank', spacing: 24, lineColor: '#d9d7e6' },
      order: 0,
    },
  ],
  viewport: { x: 80, y: 110, zoom: 1 },
};

async function open(page: Page, theme: 'light' | 'dark') {
  // As on such a phone: the system is dark, whatever theme the editor has.
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(canvas(page).locator('svg.devella-canvas')).toHaveCount(1);
  await canvas(page).evaluate(
    (el: DevellaCanvas, { doc, theme }) => {
      // Without the frame around the block: its edge lands between pixels, a little differently from
      // one drawing to the next.
      const style = document.createElement('style');
      style.textContent = '[data-layer=overlay]{display:none!important}';
      el.shadowRoot?.append(style);
      el.theme = theme;
      el.load(doc);
    },
    { doc, theme },
  );
  await expect(canvas(page).locator('svg.devella-canvas')).toHaveAttribute('data-theme', theme);
}

async function look(page: Page, cdp: CDPSession, darkening: boolean): Promise<Buffer> {
  await cdp.send('Emulation.setAutoDarkModeOverride', { enabled: darkening });
  // Drawn again in the new mode before the picture is taken.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  return canvas(page).screenshot({ animations: 'disabled' });
}

for (const theme of ['light', 'dark'] as const) {
  test(`automatic darkening changes nothing in the ${theme} theme`, async ({
    page,
    browserName,
  }, testInfo) => {
    test.skip(browserName !== 'chromium', 'only Blink darkens pages by itself');
    await open(page, theme);
    await canvas(page).locator('[data-tool="text"]').first().click();
    await page.mouse.click(400, 300);
    await page.keyboard.type('Text being typed');
    await expect(typing(page)).toHaveCount(1);
    await page.mouse.move(600, 600);
    // The top bar catches up with the loaded document a moment after the typing.
    await expect(canvas(page).getByText(example.title)).toBeVisible();
    await expect(canvas(page).locator('.devella-read-open')).toBeEnabled();

    const cdp = await page.context().newCDPSession(page);
    const without = await look(page, cdp, false);
    const darkened = await look(page, cdp, true);
    await testInfo.attach('without', { body: without, contentType: 'image/png' });
    await testInfo.attach('darkened', { body: darkened, contentType: 'image/png' });
    expect(darkened.equals(without), 'the two attached pictures are the same').toBe(true);
  });
}

test('native controls still follow the theme', async ({ page }) => {
  const scheme = () =>
    canvas(page)
      .locator('.devella-ui')
      .first()
      .evaluate((el) => getComputedStyle(el).colorScheme);
  await open(page, 'light');
  expect(await scheme()).toContain('light');
  await open(page, 'dark');
  expect(await scheme()).toContain('dark');
});
