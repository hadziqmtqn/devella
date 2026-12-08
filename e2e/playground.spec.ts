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
  // highlights too) and the clip around them are there, nothing is drawn in them.
  await expect(svg.locator('[data-layer]')).toHaveCount(10);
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
