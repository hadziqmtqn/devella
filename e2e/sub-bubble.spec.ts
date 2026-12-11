// Sub-bubbles (#132): a bubble chip opens its choices in a small bubble of its own, with an arrow
// at the chip, under the bubble or above it when there is no room. The bubble never moves for it.

import { expect, type Locator, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const bubble = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Quick settings' });
const sub = (page: Page) => bubble(page).locator('.devella-bar-sub');
const chip = (page: Page, name: string) => bubble(page).getByRole('button', { name, exact: true });

const style = { font: 'Patrick Hand', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 };
const base = { parentId: null, rotation: 0, z: 0, locked: false };
const textAt = (y: number) => ({
  ...base,
  id: 't1',
  type: 'text',
  x: 400,
  y,
  text: 'Hello there',
  style,
  width: 200,
  autoWidth: false,
});
const shape = {
  ...base,
  id: 's1',
  type: 'shape',
  shape: 'rect',
  x: 400,
  y: 300,
  width: 160,
  height: 100,
  stroke: '#2f6fd6',
  fill: '#fde4ec',
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
};

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

async function load(page: Page, element: Record<string, unknown>) {
  await canvas(page).evaluate(
    (el: DevellaCanvas, { element }) => {
      el.document = {
        schemaVersion: 2,
        id: 'doc_sub',
        title: 'Sub-bubbles',
        layout: { mode: 'free', notebookGap: 48 },
        viewport: { x: 0, y: 0, zoom: 1 },
        canvas: { color: null, template: 'blank' },
        sheets: [],
        elements: [element],
        assets: {},
      } as never;
      el.editor?.setSelection([element.id as string]);
    },
    { element },
  );
  await frame(page);
  await frame(page);
  await expect(bubble(page)).toBeVisible();
}

const box = async (locator: Locator) => {
  const b = await locator.boundingBox();
  if (!b) throw new Error('not laid out');
  return b;
};

const element = (page: Page, id: string) =>
  canvas(page).evaluate(
    (el: DevellaCanvas, id) =>
      JSON.parse(JSON.stringify(el.getDocument()?.elements.find((e) => e.id === id) ?? null)),
    id,
  );

// The sub-bubble is under the bubble or above it, never over it, and its arrow is at the chip.
async function expectAnchored(page: Page, chipName: string) {
  const parent = await box(bubble(page));
  const s = await box(sub(page));
  const c = await box(chip(page, chipName));
  const up = (await sub(page).getAttribute('data-up')) !== null;
  if (up) expect(s.y + s.height).toBeLessThanOrEqual(parent.y);
  else expect(s.y).toBeGreaterThanOrEqual(parent.y + parent.height);
  const arrow = await sub(page).evaluate((el) =>
    Number.parseFloat(getComputedStyle(el).getPropertyValue('--devella-arrow')),
  );
  expect(Math.abs(s.x + arrow - (c.x + c.width / 2))).toBeLessThanOrEqual(2);
  return up;
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(svg(page)).toBeVisible();
});

for (const [where, y, flips] of [
  ['near the top', 90, false],
  ['near the bottom', 700, true],
] as const) {
  test(`opening, switching and closing sub-bubbles ${where} never moves the bubble`, async ({
    page,
  }) => {
    await load(page, textAt(y));
    const before = await box(bubble(page));
    await chip(page, 'Handwriting font').click();
    await expect(sub(page)).toBeVisible();
    await expect(chip(page, 'Handwriting font')).toHaveAttribute('aria-expanded', 'true');
    expect(await box(bubble(page))).toEqual(before);
    // The tall font list has no room under a bubble near the bottom: it flips above.
    expect(await expectAnchored(page, 'Handwriting font')).toBe(flips);
    await chip(page, 'Ink color').click();
    await expect(chip(page, 'Handwriting font')).toHaveAttribute('aria-expanded', 'false');
    await expect(sub(page).getByRole('button', { name: 'Blue' })).toBeVisible();
    expect(await box(bubble(page))).toEqual(before);
    expect(await expectAnchored(page, 'Ink color')).toBe(false);
    await chip(page, 'Text size').click();
    await expect(sub(page).getByRole('slider', { name: 'Text size slider' })).toBeVisible();
    expect(await box(bubble(page))).toEqual(before);
    await expectAnchored(page, 'Text size');
    await chip(page, 'Text size').click();
    await expect(sub(page)).toBeHidden();
    expect(await box(bubble(page))).toEqual(before);
  });
}

test('the font menu is a vertical list, each name in its font, a check on the one in use', async ({
  page,
}) => {
  await load(page, textAt(300));
  await chip(page, 'Handwriting font').click();
  const list = sub(page).getByRole('listbox', { name: 'Handwriting font' });
  const options = list.getByRole('option');
  await expect(options).toHaveCount(6);
  await expect(options.nth(4)).toHaveAccessibleName('Playpen Sans');
  let last: { x: number; y: number } | null = null;
  for (const option of await options.all()) {
    const b = await box(option);
    if (last) {
      expect(b.x).toBeCloseTo(last.x, 0);
      expect(b.y).toBeGreaterThan(last.y);
    }
    last = b;
    const name = (await option.getAttribute('aria-label')) ?? '';
    const family = await option
      .locator('span')
      .first()
      .evaluate((el) => getComputedStyle(el).fontFamily);
    expect(family).toContain(name);
  }
  await expect(list.getByRole('option', { selected: true })).toHaveAccessibleName('Patrick Hand');
  const check = await list
    .getByRole('option', { name: 'Patrick Hand' })
    .evaluate((el) => getComputedStyle(el, '::after').content);
  expect(check).not.toBe('none');
  await list.getByRole('option', { name: 'Caveat' }).click();
  await expect(sub(page)).toBeHidden();
  expect((await element(page, 't1')).style.font).toBe('Caveat');
});

test('a colour chip is its dot alone; other chips keep their caret', async ({ page }) => {
  await load(page, textAt(300));
  const ink = chip(page, 'Ink color');
  await expect(ink.locator('.devella-dot')).toHaveCount(1);
  await expect(ink.locator('.devella-bb-caret')).toHaveCount(0);
  const b = await box(ink);
  expect(b.width).toBeGreaterThanOrEqual(30);
  await expect(chip(page, 'Handwriting font').locator('.devella-bb-caret')).toHaveCount(1);
  await ink.click();
  await expect(ink).toHaveAttribute('aria-expanded', 'true');
});

test('Esc closes the sub-bubble first and gives focus back to its chip', async ({ page }) => {
  await load(page, textAt(300));
  const font = chip(page, 'Handwriting font');
  await font.focus();
  await page.keyboard.press('Enter');
  await expect(sub(page)).toBeVisible();
  const list = sub(page).getByRole('listbox');
  await expect(list.getByRole('option', { name: 'Patrick Hand' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(list.getByRole('option', { name: 'Caveat' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(list.getByRole('option', { name: 'Pacifico' })).toBeFocused();
  expect((await element(page, 't1')).x).toBe(400);
  await page.keyboard.press('Escape');
  await expect(sub(page)).toBeHidden();
  await expect(font).toBeFocused();
  await expect(font).toHaveAttribute('aria-expanded', 'false');
  // The second Esc hands the keyboard back to the canvas, as before.
  await page.keyboard.press('Escape');
  await expect(font).not.toBeFocused();
  await expect(bubble(page)).toBeVisible();
});

test('a press outside the bubble closes the sub-bubble', async ({ page }) => {
  await load(page, shape);
  await chip(page, 'Fill style').click();
  await expect(sub(page)).toBeVisible();
  // Icons, named for assistive technology.
  const hachure = sub(page).getByRole('button', { name: 'Hachure' });
  await expect(hachure.locator('svg')).toHaveCount(1);
  const b = await box(svg(page));
  await page.mouse.click(b.x + 480, b.y + 350);
  await expect(sub(page)).toBeHidden();
  await expect(bubble(page)).toBeVisible();
});

test('the size slider works inside the sub-bubble, one drag one undo; − and + keep it open', async ({
  page,
}) => {
  await load(page, textAt(300));
  await chip(page, 'Text size').click();
  const slider = sub(page).getByRole('slider', { name: 'Text size slider' });
  const s = await box(slider);
  const y = s.y + s.height / 2;
  await page.mouse.move(s.x + 8 + (s.width - 16) * 0.15, y);
  await page.mouse.down();
  await page.mouse.move(s.x + 8 + (s.width - 16) * 0.5, y, { steps: 5 });
  await page.mouse.move(s.x + 8 + (s.width - 16) * 0.8, y, { steps: 5 });
  await page.mouse.up();
  const after = (await element(page, 't1')).style.fontSize;
  expect(after).toBeGreaterThan(24);
  await expect(sub(page)).toBeVisible();
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.undo());
  expect((await element(page, 't1')).style.fontSize).toBe(24);
  await sub(page).getByRole('button', { name: 'Larger text' }).click();
  await expect(sub(page)).toBeVisible();
  await expect.poll(async () => (await element(page, 't1')).style.fontSize).toBeGreaterThan(24);
});
