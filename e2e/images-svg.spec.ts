import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// A malicious SVG through the file picker: DOMPurify (the element's default sanitizer) cleans it,
// it shows as an image only, nothing in it runs or loads, and it comes back the same after a
// reload. Rule 3 of CLAUDE.md.

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const pictures = (page: Page) => svg(page).locator('image[data-image]');
const bar = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tools' });

const empty = {
  schemaVersion: 2,
  id: 'doc_svg',
  title: 'SVG',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [],
  assets: {},
};

const MARKER = 'devella-imported-marker';
const EVIL = 'evil.invalid';

const MALICIOUS = `<?xml version="1.0"?>
<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
  viewBox="0 0 40 40" width="40" height="40" onload="window.__pwned = 'onload'">
  <script>window.__pwned = 'script'</script>
  <style>@import url(https://${EVIL}/a.css); .x { fill: url(https://${EVIL}/b) }</style>
  <foreignObject width="40" height="40">
    <div xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="window.__pwned = 'img'"/></div>
  </foreignObject>
  <image xlink:href="https://${EVIL}/track.png" width="10" height="10"/>
  <use href="https://${EVIL}/sprite.svg#x"/>
  <a href="javascript:window.__pwned = 'link'">
    <circle id="${MARKER}" class="${MARKER}" cx="20" cy="20" r="18" fill="#3b7fc4"
      onclick="window.__pwned = 'click'" style="background: url(http://${EVIL}/c)"/>
  </a>
  <set attributeName="href" to="javascript:window.__pwned = 'set'"/>
  <text x="4" y="36">&xxe;</text>
</svg>`;

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const pwned = (page: Page) =>
  page.evaluate(() => (window as unknown as { __pwned?: string }).__pwned);

/** The text of the file the picture shows, read back from its blob URL. */
const shownFile = (page: Page) =>
  pictures(page).evaluate(async (image) => {
    const href = image.getAttribute('href') ?? '';
    return (await fetch(href)).text();
  });

/** Nothing of the imported file is in the page as elements: only the `<image>` that shows it. */
async function notInDom(page: Page) {
  // Playwright's CSS locators pierce open shadow roots.
  await expect(page.locator(`#${MARKER}, .${MARKER}`)).toHaveCount(0);
  await expect(canvas(page).locator('script, foreignObject, use, set')).toHaveCount(0);
  await expect(svg(page).locator('[data-id] circle')).toHaveCount(0);
}

test('a malicious SVG is sanitized, shown only as an image, and stays so after a reload', async ({
  page,
}) => {
  const outside: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes(EVIL)) outside.push(request.url());
  });
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, empty);
  await frame(page);

  const chooser = page.waitForEvent('filechooser');
  await bar(page).locator('[data-slot="insert"]').click();
  await canvas(page)
    .locator('.devella-tool-menu')
    .getByRole('menuitem', { name: /^Image/ })
    .click();
  await (await chooser).setFiles({
    name: 'evil.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(MALICIOUS),
  });

  await expect(pictures(page)).toHaveCount(1);
  await expect(pictures(page)).toHaveAttribute('href', /^blob:/);
  await notInDom(page);
  // Clicking the picture runs nothing either.
  await pictures(page).click();
  expect(await pwned(page)).toBeUndefined();

  // The stored file is the sanitized one.
  const stored = await shownFile(page);
  expect(stored).toContain(MARKER);
  expect(stored).not.toMatch(/script|onload|onclick|onerror|foreignObject|javascript|@import/i);
  expect(stored).not.toContain(EVIL);
  expect(stored).not.toMatch(/DOCTYPE|ENTITY|passwd/);

  // Autosave writes once the change settles.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const open = indexedDB.open('devella-autosave', 1);
            open.onsuccess = () => {
              const db = open.result;
              const get = db.transaction('documents').objectStore('documents').get('playground');
              get.onsuccess = () => {
                db.close();
                resolve(get.result?.document?.elements?.length ?? 0);
              };
            };
          }),
      ),
    )
    .toBe(1);
  await page.reload();
  await expect(pictures(page)).toHaveCount(1);
  await expect(pictures(page)).toHaveAttribute('href', /^blob:/);
  await expect(svg(page).locator('[data-image-placeholder]')).toHaveCount(0);
  await notInDom(page);
  expect(await shownFile(page)).toBe(stored);
  await frame(page);
  expect(await pwned(page)).toBeUndefined();
  expect(outside).toEqual([]);
});

test('an SVG with nothing usable left is refused with svg-unusable', async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  const result = await canvas(page).evaluate(async (el: DevellaCanvas) => {
    const text =
      '<svg xmlns="http://www.w3.org/2000/svg"><script>window.__pwned = 1</script></svg>';
    const file = new File([text], 'empty.svg', { type: 'image/svg+xml' });
    return el.editor?.insertImages([file]);
  });
  expect(result?.failed).toEqual([{ name: 'empty.svg', problem: 'svg-unusable' }]);
  expect(await pwned(page)).toBeUndefined();
});
