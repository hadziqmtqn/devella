// One shape per letter (#184): contextual alternates are off where text is typed and where it is
// drawn, so Playpen Sans no longer swaps the shape of earlier letters as each new one is typed.
// New text is uniform.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');

test('typing and drawn text turn contextual alternates off; new text is uniform', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    editor.load({ ...editor.getDocument(), elements: [], viewport: { x: 0, y: 0, zoom: 1 } });
    editor.setTool('text', { font: 'Playpen Sans' });
  });
  await page.mouse.click(400, 300);
  await page.keyboard.type('little bottle');

  const typing = await canvas(page).evaluate((el) => {
    const surface = el.shadowRoot?.querySelector(
      '[contenteditable], textarea',
    ) as HTMLElement | null;
    return surface ? getComputedStyle(surface).fontVariantLigatures : null;
  });
  expect(typing).toBe('no-contextual');

  await page.keyboard.press('Escape');
  // The text is drawn again once typing ends, on a later frame.
  const drawn = () =>
    canvas(page).evaluate((el) => {
      const text = [...(el.shadowRoot?.querySelectorAll('svg.devella-canvas text') ?? [])].find(
        (t) => t.textContent?.includes('little'),
      );
      return text ? getComputedStyle(text).fontVariantLigatures : null;
    });
  await expect.poll(drawn).toBe('no-contextual');

  const style = await canvas(page).evaluate((el: DevellaCanvas) => {
    const doc = el.editor?.getDocument();
    const block = doc?.elements.find((e) => e.type === 'text');
    return block && 'style' in block ? block.style : null;
  });
  expect(style?.font).toBe('Playpen Sans');
  expect(style && 'natural' in style).toBe(false);
});

test('Playpen Sans is measured for layout as it is drawn', async ({ page }) => {
  await page.goto('/');
  const widths = await page.evaluate(async () => {
    await document.fonts.load("24px 'Playpen Sans'");
    const line = 'little bottle; the quick brown fox jumps over the lazy dog. Hello world';
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) throw new Error('no canvas');
    ctx.font = "24px 'Playpen Sans'";
    const span = document.createElement('span');
    span.style.cssText = "font:24px 'Playpen Sans';white-space:pre;position:absolute";
    span.style.fontVariantLigatures = 'no-contextual';
    span.textContent = line;
    document.body.append(span);
    const drawn = span.getBoundingClientRect().width;
    span.remove();
    return { measured: ctx.measureText(line).width, drawn };
  });
  expect(Math.abs(widths.measured - widths.drawn)).toBeLessThan(0.5);
});
