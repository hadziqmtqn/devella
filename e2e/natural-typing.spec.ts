// Natural handwriting while typing (#182): a letter typed at the end of a line leaves the letters
// before it leaning and sitting where they were.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');

// The lean of each letter of the first natural line drawn (its tspan's `rotate`).
const leans = (page: Page) =>
  canvas(page).evaluate((el) => {
    const tspan = [
      ...(el.shadowRoot?.querySelectorAll('svg.devella-canvas tspan[rotate]') ?? []),
    ][0];
    return (tspan?.getAttribute('rotate') ?? '').split(' ').filter(Boolean);
  });

test('typing at the end of a line keeps the letters before it in place', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    editor.load({ ...editor.getDocument(), elements: [], viewport: { x: 0, y: 0, zoom: 1 } });
    editor.setTool('text', { natural: true });
  });
  await page.mouse.click(400, 300);
  await page.keyboard.type('Hello');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await leans(page)).length).toBe(5);
  const first = await leans(page);

  // Back in, at the end of the line, a few more letters one by one.
  await page.mouse.dblclick(410, 300);
  await page.keyboard.press('End');
  let shown = first;
  for (const letter of [' ', 'w', 'o']) {
    await page.keyboard.type(letter);
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await leans(page)).length).toBe(shown.length + 1);
    const now = await leans(page);
    expect(now.slice(0, shown.length)).toEqual(shown);
    shown = now;
    await page.mouse.dblclick(410, 300);
    await page.keyboard.press('End');
  }
});
