import { expect, type Locator, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// Spec rev 157, "Bentuk dan warna": the hand-drawn style is drawn in ink, filled pen strokes that
// taper at their ends, like a sketchnote. Neat elements and dashed or dotted outlines keep plain
// strokes.

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');

const RED = 'rgb(226, 85, 122)'; // #e2557a
const BLUE = 'rgb(47, 111, 214)'; // #2f6fd6

const common = { parentId: null, rotation: 0, z: 0, locked: false };
const shape = (id: string, kind: string, x: number, y: number, strokeStyle: string) => ({
  ...common,
  id,
  type: 'shape',
  shape: kind,
  x,
  y,
  width: 140,
  height: 90,
  stroke: '#e2557a',
  fill: '#fde4ec',
  strokeStyle,
  wobble: 1,
  seed: 1842,
});
const arrow = (id: string, x: number, y: number, strokeStyle: string, route = 'curve') => ({
  ...common,
  id,
  type: 'shape',
  shape: 'arrow',
  x,
  y,
  width: 160,
  height: 40,
  route,
  bend: 20,
  stroke: '#2f6fd6',
  fill: null,
  strokeStyle,
  wobble: 1,
  seed: 7,
});
const table = (id: string, x: number, y: number, strokeStyle: string) => ({
  ...common,
  id,
  type: 'table',
  x,
  y,
  cells: [
    ['Name', 'Type'],
    ['id', 'int'],
    ['title', 'text'],
  ],
  colWidths: [110, 70],
  header: true,
  headerFill: '#e8f3ff',
  stroke: '#2f6fd6',
  strokeStyle,
  seed: 3,
  style: { font: 'Patrick Hand', fontSize: 18, color: 'auto', align: 'left', lineHeight: 1.3 },
});

// Hand-drawn elements in the top row, their neat twins under them.
const docWith = (elements: unknown[]) => ({
  schemaVersion: 2,
  id: 'doc_ink',
  title: 'Ink',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements,
  assets: {},
});
const both = (make: (style: string, y: number) => unknown[]) => [
  ...make('hand', 40),
  ...make('neat', 260),
];
const scene = docWith(
  both((s, y) => [
    shape(`rect-${s}`, 'rect', 40, y, s),
    shape(`ellipse-${s}`, 'ellipse', 210, y, s),
    shape(`diamond-${s}`, 'diamond', 380, y, s),
    arrow(`arrow-${s}`, 550, y + 30, s),
    table(`table-${s}`, 740, y, s),
  ]),
);

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

async function load(page: Page, doc: unknown) {
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, doc);
  await frame(page);
}

const drawing = (page: Page, id: string) => svg(page).locator(`[data-id="${id}"]`);

// An ink path: filled in the colour, no stroke, closed polygons.
async function expectInk(path: Locator, color: string) {
  await expect(path).toHaveCount(1);
  await expect(path).toHaveCSS('fill', color);
  await expect(path).toHaveCSS('stroke', 'none');
  const d = (await path.getAttribute('d')) ?? '';
  expect(d).toMatch(/^M[^Z]+Z(M[^Z]+Z)*$/);
  expect(d).not.toMatch(/[QCA]/);
  return d.split('M').length - 1;
}

// A plain line: stroked in the colour, no fill.
async function expectStroke(path: Locator, color: string) {
  await expect(path).toHaveCount(1);
  await expect(path).toHaveCSS('stroke', color);
  await expect(path).toHaveCSS('fill', 'none');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
});

test('hand-drawn shapes, arrows and tables are drawn in ink', async ({ page }) => {
  await load(page, scene);
  // Boxes: four sides and a second pass; an ellipse one stroke around and a second pass.
  for (const [kind, strokes] of [
    ['rect', 5],
    ['ellipse', 2],
    ['diamond', 5],
  ] as const) {
    const outline = drawing(page, `${kind}-hand`).locator('[data-outline]');
    await expect(outline).toHaveAttribute('data-ink', '');
    expect(await expectInk(outline, RED)).toBe(strokes);
    // Solid fills of boxes this size get the loose shading.
    await expect(drawing(page, `${kind}-hand`).locator('[data-shade]')).toHaveCount(1);
  }
  // An arrow: the shaft and the head, one stroke each.
  const shaft = drawing(page, 'arrow-hand').locator('[data-line]');
  expect(await expectInk(shaft, BLUE)).toBe(2);
  await expect(drawing(page, 'arrow-hand').locator('[data-head]')).toHaveCount(0);
  // A table: the frame side by side; the rules lighter.
  const frameInk = drawing(page, 'table-hand').locator('[data-outline]');
  expect(await expectInk(frameInk, BLUE)).toBe(4);
  const rules = drawing(page, 'table-hand').locator('[data-grid]');
  expect(await expectInk(rules, BLUE)).toBe(3);
  await expect(rules).toHaveCSS('fill-opacity', '0.75');
});

test('neat shapes, arrows and tables keep their even strokes', async ({ page }) => {
  await load(page, scene);
  await expect(svg(page).locator('[data-id$="-neat"] [data-ink]')).toHaveCount(0);
  await expect(svg(page).locator('[data-id$="-neat"] [data-shade]')).toHaveCount(0);
  for (const kind of ['rect', 'ellipse', 'diamond']) {
    const outline = drawing(page, `${kind}-neat`).locator('[data-outline]');
    await expectStroke(outline, RED);
    await expect(outline).toHaveCSS('stroke-width', '2.2px');
  }
  await expectStroke(drawing(page, 'arrow-neat').locator('[data-line]'), BLUE);
  await expectStroke(drawing(page, 'table-neat').locator('[data-outline]'), BLUE);
  await expectStroke(drawing(page, 'table-neat').locator('[data-grid]'), BLUE);
});

test('dashed and dotted hand-drawn outlines keep plain strokes', async ({ page }) => {
  await load(
    page,
    docWith([
      { ...shape('dashed', 'rect', 40, 40, 'hand'), strokeDash: 'dashed' },
      { ...shape('dotted', 'ellipse', 210, 40, 'hand'), strokeDash: 'dotted' },
      { ...arrow('dashed-arrow', 400, 70, 'hand'), strokeDash: 'dashed' },
    ]),
  );
  await expect(svg(page).locator('[data-ink]')).toHaveCount(0);
  for (const id of ['dashed', 'dotted']) {
    const outline = drawing(page, id).locator('[data-outline]');
    await expectStroke(outline, RED);
    await expect(outline).not.toHaveCSS('stroke-dasharray', 'none');
  }
  await expectStroke(drawing(page, 'dashed-arrow').locator('[data-line]'), BLUE);
  await expectStroke(drawing(page, 'dashed-arrow').locator('[data-head]'), BLUE);
});

test('a rectangle and an arrow drawn with the mouse are inked; moving keeps the ink', async ({
  page,
}) => {
  await load(page, docWith([]));
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  const drag = async (from: [number, number], to: [number, number]) => {
    await page.mouse.move(box.x + from[0], box.y + from[1]);
    await page.mouse.down();
    await page.mouse.move(box.x + to[0], box.y + to[1], { steps: 6 });
    await page.mouse.up();
  };
  await svg(page).click({ position: { x: 600, y: 500 } });
  await page.keyboard.press('r');
  await drag([100, 100], [280, 220]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('a');
  await drag([340, 160], [520, 240]);
  await page.keyboard.press('Escape');
  const made = await canvas(page).evaluate((el: DevellaCanvas) =>
    (el.getDocument()?.elements ?? []).map((e) => ({
      id: e.id,
      kind: (e as { shape?: string }).shape,
    })),
  );
  const rect = made.find((e) => e.kind === 'rect');
  const drawn = made.find((e) => e.kind === 'arrow');
  if (!rect || !drawn)
    throw new Error(`expected a rectangle and an arrow, got ${JSON.stringify(made)}`);
  const outline = drawing(page, rect.id).locator('[data-outline]');
  await expect(outline).toHaveAttribute('data-ink', '');
  await expect(drawing(page, drawn.id).locator('[data-line][data-ink]')).toHaveCount(1);

  // Moving the rectangle moves its drawing; the ink itself is the same.
  const before = await outline.getAttribute('d');
  await page.keyboard.press('v');
  await drag([190, 110], [190, 330]);
  await frame(page);
  await expect(outline).toHaveAttribute('d', before ?? '');
  await expect(drawing(page, rect.id).locator('[data-shape]')).toHaveAttribute(
    'transform',
    /translate\(1\d\d(\.\d+)? 3\d\d/,
  );
});

// #92: zoomed out below 45%, hand-drawn outlines are drawn as their plain wobbly strokes, without
// shading (the ink can't be seen at that size and costs browsers without a GPU whole frames);
// zoomed back in past 55%, ink again.
test('zoomed out, hand-drawn outlines are plain strokes; zoomed back in, ink again', async ({
  page,
}) => {
  await load(page, scene);
  const zoomTo = async (zoom: number) => {
    await canvas(page).evaluate((el: DevellaCanvas, z) => {
      el.editor?.setViewport({ x: 0, y: 0, zoom: z });
    }, zoom);
    await frame(page);
    await frame(page);
  };
  const handInk = svg(page).locator('[data-id$="-hand"] [data-ink]');
  await expect(handInk).toHaveCount(6); // three boxes, the arrow, the table's frame and its rules

  await zoomTo(0.4);
  await expect(handInk).toHaveCount(0);
  await expect(svg(page).locator('[data-shade]')).toHaveCount(0);
  await expectStroke(drawing(page, 'rect-hand').locator('[data-outline]'), RED);
  await expect(drawing(page, 'arrow-hand').locator('[data-line]')).toHaveCSS('stroke', BLUE);

  await zoomTo(0.5); // between the two lines: still plain
  await expect(handInk).toHaveCount(0);

  await zoomTo(0.6);
  await expect(handInk).toHaveCount(6);
  await expect(svg(page).locator('[data-shade]')).toHaveCount(3);
});
