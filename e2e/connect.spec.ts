import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const textarea = (page: Page) => canvas(page).locator('textarea[data-devella-text-editor]');
const overlay = (page: Page) => svg(page).locator('[data-layer="overlay"]');

const style = {
  font: 'Patrick Hand',
  fontSize: 20,
  color: 'auto',
  align: 'center',
  lineHeight: 1.3,
};

// A 160 × 100 rectangle with a blue stroke and, optionally, a label.
const rect = (id: string, x: number, y: number, text?: string) => ({
  id,
  type: 'shape',
  shape: 'rect',
  parentId: null,
  x,
  y,
  width: 160,
  height: 100,
  rotation: 0,
  z: 0,
  locked: false,
  stroke: '#2f6fd6',
  fill: null,
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
  ...(text === undefined ? {} : { label: { text, style, verticalAlign: 'middle' } }),
});

// Free layout, no sheets, viewport at the origin: a canvas point is a world point.
const docWith = (elements: unknown[]) => ({
  schemaVersion: 2,
  id: 'doc_connect',
  title: 'Connect',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements,
  assets: {},
});

type Binding = { elementId: string };
type El = {
  id: string;
  type: string;
  shape?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  stroke?: string;
  route?: string;
  startBinding?: Binding;
  endBinding?: Binding;
  label?: { text: string };
};

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const elements = (page: Page): Promise<El[]> =>
  canvas(page).evaluate((el: DevellaCanvas) =>
    JSON.parse(JSON.stringify(el.getDocument()?.elements ?? [])),
  );

const isLine = (e: El) => e.type === 'shape' && (e.shape === 'line' || e.shape === 'arrow');
const blocks = async (page: Page) => (await elements(page)).filter((e) => !isLine(e));
const lines = async (page: Page) => (await elements(page)).filter(isLine);
const labels = async (page: Page) => (await blocks(page)).map((e) => e.label?.text ?? '');
const selection = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => [...(el.editor?.getSelection() ?? [])]);

async function load(page: Page, els: unknown[]) {
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, docWith(els));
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

async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await at(page, ...from);
  const b = await at(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await load(page, []);
});

test('three blocks built with Tab, then the middle one deleted with its connectors', async ({
  page,
}) => {
  await load(page, [rect('root', 60, 200)]);
  // Select the block and type its name; each Tab goes on in a new block on the right.
  await click(page, 140, 250);
  await page.keyboard.press('Enter');
  await expect(textarea(page)).toBeVisible();
  await page.keyboard.type('Root');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Branch');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Leaf');
  await page.keyboard.press('Escape');
  await expect(textarea(page)).toBeHidden();

  expect(await labels(page)).toEqual(['Root', 'Branch', 'Leaf']);
  const [root, branch, leaf] = await blocks(page);
  if (!root || !branch || !leaf) throw new Error('three blocks expected');
  // 110 px apart, each lined up with its parent, the same size and stroke.
  expect([branch.x, branch.y, leaf.x, leaf.y]).toEqual([330, 200, 600, 200]);
  expect(leaf).toMatchObject({ width: 160, height: 100, stroke: '#2f6fd6' });
  const connectors = await lines(page);
  expect(connectors.map((l) => [l.startBinding?.elementId, l.endBinding?.elementId])).toEqual([
    ['root', branch.id],
    [branch.id, leaf.id],
  ]);
  for (const l of connectors) {
    expect(l).toMatchObject({ shape: 'line', route: 'smooth', stroke: '#2f6fd6' });
    // Drawn under both blocks.
    await frame(page);
    const order = await svg(page)
      .locator('[data-layer="loose"] > [data-id]')
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-id')));
    expect(order.indexOf(l.id)).toBeLessThan(order.indexOf(l.endBinding?.elementId ?? ''));
  }

  // Delete the middle block: both of its connectors go with it.
  await click(page, 410, 250);
  expect(await selection(page)).toEqual([branch.id]);
  await page.keyboard.press('Delete');
  expect(await labels(page)).toEqual(['Root', 'Leaf']);
  expect(await lines(page)).toHaveLength(0);
  // One undo brings the block and both connectors back.
  await page.keyboard.press('ControlOrMeta+z');
  expect(await labels(page)).toEqual(['Root', 'Branch', 'Leaf']);
  expect(await lines(page)).toHaveLength(2);
  // The next undo takes back the last block with its connector and its name.
  await page.keyboard.press('ControlOrMeta+z');
  expect(await labels(page)).toEqual(['Root', 'Branch']);
  expect(await lines(page)).toHaveLength(1);
});

test('Shift + Tab adds on the left; a click on a + adds on that side', async ({ page }) => {
  await load(page, [rect('root', 300, 200, 'Root')]);
  await click(page, 380, 250);
  await page.keyboard.press('Shift+Tab');
  await expect(textarea(page)).toBeVisible();
  await page.keyboard.type('Left');
  await page.keyboard.press('Escape');
  const left = (await blocks(page))[1];
  expect(left).toMatchObject({ x: 30, y: 200, label: { text: 'Left' } });

  // The root's four + buttons; the one below sits 24 px under its edge.
  await click(page, 380, 250);
  await frame(page);
  await expect(overlay(page).locator('[data-connect]')).toHaveCount(4);
  await click(page, 380, 324);
  await expect(textarea(page)).toBeVisible();
  await page.keyboard.type('Below');
  await page.keyboard.press('Escape');
  const below = (await blocks(page))[2];
  expect(below).toMatchObject({ x: 300, y: 380, label: { text: 'Below' } });
  const last = (await lines(page))[1];
  expect(last?.startBinding?.elementId).toBe('root');
  expect(last?.endBinding?.elementId).toBe(below?.id);

  // Undo takes the block, its connector and its words back in one step.
  await page.keyboard.press('ControlOrMeta+z');
  expect(await labels(page)).toEqual(['Root', 'Left']);
  expect(await lines(page)).toHaveLength(1);
});

test('dragging a + joins another block, or drops a new block on empty canvas', async ({
  page,
}) => {
  await load(page, [rect('a', 60, 60, 'A'), rect('b', 560, 360, 'B')]);
  await click(page, 140, 110);
  // From the + on the right of A to B: a dashed preview while dragging, then a connector.
  const from = await at(page, 244, 110);
  const to = await at(page, 640, 410);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await frame(page);
  await expect(overlay(page).locator('[data-connect-preview="b"]')).toHaveCount(1);
  await expect(overlay(page).locator('[data-bind-hint="b"]')).toHaveCount(1);
  await page.mouse.up();
  await frame(page);
  await expect(overlay(page).locator('[data-connect-preview]')).toHaveCount(0);
  expect(await blocks(page)).toHaveLength(2);
  const [joined] = await lines(page);
  expect(joined).toMatchObject({
    startBinding: { elementId: 'a' },
    endBinding: { elementId: 'b' },
    route: 'smooth',
  });
  expect(await selection(page)).toEqual(['b']);

  // From the + below A to empty canvas: a new block centred where it was dropped.
  await click(page, 140, 110);
  await drag(page, [140, 184], [200, 460]);
  await expect(textarea(page)).toBeVisible();
  await page.keyboard.type('Dropped');
  await page.keyboard.press('Escape');
  const dropped = (await blocks(page))[2];
  expect(dropped).toMatchObject({ x: 120, y: 410, label: { text: 'Dropped' } });
  expect((await lines(page))[1]?.endBinding?.elementId).toBe(dropped?.id);

  await page.keyboard.press('ControlOrMeta+z');
  expect(await blocks(page)).toHaveLength(2);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await lines(page)).toHaveLength(0);
});
