// The quick settings bubble and the tool strip driven with the keyboard, for the specs about their
// focus.

import { expect, type Locator, type Page } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { canvas, svg } from './arrange-helpers';
import { throughRedraw } from './settings-panel-helpers';

export const bubble = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Quick settings' });
export const strip = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tool settings' });
/** The open sub-bubble of `bar`. */
export const sub = (bar: Locator) => bar.locator('.devella-bar-sub');
/** A control of `bar`, or of its sub-bubble, by its id. */
export const control = (bar: Locator, id: string) => bar.locator(`[data-id="${id}"]`);

/** Selects `ids` with the focus on the canvas, and waits for the bubble. */
export async function select(page: Page, ids: string[]) {
  await canvas(page).evaluate((el: DevellaCanvas, ids) => {
    el.editor?.setSelection(ids);
    el.editor?.focus();
  }, ids);
  await expect(bubble(page)).toBeVisible();
}

type ToolName = 'select' | 'pen' | 'highlighter' | 'text' | 'note' | 'todo' | 'table' | 'rect';

export async function setTool(page: Page, tool: ToolName) {
  await canvas(page).evaluate((el: DevellaCanvas, tool) => {
    el.editor?.setTool(tool as 'pen');
    el.editor?.focus();
  }, tool);
}

/** Holds Enter on `target`: the first press, then three repeats of the keyboard. */
export async function holdEnter(page: Page, target: Locator) {
  await target.focus();
  await page.keyboard.down('Enter');
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(80);
    await page.keyboard.down('Enter');
  }
  await page.waitForTimeout(80);
  await page.keyboard.up('Enter');
}

/** Drags `slider` to the right with the mouse. */
export async function dragSlider(page: Page, slider: Locator) {
  const box = await slider.boundingBox();
  if (!box) throw new Error('slider not laid out');
  const y = box.y + box.height / 2;
  await throughRedraw(slider, async () => {
    await page.mouse.move(box.x + 20, y);
    await page.mouse.down();
    await page.mouse.move(box.x + 50, y, { steps: 3 });
    await page.mouse.up();
  });
}

/** Space + drag over empty canvas: how far the view went. */
export async function spaceDrag(page: Page) {
  const view = () =>
    canvas(page).evaluate((el: DevellaCanvas) => {
      const { x, y } = el.editor?.getViewport() ?? { x: 0, y: 0 };
      return { x, y };
    });
  const before = await view();
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.move(box.x + 800, box.y + 600);
  await page.keyboard.down('Space');
  await page.mouse.down();
  await page.mouse.move(box.x + 860, box.y + 640, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Space');
  const after = await view();
  return { x: after.x - before.x, y: after.y - before.y };
}
