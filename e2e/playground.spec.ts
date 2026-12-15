import { expect, test } from '@playwright/test';

test('playground mounts an empty <devella-canvas>', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Devella playground');

  const canvas = page.locator('devella-canvas');
  await expect(canvas).toBeVisible();
  expect(await page.evaluate(() => customElements.get('devella-canvas') !== undefined)).toBe(true);

  // The editor's SVG lives in the element's shadow root and fills it.
  const svg = canvas.locator('svg.devella-canvas');
  await expect(svg).toHaveCount(1);
  await expect(svg).toHaveAttribute('aria-label', 'Notes canvas');
  const [host, drawn] = await Promise.all([canvas.boundingBox(), svg.boundingBox()]);
  expect(host?.width).toBeGreaterThan(0);
  expect(host?.height).toBeGreaterThan(0);
  expect(drawn).toEqual(host);

  // It starts with an empty document: the desk, the world's layers (the desk's pattern and find
  // highlights too) are there, nothing is drawn in them.
  await expect(svg.locator('[data-layer]')).toHaveCount(8);
  await expect(svg.locator('[data-sheet], [data-id]')).toHaveCount(0);
});

test('removing the element unmounts the editor', async ({ page }) => {
  await page.goto('/');
  const svgCount = await page.evaluate(() => {
    const el = document.querySelector('devella-canvas');
    if (!el?.shadowRoot) throw new Error('no <devella-canvas> with a shadow root');
    el.remove();
    return el.shadowRoot.querySelectorAll('svg').length;
  });
  expect(svgCount).toBe(0);
});

test('the playground links a favicon, a PNG fallback and a touch icon that all load', async ({
  page,
  request,
}) => {
  await page.goto('/');
  const icons = await page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLLinkElement>(
        'link[rel~="icon"], link[rel="apple-touch-icon"]',
      ),
    ].map((link) => ({ rel: link.rel, type: link.type, href: link.getAttribute('href') })),
  );
  expect(icons).toEqual([
    { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
    { rel: 'icon', type: 'image/png', href: '/favicon-32.png' },
    { rel: 'apple-touch-icon', type: '', href: '/apple-touch-icon.png' },
  ]);
  for (const { href, type } of icons) {
    const response = await request.get(href as string);
    expect(response.status(), href as string).toBe(200);
    const contentType = response.headers()['content-type'] ?? '';
    expect(contentType, href as string).toContain(type || 'image/png');
  }
});
