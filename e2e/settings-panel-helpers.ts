// The settings panel driven with the keyboard, for the specs about its focus and about typing in it.

import { expect, type Locator, type Page } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { canvas, elements } from './arrange-helpers';

export const panel = (page: Page) => canvas(page).getByRole('complementary', { name: 'Settings' });
export const body = (page: Page) => panel(page).locator('.devella-sp-body');
/** A control by its row and its own id. */
export const control = (page: Page, row: string, id: string) =>
  panel(page).locator(`[data-row="${row}"] [data-id="${id}"]`);

export const style = {
  font: 'Patrick Hand',
  fontSize: 24,
  color: 'auto',
  align: 'left',
  lineHeight: 1.3,
};
const base = { parentId: null, rotation: 0, z: 0, locked: false };
export const text = {
  ...base,
  id: 't1',
  type: 'text',
  x: 200,
  y: 300,
  text: 'Hello there',
  style,
  width: 200,
  autoWidth: false,
};
export const rect = {
  ...base,
  id: 's1',
  type: 'shape',
  shape: 'rect',
  x: 200,
  y: 500,
  width: 160,
  height: 100,
  stroke: '#2f6fd6',
  fill: '#fde4ec',
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
};
export const table = {
  ...base,
  id: 'tb',
  type: 'table',
  x: 100,
  y: 100,
  cells: [['Name'], ['a'], ['b'], ['c']],
  colWidths: [120],
  header: true,
  headerFill: '#e8e2ff',
  stroke: 'auto',
  strokeStyle: 'neat',
  seed: 1,
  style,
};

export const block = async (page: Page, id: string) =>
  (await elements(page)).find((el) => el.id === id) as unknown as Record<string, unknown> & {
    style: Record<string, unknown>;
  };

/** Selects `ids` and opens the panel with the keyboard. */
export async function open(page: Page, ids: string[]) {
  await canvas(page).evaluate((el: DevellaCanvas, ids) => {
    el.editor?.setSelection(ids);
    el.editor?.focus();
  }, ids);
  await page.keyboard.press('Control+Backslash');
  await expect(panel(page)).toBeVisible();
}

/** Runs `act` and waits until the panel has drawn its rows again: `old` is no longer there. */
export async function throughRedraw(old: Locator, act: () => Promise<unknown>) {
  const drawn = await old.elementHandle();
  await act();
  await expect.poll(() => drawn?.evaluate((el) => el.isConnected)).toBe(false);
}

/** Focuses `target`, presses `key` on it and waits for the panel to be drawn again. */
export async function press(page: Page, target: Locator, key: string) {
  await target.focus();
  await throughRedraw(target, () => page.keyboard.press(key));
}
