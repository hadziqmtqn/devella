import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const bubble = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Quick settings' });
const button = (page: Page, name: string) =>
  bubble(page).getByRole('button', { name, exact: true });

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
  fill: '#fde4ec',
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
  ...extra,
});

const ELEMENTS = {
  text: {
    ...base,
    id: 't1',
    type: 'text',
    x: 300,
    y: 300,
    text: 'Hello there',
    style,
    width: 200,
    autoWidth: false,
  },
  note: {
    ...base,
    id: 'n1',
    type: 'note',
    x: 300,
    y: 300,
    text: 'Remember',
    style,
    width: 230,
    minHeight: 160,
    color: '#fff2b8',
    padding: 18,
  },
  shape: rect('s1', 300, 300),
  line: { ...rect('l1', 300, 340), shape: 'line', width: 200, height: 0, fill: null },
  todo: {
    ...base,
    id: 'd1',
    type: 'todo',
    x: 300,
    y: 300,
    title: 'Plan',
    items: [{ text: 'draft', done: false }],
    width: 280,
    color: '#ffffff',
    style,
  },
  table: {
    ...base,
    id: 'b1',
    type: 'table',
    x: 300,
    y: 300,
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
  stroke: {
    ...base,
    id: 'p1',
    type: 'stroke',
    x: 300,
    y: 300,
    tool: 'pen',
    color: '#e5484d',
    size: 3.5,
    points: [
      [0, 0, 0.5],
      [60, 30, 0.5],
      [120, 0, 0.5],
    ],
  },
  tape: {
    ...base,
    id: 'w1',
    type: 'tape',
    x: 300,
    y: 300,
    color: '#f4b6c6',
    size: 26,
    pattern: 'plain',
    seed: 1,
    points: [
      [0, 0],
      [160, 0],
    ],
  },
} as const;

const docWith = (elements: unknown[]) => ({
  schemaVersion: 2,
  id: 'doc_bubble',
  title: 'Bubble',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements,
  assets: {},
});

type El = Record<string, unknown> & { id: string };

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const element = (page: Page, id: string): Promise<El> =>
  canvas(page).evaluate(
    (el: DevellaCanvas, id) =>
      JSON.parse(JSON.stringify(el.getDocument()?.elements.find((e) => e.id === id) ?? null)),
    id,
  );

async function load(page: Page, els: unknown[], select: string[] = []) {
  await canvas(page).evaluate(
    (el: DevellaCanvas, { doc, select }) => {
      el.document = doc;
      el.editor?.setSelection(select);
    },
    { doc: docWith(els), select },
  );
  await frame(page);
  await frame(page);
}

async function at(page: Page, x: number, y: number) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  return { x: box.x + x, y: box.y + y };
}

async function click(page: Page, x: number, y: number, modifiers: ('Shift' | 'Alt')[] = []) {
  const p = await at(page, x, y);
  for (const key of modifiers) await page.keyboard.down(key);
  await page.mouse.click(p.x, p.y);
  for (const key of modifiers) await page.keyboard.up(key);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(svg(page)).toBeVisible();
});

test.describe('each kind of block changes one setting from the bubble', () => {
  test('text: size', async ({ page }) => {
    await load(page, [ELEMENTS.text]);
    await click(page, 340, 315);
    await expect(bubble(page)).toBeVisible();
    await button(page, 'Text size').click();
    const field = bubble(page).getByRole('spinbutton', { name: 'Text size in px' });
    await field.fill('32');
    await field.press('Enter');
    await expect
      .poll(async () => (await element(page, 't1')).style)
      .toMatchObject({ fontSize: 32 });
    // The chip shows the new size in px.
    await expect(button(page, 'Text size')).toHaveText('32');
  });

  test('text: bold, as one undo step', async ({ page }) => {
    await load(page, [ELEMENTS.text]);
    await click(page, 340, 315);
    await button(page, 'Bold').click();
    expect((await element(page, 't1')).text).toBe('**Hello there**');
    await expect(button(page, 'Bold')).toHaveAttribute('aria-pressed', 'true');
    await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.undo());
    expect((await element(page, 't1')).text).toBe('Hello there');
  });

  test('sticky note: colour and pin', async ({ page }) => {
    await load(page, [ELEMENTS.note]);
    await click(page, 400, 380);
    await button(page, 'Sticky note color').click();
    await button(page, '#d5f1e7').click();
    expect((await element(page, 'n1')).color).toBe('#d5f1e7');
    await button(page, 'Pin it instead of tape').click();
    expect((await element(page, 'n1')).pinned).toBe(true);
  });

  test('shape: kind', async ({ page }) => {
    await load(page, [ELEMENTS.shape]);
    await click(page, 380, 350);
    await expect(button(page, 'Rectangle')).toHaveAttribute('aria-pressed', 'true');
    await button(page, 'Ellipse').click();
    expect((await element(page, 's1')).shape).toBe('ellipse');
  });

  test('line: line shape', async ({ page }) => {
    await load(page, [ELEMENTS.line]);
    await click(page, 400, 340);
    await expect(bubble(page)).toBeVisible();
    await button(page, 'Line shape').click();
    await button(page, 'Elbow').click();
    expect((await element(page, 'l1')).route).toBe('elbow');
  });

  test('to-do: card colour', async ({ page }) => {
    await load(page, [ELEMENTS.todo]);
    await click(page, 500, 312);
    await button(page, 'Card color').click();
    await button(page, '#dcecfb').click();
    expect((await element(page, 'd1')).color).toBe('#dcecfb');
  });

  test('table: add row', async ({ page }) => {
    await load(page, [ELEMENTS.table], ['b1']);
    await button(page, 'Add row').click();
    expect(((await element(page, 'b1')).cells as string[][]).length).toBe(3);
  });

  test('pen stroke: thickness, a px slider; one drag is one undo step', async ({ page }) => {
    await load(page, [ELEMENTS.stroke], ['p1']);
    const size = async () => (await element(page, 'p1')).size;
    const before = await size();
    await expect(button(page, 'Thickness')).toHaveText(String(before));
    await button(page, 'Thickness').click();
    const field = bubble(page).getByRole('spinbutton', { name: 'Pen thickness in px' });
    await expect(field).toHaveValue(String(before));
    await expect(field).toHaveAttribute('max', '24');
    // Drag the slider from its left end to its right end: 1 px … 24 px.
    const slider = bubble(page).getByRole('slider', { name: 'Pen thickness slider' });
    const b = await slider.boundingBox();
    if (!b) throw new Error('no slider');
    await page.mouse.move(b.x + 4, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
    await page.mouse.move(b.x + b.width - 2, b.y + b.height / 2, { steps: 4 });
    await page.mouse.up();
    await expect.poll(size).toBe(24);
    await expect(button(page, 'Thickness')).toHaveText('24');
    // + stops at the top; − steps by 1 px.
    await bubble(page).getByRole('button', { name: 'Thinner' }).click();
    await expect.poll(size).toBe(23);
    await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.undo());
    await expect.poll(size).toBe(24);
    await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.undo());
    await expect.poll(size).toBe(before);
  });

  test('washi tape: pattern', async ({ page }) => {
    await load(page, [ELEMENTS.tape], ['w1']);
    await button(page, 'Pattern').click();
    await button(page, 'Stripes').click();
    expect((await element(page, 'w1')).pattern).toBe('stripes');
  });

  test('several blocks: align', async ({ page }) => {
    await load(page, [rect('a', 200, 300), rect('b', 520, 380)]);
    await click(page, 280, 350);
    await click(page, 600, 430, ['Shift']);
    await button(page, 'Align').click();
    await button(page, 'Top').click();
    expect((await element(page, 'b')).y).toBe(300);
    await button(page, 'Group').click();
    await expect(button(page, 'Ungroup')).toBeVisible();
  });
});

test('the red delete button removes the selection; locked blocks have none', async ({ page }) => {
  await load(page, [ELEMENTS.shape, rect('locked', 700, 300, { locked: true })], ['s1']);
  await button(page, 'Delete').click();
  expect(await element(page, 's1')).toBeNull();
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setSelection(['locked']));
  await expect(bubble(page)).toBeVisible();
  await expect(button(page, 'Delete')).toHaveCount(0);
  await expect(button(page, 'More settings')).toBeVisible();
});

test('it sits above the selection and follows the canvas while it pans', async ({ page }) => {
  await load(page, [ELEMENTS.shape], ['s1']);
  await expect(bubble(page)).toBeVisible();
  const before = await bubble(page).boundingBox();
  const shape = await at(page, 300, 300);
  expect(before && before.y + before.height).toBeLessThan(shape.y);
  await canvas(page).evaluate((el: DevellaCanvas) =>
    el.editor?.setViewport({ x: 60, y: 40, zoom: 1 }),
  );
  await frame(page);
  await frame(page);
  const after = await bubble(page).boundingBox();
  expect(after?.x).toBeCloseTo((before?.x ?? 0) + 60, 0);
  expect(after?.y).toBeCloseTo((before?.y ?? 0) + 40, 0);
  // Off screen, it hides.
  await canvas(page).evaluate((el: DevellaCanvas) =>
    el.editor?.setViewport({ x: -3000, y: 0, zoom: 1 }),
  );
  await expect(bubble(page)).toBeHidden();
});

test('it stays where it is while its block changes size or font', async ({ page }) => {
  // A box as wide as its text: a bigger size or another font widens it, which moved the bubble.
  await load(page, [{ ...ELEMENTS.text, autoWidth: true }]);
  await click(page, 320, 315);
  await expect(bubble(page)).toBeVisible();
  const before = await bubble(page).boundingBox();
  const still = async () => {
    await frame(page);
    await frame(page);
    const now = await bubble(page).boundingBox();
    expect(now?.x).toBe(before?.x);
    expect(now?.y).toBe(before?.y);
  };
  await button(page, 'Text size').click();
  const field = bubble(page).getByRole('spinbutton', { name: 'Text size in px' });
  for (const size of ['48', '72', '20']) {
    await field.fill(size);
    await field.press('Enter');
    await expect
      .poll(async () => (await element(page, 't1')).style)
      .toMatchObject({ fontSize: Number(size) });
    await still();
  }
  for (const font of ['Pacifico', 'Caveat']) {
    await button(page, 'Handwriting font').click();
    await bubble(page).getByRole('option', { name: font }).click();
    await expect.poll(async () => (await element(page, 't1')).style).toMatchObject({ font });
    await still();
  }
});

test('it hides while dragging and while typing', async ({ page }) => {
  await load(page, [ELEMENTS.text, rect('s2', 700, 300)], ['s2']);
  await expect(bubble(page)).toBeVisible();
  const p = await at(page, 780, 350);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 30, p.y + 20, { steps: 3 });
  await expect(bubble(page)).toBeHidden();
  await page.mouse.up();
  await expect(bubble(page)).toBeVisible();
  const t = await at(page, 340, 315);
  await page.mouse.dblclick(t.x, t.y);
  await expect(bubble(page)).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(bubble(page)).toBeVisible();
});

test('⋯ asks for the settings panel', async ({ page }) => {
  await load(page, [ELEMENTS.shape], ['s1']);
  await canvas(page).evaluate((el: DevellaCanvas) => {
    el.addEventListener('devella-settings', (event) => {
      (window as unknown as { asked: unknown }).asked = (event as CustomEvent).detail;
    });
  });
  await button(page, 'More settings').click();
  expect(await page.evaluate(() => (window as unknown as { asked: unknown }).asked)).toEqual({
    from: 'bubble',
  });
});

test('it hides while the find bar is open', async ({ page }) => {
  await load(page, [ELEMENTS.shape], ['s1']);
  await expect(bubble(page)).toBeVisible();
  await svg(page).focus();
  await page.keyboard.press('ControlOrMeta+f');
  await expect(canvas(page).getByRole('search')).toBeVisible();
  await expect(bubble(page)).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(canvas(page).getByRole('search')).toBeHidden();
  await expect(bubble(page)).toBeVisible();
});
