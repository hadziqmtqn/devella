import { expect, type Locator, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
// Whichever surface is typing: the rich text one (text, notes) or the textarea (labels, cells).
const textarea = (page: Page) => canvas(page).locator('[data-devella-text-editor]:visible');
const menus = (page: Page) => canvas(page).locator('.devella-ctx');
const item = (
  page: Page,
  name: string,
  role: 'menuitem' | 'menuitemradio' | 'menuitemcheckbox' = 'menuitem',
): Locator => canvas(page).getByRole(role, { name, exact: true });

const style = { font: 'Patrick Hand', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 };
const base = { parentId: null, rotation: 0, z: 0, locked: false };

const rect = (id: string, x: number, y: number, extra: Record<string, unknown> = {}) => ({
  ...base,
  id,
  type: 'shape',
  shape: 'rect',
  x,
  y,
  width: 160,
  height: 100,
  stroke: '#2f6fd6',
  fill: null,
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
  ...extra,
});

const arrow = (id: string, x: number, y: number, width: number) => ({
  ...rect(id, x, y),
  shape: 'arrow',
  width,
  height: 0,
});

const text = (id: string, x: number, y: number, words: string) => ({
  ...base,
  id,
  type: 'text',
  x,
  y,
  text: words,
  style,
  width: 200,
  autoWidth: false,
});

const todo = (id: string, x: number, y: number) => ({
  ...base,
  id,
  type: 'todo',
  x,
  y,
  title: 'Plan',
  items: [
    { text: 'draft', done: false },
    { text: 'send', done: false },
  ],
  width: 280,
  color: '#ffffff',
  style,
});

// Cell (r, c) of this table: columns 160 px wide; rows 47.2 px high (24 × 1.3 + 16).
const table = (id: string, x: number, y: number) => ({
  ...base,
  id,
  type: 'table',
  x,
  y,
  cells: [
    ['Name', 'Type'],
    ['id', 'int'],
    ['title', 'text'],
  ],
  colWidths: [160, 160],
  header: true,
  headerFill: '#e8e2ff',
  stroke: 'auto',
  strokeStyle: 'neat',
  seed: 1,
  style,
});

// Free layout, viewport at the origin: a canvas point is a world point.
const docWith = (elements: unknown[], sheets: unknown[] = []) => ({
  schemaVersion: 2,
  id: 'doc_menu',
  title: 'Menu',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets,
  elements,
  assets: {},
});

const sheet = {
  id: 'p1',
  name: 'Page 1',
  x: 400,
  y: 40,
  width: 360,
  height: 480,
  paper: { color: '#fffdf9', template: 'blank', spacing: 28, lineColor: '#d8d4ea' },
  order: 0,
};

type El = {
  id: string;
  type: string;
  shape?: string;
  parentId: string | null;
  route?: string;
  text?: string;
  cells?: string[][];
  items?: { text: string; done: boolean }[];
};

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const elements = (page: Page): Promise<El[]> =>
  canvas(page).evaluate((el: DevellaCanvas) =>
    JSON.parse(JSON.stringify(el.getDocument()?.elements ?? [])),
  );
const byId = async (page: Page, id: string) =>
  (await elements(page)).find((e) => e.id === id) as El;
const selection = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => [...(el.editor?.getSelection() ?? [])]);

async function load(page: Page, els: unknown[], sheets: unknown[] = []) {
  await canvas(page).evaluate(
    (el: DevellaCanvas, d) => {
      el.document = d;
    },
    docWith(els, sheets),
  );
  await frame(page);
}

async function at(page: Page, x: number, y: number) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  return { x: box.x + x, y: box.y + y };
}

async function click(page: Page, x: number, y: number) {
  const p = await at(page, x, y);
  await page.mouse.click(p.x, p.y);
}

async function rightClick(page: Page, x: number, y: number) {
  const p = await at(page, x, y);
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await expect(menus(page)).toHaveCount(1);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await load(page, []);
});

test('a right click selects the block with its group; inside the selection it keeps it', async ({
  page,
}) => {
  await load(page, [
    rect('a', 40, 40),
    rect('g1', 260, 40, { groupId: 'g' }),
    rect('g2', 480, 40, { groupId: 'g' }),
  ]);
  await rightClick(page, 300, 90);
  expect(await selection(page)).toEqual(['g1', 'g2']);
  await expect(menus(page).first()).toHaveAttribute('role', 'menu');
  await page.keyboard.press('Escape');
  await expect(menus(page)).toHaveCount(0);
  await expect(svg(page)).toBeFocused();

  await page.keyboard.down('Shift');
  await click(page, 100, 90);
  await page.keyboard.up('Shift');
  expect(new Set(await selection(page))).toEqual(new Set(['a', 'g1', 'g2']));
  await rightClick(page, 100, 90);
  expect(new Set(await selection(page))).toEqual(new Set(['a', 'g1', 'g2']));
  await expect(item(page, 'Duplicate')).toHaveAttribute('aria-keyshortcuts', /^(Meta|Control)\+D$/);
  await item(page, 'Duplicate').click();
  await expect(menus(page)).toHaveCount(0);
  expect(await elements(page)).toHaveLength(6);
});

test('text box: Convert to › Sticky note', async ({ page }) => {
  await load(page, [text('t', 60, 60, 'Hello')]);
  await rightClick(page, 100, 75);
  await expect(item(page, 'Edit text')).toBeVisible();
  await item(page, 'Convert to').hover();
  await expect(item(page, 'Text', 'menuitemradio')).toHaveAttribute('aria-checked', 'true');
  await item(page, 'Sticky note', 'menuitemradio').click();
  await expect(menus(page)).toHaveCount(0);
  expect(await byId(page, 't')).toMatchObject({ type: 'note', text: 'Hello' });
});

test('text box: List › Bulleted, then Format › Bold, on the whole block', async ({ page }) => {
  await load(page, [text('t', 60, 60, 'one\ntwo')]);
  await rightClick(page, 100, 75);
  const top = menus(page).first().locator(':scope > [role^="menuitem"]');
  await expect(top.nth(0)).toHaveAccessibleName('Edit text');
  await expect(top.nth(1)).toHaveAccessibleName('List');
  await expect(top.nth(2)).toHaveAccessibleName('Format');
  await expect(top.nth(3)).toHaveAccessibleName('Highlighter');
  await expect(top.nth(4)).toHaveAccessibleName('Convert to');

  await item(page, 'List').hover();
  await expect(item(page, 'None', 'menuitemradio')).toHaveAttribute('aria-checked', 'true');
  await item(page, 'Bulleted list', 'menuitemradio').click();
  await expect(menus(page)).toHaveCount(0);
  expect((await byId(page, 't')).text).toBe('• one\n• two');

  await rightClick(page, 100, 75);
  await item(page, 'List').hover();
  await expect(item(page, 'Bulleted list', 'menuitemradio')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await item(page, 'Format').hover();
  const bold = item(page, 'Bold', 'menuitemcheckbox');
  await expect(bold).toHaveAttribute('aria-checked', 'false');
  await expect(bold).toHaveAttribute('aria-keyshortcuts', /^(Meta|Control)\+B$/);
  await bold.click();
  await expect(menus(page)).toHaveCount(0);
  expect((await byId(page, 't')).text).toBe('• **one**\n• **two**');

  await rightClick(page, 100, 75);
  await item(page, 'Format').hover();
  await expect(item(page, 'Bold', 'menuitemcheckbox')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(menus(page)).toHaveCount(0);
  // Bold was one undo step for the whole block.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await byId(page, 't')).text).toBe('• one\n• two');
});

test('shape: Change shape › Diamond; line: Line shape › Elbow', async ({ page }) => {
  await load(page, [rect('r', 60, 60), arrow('l', 60, 300, 300)]);
  await rightClick(page, 140, 110);
  await item(page, 'Change shape').click();
  await item(page, 'Diamond', 'menuitemradio').click();
  expect((await byId(page, 'r')).shape).toBe('diamond');

  await rightClick(page, 200, 300);
  expect(await selection(page)).toEqual(['l']);
  await item(page, 'Line shape').hover();
  await item(page, 'Elbow', 'menuitemradio').click();
  expect((await byId(page, 'l')).route).toBe('elbow');
});

test('pen stroke: Color › Blue, ticked next time; undo puts it back', async ({ page }) => {
  const points = [0, 20, 40, 60, 80, 100, 120, 140, 160].map((x) => [x, 0, 0.5]);
  await load(page, [
    {
      ...base,
      id: 's',
      type: 'stroke',
      tool: 'pen',
      x: 80,
      y: 120,
      color: 'auto',
      size: 10,
      points,
    },
  ]);
  await rightClick(page, 160, 120);
  expect(await selection(page)).toEqual(['s']);
  await item(page, 'Color').click();
  await expect(item(page, 'Automatic', 'menuitemradio')).toHaveAttribute('aria-checked', 'true');
  await item(page, 'Blue', 'menuitemradio').click();
  await expect(menus(page)).toHaveCount(0);
  const after = (await byId(page, 's')) as El & { color: string; points: number[][] };
  expect(after.color).toBe('#5a9de6');
  expect(after.points).toEqual(points);

  await rightClick(page, 160, 120);
  await item(page, 'Color').hover();
  await expect(item(page, 'Blue', 'menuitemradio')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.undo());
  expect(((await byId(page, 's')) as El & { color: string }).color).toBe('auto');
});

test('to-do list: Check all, then Uncheck all is the one left to do', async ({ page }) => {
  await load(page, [todo('d', 60, 60)]);
  await rightClick(page, 200, 80);
  await expect(item(page, 'Uncheck all')).toHaveAttribute('aria-disabled', 'true');
  await item(page, 'Check all').click();
  expect((await byId(page, 'd')).items?.every((i) => i.done)).toBe(true);
  await rightClick(page, 200, 80);
  await expect(item(page, 'Check all')).toHaveAttribute('aria-disabled', 'true');
});

test('table cell: Insert › Row below the row under the pointer', async ({ page }) => {
  await load(page, [table('t', 100, 100)]);
  await expect(svg(page).locator('[data-id="t"] [data-part="1:0"]')).toBeVisible();
  // Row 1 runs from y 147.2 to 194.4.
  await rightClick(page, 160, 170);
  await expect(item(page, 'Header row', 'menuitemcheckbox')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await item(page, 'Insert').click();
  await item(page, 'Row below').click();
  expect((await byId(page, 't')).cells).toEqual([
    ['Name', 'Type'],
    ['id', 'int'],
    ['', ''],
    ['title', 'text'],
  ]);
});

test('empty page: Insert here › Sticky note starts typing; Rename… renames the page', async ({
  page,
}) => {
  await load(page, [], [sheet]);
  await rightClick(page, 500, 200);
  expect(await selection(page)).toEqual([]);
  await item(page, 'Insert here').click();
  await item(page, 'Sticky note').click();
  await expect(textarea(page)).toBeFocused();
  await page.keyboard.type('Idea');
  await page.keyboard.press('Escape');
  const [made] = await elements(page);
  expect(made).toMatchObject({ type: 'note', text: 'Idea', parentId: 'p1' });

  await rightClick(page, 700, 450);
  await item(page, 'Rename…').click();
  const field = canvas(page).locator('input[data-rename="p1"]');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('Page 1');
  await page.keyboard.type('Ideas');
  await page.keyboard.press('Enter');
  await expect(field).toHaveCount(0);
  const name = await canvas(page).evaluate(
    (el: DevellaCanvas) => el.getDocument()?.sheets[0]?.name,
  );
  expect(name).toBe('Ideas');
});

test('empty page: Paper › Cornell, then Paper › Grain, each ticked and one undo step', async ({
  page,
}) => {
  await load(page, [], [sheet]);
  const paper = () =>
    canvas(page).evaluate((el: DevellaCanvas) => {
      const p = el.getDocument()?.sheets[0]?.paper;
      return { template: p?.template, texture: p?.texture ?? null };
    });

  await rightClick(page, 500, 200);
  await item(page, 'Paper').click();
  await expect(item(page, 'Blank', 'menuitemradio')).toHaveAttribute('aria-checked', 'true');
  await expect(item(page, 'Smooth', 'menuitemradio')).toHaveAttribute('aria-checked', 'true');
  await item(page, 'Cornell', 'menuitemradio').click();
  await expect(menus(page)).toHaveCount(0);
  expect(await paper()).toEqual({ template: 'cornell', texture: null });

  await rightClick(page, 500, 200);
  await item(page, 'Paper').click();
  await expect(item(page, 'Cornell', 'menuitemradio')).toHaveAttribute('aria-checked', 'true');
  await item(page, 'Grain', 'menuitemradio').click();
  await expect(menus(page)).toHaveCount(0);
  expect(await paper()).toEqual({ template: 'cornell', texture: 'grain' });

  await rightClick(page, 500, 200);
  await item(page, 'Paper').click();
  await expect(item(page, 'Grain', 'menuitemradio')).toHaveAttribute('aria-checked', 'true');
  await expect(item(page, 'Smooth', 'menuitemradio')).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.undo());
  expect(await paper()).toEqual({ template: 'cornell', texture: null });
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.undo());
  expect(await paper()).toEqual({ template: 'blank', texture: null });
});

test('empty canvas: Select all, and Canvas background › Dark', async ({ page }) => {
  await load(page, [rect('a', 40, 40), rect('b', 240, 40)]);
  await rightClick(page, 400, 400);
  await item(page, 'Select all').click();
  expect(new Set(await selection(page))).toEqual(new Set(['a', 'b']));
  await rightClick(page, 400, 400);
  await item(page, 'Canvas background').click();
  await item(page, 'Dark', 'menuitemradio').click();
  const color = await canvas(page).evaluate((el: DevellaCanvas) => el.getDocument()?.canvas.color);
  expect(color).toBe('#2a2738');
});

test('icons: on the actions, not on the choices; labels line up either way', async ({ page }) => {
  const icon = (name: string, role?: 'menuitemradio' | 'menuitemcheckbox') =>
    item(page, name, role).locator('.devella-ctx-icon svg');
  await load(page, [rect('a', 40, 40)]);
  await rightClick(page, 400, 400);
  for (const name of ['Paste here', 'Insert here', 'Select all', 'Show all', 'Zoom 100%']) {
    await expect(icon(name), name).toHaveCount(1);
  }
  await item(page, 'Insert here').click();
  for (const name of ['Text', 'Sticky note', 'To-do list', 'Table', 'Image…', 'New page']) {
    await expect(icon(name), name).toHaveCount(1);
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await rightClick(page, 400, 400);
  await item(page, 'Canvas background').click();
  await expect(item(page, 'Dark', 'menuitemradio')).toBeVisible();
  await expect(menus(page).nth(1).locator('.devella-ctx-icon')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // A tick item and an icon item in one menu: their labels start at the same x.
  await rightClick(page, 100, 90);
  await expect(icon('Delete')).toHaveCount(1);
  await expect(icon('Lock position', 'menuitemcheckbox')).toHaveCount(0);
  const left = async (name: string, role?: 'menuitemcheckbox') =>
    (await item(page, name, role).locator('.devella-ctx-label').boundingBox())?.x;
  expect(await left('Lock position', 'menuitemcheckbox')).toBe(await left('Delete'));
});

test('keyboard: Shift + F10, arrows, Right and Left for submenus, Enter, Esc', async ({ page }) => {
  await load(page, [rect('r', 60, 60)]);
  await click(page, 140, 110);
  await page.keyboard.press('Shift+F10');
  await expect(item(page, 'Edit label')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(item(page, 'Change shape')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(item(page, 'Rectangle', 'menuitemradio')).toBeFocused();
  await expect(item(page, 'Change shape')).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(menus(page)).toHaveCount(1);
  await expect(item(page, 'Change shape')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(menus(page)).toHaveCount(0);
  expect((await byId(page, 'r')).shape).toBe('ellipse');
  await expect(svg(page)).toBeFocused();

  // Up from nothing wraps to the last item; a letter jumps; keys stay in the menu.
  await page.keyboard.press('Shift+F10');
  await page.keyboard.press('End');
  await expect(item(page, 'Delete')).toBeFocused();
  await page.keyboard.press('a');
  await expect(item(page, 'Arrange')).toBeFocused();
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getTool())).toBe('select');
  await page.keyboard.press('Escape');
  await expect(menus(page)).toHaveCount(0);
  expect(await elements(page)).toHaveLength(1);
});

test('closes on Esc, a click outside and the wheel', async ({ page }) => {
  await load(page, [rect('r', 60, 60)]);
  await rightClick(page, 400, 300);
  await click(page, 700, 500);
  await expect(menus(page)).toHaveCount(0);
  await rightClick(page, 400, 300);
  // Away from the menu: a wheel over the menu scrolls it, if it is that long.
  const p = await at(page, 1000, 600);
  await page.mouse.move(p.x, p.y);
  await page.mouse.wheel(0, 120);
  await expect(menus(page)).toHaveCount(0);
});

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('stays inside the canvas near its edges, clear of the watermark; a submenu flips left', async ({
  page,
}) => {
  await load(page, [rect('r', 60, 60)]);
  const box = await svg(page).boundingBox();
  const mark = await canvas(page).locator('[data-devella-watermark]').boundingBox();
  if (!box || !mark) throw new Error('canvas not laid out');
  // The bottom-right corner, where the watermark is: a menu under it would lose clicks to its link.
  await rightClick(page, box.width - 10, box.height - 10);
  const menu = await menus(page).first().boundingBox();
  if (!menu) throw new Error('menu not laid out');
  expect(menu.x).toBeGreaterThanOrEqual(box.x);
  expect(menu.y).toBeGreaterThanOrEqual(box.y);
  expect(menu.x + menu.width).toBeLessThanOrEqual(box.x + box.width);
  expect(menu.y + menu.height).toBeLessThanOrEqual(box.y + box.height);
  expect(overlaps(menu, mark)).toBe(false);
  await item(page, 'Canvas background').click();
  await expect(menus(page)).toHaveCount(2);
  const sub = await menus(page).nth(1).boundingBox();
  if (!sub) throw new Error('submenu not laid out');
  expect(sub.x + sub.width).toBeLessThanOrEqual(menu.x + 4);
  expect(overlaps(sub, mark)).toBe(false);
  await item(page, 'Dark', 'menuitemradio').click();
  await expect(menus(page)).toHaveCount(0);
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.getDocument()?.canvas.color)).toBe(
    '#2a2738',
  );
});

test('while typing, the browser keeps its own menu', async ({ page }) => {
  await load(page, [text('t', 60, 60, 'Hello')]);
  await click(page, 100, 75);
  await page.keyboard.press('Enter');
  await expect(textarea(page)).toBeFocused();
  await page.evaluate(() => {
    const w = window as unknown as { prevented: boolean | null };
    w.prevented = null;
    document.addEventListener(
      'contextmenu',
      (e) => {
        w.prevented = e.defaultPrevented;
        // No real browser menu in the way of the rest of the test.
        e.preventDefault();
      },
      { once: true },
    );
  });
  const box = await textarea(page).boundingBox();
  if (!box) throw new Error('textarea not laid out');
  await page.mouse.click(box.x + 10, box.y + 10, { button: 'right' });
  expect(await page.evaluate(() => (window as unknown as { prevented: boolean }).prevented)).toBe(
    false,
  );
  await expect(menus(page)).toHaveCount(0);
  await expect(textarea(page)).toBeFocused();
});

test.describe('long press', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'touch input by CDP: Chromium only');
  test.use({ hasTouch: true });

  test('opens the menu for the block under the finger', async ({ page }) => {
    await load(page, [rect('r', 60, 60), rect('s', 300, 60)]);
    const p = await at(page, 140, 110);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: p.x, y: p.y }],
    });
    await expect(menus(page)).toHaveCount(1, { timeout: 2000 });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(await selection(page)).toEqual(['r']);
    await expect(item(page, 'Change shape')).toBeVisible();
    // Lifting the finger runs nothing, and the block did not move.
    await page.waitForTimeout(400);
    await expect(menus(page)).toHaveCount(1);
    expect(await byId(page, 'r')).toMatchObject({ x: 60, y: 60 });
    await item(page, 'Delete').tap();
    expect((await elements(page)).map((e) => e.id)).toEqual(['s']);
  });
});
