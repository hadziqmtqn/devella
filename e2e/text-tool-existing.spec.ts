// The text tool on blocks already there (#185): a click on a to-do list or a table types into it
// (the line, the cell) instead of stacking a new text box on top. While a new text box is typed,
// the toolbar shows Text pressed; when typing ends, Select again.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const style = { font: 'Patrick Hand', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 };
const base = { parentId: null, rotation: 0, z: 0, locked: false };
const elements = [
  {
    ...base,
    id: 'd1',
    type: 'todo',
    x: 100,
    y: 100,
    title: 'Plan',
    items: [{ text: 'draft', done: false }],
    width: 280,
    color: '#ffffff',
    style,
  },
  {
    ...base,
    id: 'b1',
    type: 'table',
    x: 500,
    y: 100,
    cells: [
      ['Name', 'Type'],
      ['id', 'int'],
    ],
    colWidths: [160, 160],
    header: true,
    headerFill: '#e8e2ff',
    stroke: 'auto',
    strokeStyle: 'neat',
    seed: 1,
    style,
  },
];

const canvas = (page: Page) => page.locator('devella-canvas');
const textTool = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('text'));
const count = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getDocument().elements.length ?? -1);
const typing = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getActivity().typing ?? null);
const pressed = (page: Page) =>
  canvas(page).evaluate((el) =>
    [...(el.shadowRoot?.querySelectorAll('.devella-tool[aria-pressed="true"]') ?? [])].map((b) =>
      b.getAttribute('data-tool'),
    ),
  );

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await canvas(page).evaluate((el: DevellaCanvas, elements) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    editor.load({ ...editor.getDocument(), elements, viewport: { x: 0, y: 0, zoom: 1 } } as never);
  }, elements);
});

test('a text tool click on a to-do or a table cell types into it', async ({ page }) => {
  await textTool(page);
  await page.mouse.click(160, 165);
  await expect.poll(() => typing(page)).toBe('d1');
  expect(await count(page)).toBe(2);
  await page.keyboard.press('Escape');

  await textTool(page);
  // The body cell in the second column ("int").
  await page.mouse.click(740, 160);
  await expect.poll(() => typing(page)).toBe('b1');
  await page.keyboard.type('X');
  await page.keyboard.press('Escape');
  expect(await count(page)).toBe(2);
  const cells = await canvas(page).evaluate((el: DevellaCanvas) => {
    const t = el.editor?.getDocument().elements.find((e) => e.id === 'b1');
    return t && 'cells' in t ? t.cells : null;
  });
  expect(cells?.flat().some((c) => c.includes('X'))).toBe(true);
});

test('the toolbar shows Text while a new text box is typed, then Select', async ({ page }) => {
  await textTool(page);
  await page.mouse.click(300, 500);
  await page.keyboard.type('Hi');
  await expect.poll(() => pressed(page)).toEqual(['text']);
  await page.keyboard.press('Escape');
  await expect.poll(() => pressed(page)).toEqual(['select']);

  // A double-click on empty canvas: a new text box, Text pressed while typing.
  await page.mouse.dblclick(300, 650);
  await expect.poll(() => pressed(page)).toEqual(['text']);
  await page.keyboard.press('Escape');

  // Typing into a block already there keeps Select pressed.
  await page.mouse.dblclick(160, 165);
  await expect.poll(() => typing(page)).toBe('d1');
  expect(await pressed(page)).toEqual(['select']);
});
