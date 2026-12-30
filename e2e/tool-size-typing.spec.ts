// A size typed for a tool, in the strip or the settings panel, and not applied yet when the tool
// changes (#344): the tool that was picked stays, whatever the field does on its way out.

import { expect, type Locator, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { canvas, load, svg } from './arrange-helpers';
import { control, setTool, strip } from './bar-helpers';
import { panel, control as panelControl } from './settings-panel-helpers';

const BLOCK_TOOLS = ['text', 'note', 'todo', 'table'] as const;
type TestTool = (typeof BLOCK_TOOLS)[number] | 'pen';
type Options = { style?: { fontSize: number }; fontSize?: number };

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(svg(page)).toBeVisible();
  await load(page, []);
});

/** Picks `tool` and types `size` in the strip's field, without applying it. */
async function typeInStrip(page: Page, tool: TestTool, size: string) {
  await setTool(page, tool);
  await control(strip(page), tool === 'pen' ? 'thickness' : 'size').click();
  await type(page, control(strip(page), 'size-px'), size);
}

async function type(page: Page, field: Locator, size: string) {
  await field.click();
  await field.selectText();
  await page.keyboard.type(size);
  await expect(field).toHaveValue(size);
}

/** The host picks `tool`; the changes the editor told of until a moment later. */
const pick = (page: Page, tool: string) =>
  canvas(page).evaluate(async (el: DevellaCanvas, tool) => {
    const heard: string[] = [];
    const off = el.editor?.on('toolchange', (event) => heard.push(event.tool));
    el.editor?.setTool(tool as 'select');
    await new Promise((done) => setTimeout(done, 150));
    off?.();
    return heard;
  }, tool);

const activeTool = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getTool());
/** The size `tool` places next. */
const nextSize = (page: Page, tool: TestTool) =>
  canvas(page).evaluate((el: DevellaCanvas, tool) => {
    if (tool === 'pen') return el.editor?.getDrawingDefaults('pen').size;
    const options = el.editor?.getToolOptions(tool as 'text') as Options | undefined;
    return options?.style?.fontSize ?? options?.fontSize;
  }, tool);

for (const tool of ['text', 'note'] as const) {
  test(`the host picks another tool while a size is typed for ${tool}`, async ({ page }) => {
    const before = await nextSize(page, tool);
    for (const next of ['select', 'hand', 'pen']) {
      await typeInStrip(page, tool, '40');
      expect(await pick(page, next)).toEqual([next]);
      expect(await activeTool(page)).toBe(next);
      // Only what was applied counts.
      expect(await nextSize(page, tool)).toBe(before);
      await expect(svg(page)).toBeFocused();
    }
  });
}

test('a thickness typed for the pen is kept, and the pen is not picked again', async ({ page }) => {
  await typeInStrip(page, 'pen', '9');
  expect(await pick(page, 'select')).toEqual(['select']);
  expect(await nextSize(page, 'pen')).toBe(9);
  await expect(svg(page)).toBeFocused();
});

test('a tool picked in the toolbar applies the size first', async ({ page }) => {
  const tools = canvas(page).getByRole('toolbar', { name: 'Tools' });
  for (const [next, size] of [
    ['select', 40],
    ['hand', 50],
    ['note', 60],
  ] as const) {
    await typeInStrip(page, 'text', String(size));
    await tools.locator(`[data-tool="${next}"]`).click();
    await expect.poll(() => activeTool(page)).toBe(next);
    await page.waitForTimeout(150);
    expect(await activeTool(page)).toBe(next);
    expect(await nextSize(page, 'text')).toBe(size);
  }
});

test('a colour that comes in late does not bring its tool back', async ({ page }) => {
  await setTool(page, 'rect');
  // By its class: the strip is hidden by then.
  const picker = canvas(page).locator('.devella-strip [data-id="picker"] input');
  await expect(picker).toHaveCount(1);
  expect(await pick(page, 'select')).toEqual(['select']);
  // The browser's colour dialog, still open, closes on a colour.
  await picker.evaluate((el: HTMLInputElement) => {
    el.value = '#123456';
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(await activeTool(page)).toBe('select');
});

for (const tool of BLOCK_TOOLS) {
  test(`the host picks another tool while a size is typed in the panel for ${tool}`, async ({
    page,
  }) => {
    const before = await nextSize(page, tool);
    expect(before).toBeGreaterThan(0);
    const field = panelControl(page, 'size', 'size-px');
    await setTool(page, tool);
    await page.keyboard.press('Control+Backslash');
    await type(page, field, '40');
    expect(await pick(page, 'select')).toEqual(['select']);
    await expect(panel(page)).toBeHidden();
    expect(await activeTool(page)).toBe('select');
    expect(await nextSize(page, tool)).toBe(before);
    await expect(svg(page)).toBeFocused();

    // Pinned, it stays open and shows something else.
    await setTool(page, tool);
    await page.keyboard.press('Control+Backslash');
    await panel(page).locator('[data-panel="pin"]').click();
    for (const next of ['rect', 'select']) {
      await setTool(page, tool);
      await type(page, field, '40');
      expect(await pick(page, next)).toEqual([next]);
      await expect(panel(page)).toBeVisible();
      expect(await activeTool(page)).toBe(next);
      expect(await nextSize(page, tool)).toBe(before);
    }
  });
}
