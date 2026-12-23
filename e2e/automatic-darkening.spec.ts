import { readFileSync } from 'node:fs';
import { type CDPSession, expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// Browsers that darken pages by themselves (#282): WebViews on Android phones with a forced dark
// mode, Chrome with its automatic dark theme on. The editor has a dark theme of its own and picks
// its ink for the paper, so nothing in it may change: not the watermark, not text being typed, not
// a small logo (Blink turns those light on the paper).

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

const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">' +
  '<circle cx="16" cy="16" r="13" fill="#111"/></svg>';
// Blue, or red where the scheme is dark.
const TWO_VERSIONS =
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80">' +
  '<style>rect{fill:#00f}@media (prefers-color-scheme:dark){rect{fill:#f00}}</style>' +
  '<rect width="80" height="80"/></svg>';

type Scheme = 'light' | 'dark';

// As on such a phone: the system is dark, whatever theme the editor has.
async function open(page: Page, theme: Scheme, system: Scheme = 'dark') {
  await page.emulateMedia({ colorScheme: system });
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

async function insert(page: Page, svg: string) {
  await canvas(page).evaluate(async (el: DevellaCanvas, svg) => {
    const file = new File([svg], 'picture.svg', { type: 'image/svg+xml' });
    await el.editor?.insertImages([file], { at: { x: 600, y: 200 } });
  }, svg);
  const picture = canvas(page).locator('svg.devella-canvas image');
  await expect(picture).toHaveCount(1);
  return picture;
}

async function look(page: Page, cdp: CDPSession, darkening: boolean) {
  await cdp.send('Emulation.setAutoDarkModeOverride', { enabled: darkening });
  // Drawn again in the new mode before the picture is taken.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  const editor = await canvas(page).screenshot({ animations: 'disabled' });
  // White in the host's own page: it shows whether the darkening is on at all.
  const white = await page.evaluateHandle(() => {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0 auto auto 0;z-index:99;width:20px;height:20px';
    box.style.background = '#fff';
    return document.body.appendChild(box);
  });
  const host = await white.screenshot();
  await white.evaluate((box) => box.remove());
  return { editor, host };
}

for (const theme of ['light', 'dark'] as const) {
  test(`automatic darkening changes nothing in the ${theme} theme`, async ({
    page,
    browserName,
  }, testInfo) => {
    test.skip(browserName !== 'chromium', 'only Blink darkens pages by itself');
    await open(page, theme);
    await insert(page, LOGO);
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
    await testInfo.attach('without', { body: without.editor, contentType: 'image/png' });
    await testInfo.attach('darkened', { body: darkened.editor, contentType: 'image/png' });
    expect(darkened.host.equals(without.host), 'the host page is darkened').toBe(false);
    const same = darkened.editor.equals(without.editor);
    expect(same, 'the two attached pictures are the same').toBe(true);
  });
}

// Its scheme decides which version such an SVG shows, and an export does not see the editor's theme.
for (const system of ['light', 'dark'] as const) {
  test(`${system} system: a picture with a dark version of its own ignores the editor's theme`, async ({
    page,
  }) => {
    const shown = async (theme: Scheme) => {
      await open(page, theme, system);
      const box = await (await insert(page, TWO_VERSIONS)).boundingBox();
      if (!box) throw new Error('not shown');
      return page.screenshot({ clip: { x: box.x + 20, y: box.y + 20, width: 40, height: 40 } });
    };
    expect((await shown('light')).equals(await shown('dark'))).toBe(true);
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
