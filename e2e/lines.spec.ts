import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const textarea = (page: Page) => canvas(page).locator('textarea[data-devella-text-editor]');

const common = { parentId: null, z: 0, locked: false };
const style = {
  font: 'Patrick Hand',
  fontSize: 20,
  color: 'auto',
  align: 'left',
  lineHeight: 1.3,
};

const rect = (id: string, x: number, y: number, rotation = 0) => ({
  ...common,
  id,
  type: 'shape',
  shape: 'rect',
  x,
  y,
  width: 160,
  height: 100,
  rotation,
  stroke: 'auto',
  fill: null,
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
});

const table = (id: string, x: number, name: string) => ({
  ...common,
  id,
  type: 'table',
  x,
  y: 60,
  rotation: 0,
  cells: [
    [name, 'type'],
    [`${name}_id`, 'int'],
    [`${name}_name`, 'text'],
    [`${name}_note`, 'text'],
  ],
  colWidths: [130, 70],
  header: true,
  headerFill: '#e8f3ff',
  stroke: 'auto',
  strokeStyle: 'neat',
  seed: 3,
  style,
});

// Free layout, no sheets, viewport at the origin: a canvas point is a world point.
const docWith = (elements: unknown[]) => ({
  schemaVersion: 2,
  id: 'doc_lines',
  title: 'Lines',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements,
  assets: {},
});

type Binding = { elementId: string; row?: number };
type El = {
  id: string;
  type: string;
  shape?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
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

const byId = async (page: Page, id: string) => {
  const found = (await elements(page)).find((e) => e.id === id);
  if (!found) throw new Error(`no element ${id}`);
  return found;
};

const lines = async (page: Page) =>
  (await elements(page)).filter(
    (e) => e.type === 'shape' && (e.shape === 'line' || e.shape === 'arrow'),
  );

const tool = (page: Page) => canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getTool());

async function load(page: Page, els: unknown[]) {
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, docWith(els));
  await frame(page);
  // Patrick Hand loads on first use, and the editor then draws its text again with new nodes. Wait
  // for that, or a table cell measured meanwhile is swapped out and has no box (seen on busy
  // machines).
  await page.evaluate(() => document.fonts.ready);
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

const startOf = (l: El) => ({ x: l.x, y: l.y });
const endOf = (l: El) => ({ x: l.x + l.width, y: l.y + l.height });

// How far `p` is out along a block's outline grown by the 6 px gap: 1 on it, less inside.
function outlineRatio(b: El, p: { x: number; y: number }) {
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const r = (-b.rotation * Math.PI) / 180;
  const dx = p.x - cx;
  const dy = p.y - cy;
  const lx = dx * Math.cos(r) - dy * Math.sin(r);
  const ly = dx * Math.sin(r) + dy * Math.cos(r);
  return Math.max(Math.abs(lx) / (b.width / 2 + 6), Math.abs(ly) / (b.height / 2 + 6));
}

// The canvas box of the first cell of a table row, as drawn.
async function rowCell(page: Page, table: string, row: number) {
  const cell = svg(page).locator(`[data-id="${table}"] [data-part="${row}:0"]`);
  const box = await cell.boundingBox();
  const origin = await svg(page).boundingBox();
  if (!box || !origin) throw new Error(`row ${row} of ${table} is not drawn`);
  return {
    text: await cell.textContent(),
    x: box.x - origin.x,
    y: box.y - origin.y,
    width: box.width,
    height: box.height,
    centre: [box.x - origin.x + box.width / 2, box.y - origin.y + box.height / 2] as [
      number,
      number,
    ],
  };
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await load(page, []);
});

test('an arrow on a turned block starts on its true edge and stays there when the block moves', async ({
  page,
}) => {
  await load(page, [rect('r', 200, 150, 30)]);
  await click(page, 700, 560); // focus the canvas, so its keys work
  await page.keyboard.press('a');
  expect(await tool(page)).toBe('arrow');
  await drag(page, [280, 200], [640, 420]);
  expect(await tool(page)).toBe('select');
  const [arrow] = await lines(page);
  if (!arrow) throw new Error('no arrow');
  expect(arrow.startBinding).toEqual({ elementId: 'r' });
  expect(arrow.endBinding).toBeUndefined();
  expect(outlineRatio(await byId(page, 'r'), startOf(arrow))).toBeCloseTo(1, 2);

  // Move the block: the end comes along and is still on its (turned) edge.
  await click(page, 280, 200);
  await drag(page, [280, 200], [400, 290]);
  const r = await byId(page, 'r');
  expect(r.x).toBeGreaterThan(280);
  const moved = await byId(page, arrow.id);
  expect(moved.startBinding).toEqual({ elementId: 'r' });
  expect(outlineRatio(r, startOf(moved))).toBeCloseTo(1, 2);
  expect(endOf(moved).x).toBeCloseTo(endOf(arrow).x, 1);
  expect(endOf(moved).y).toBeCloseTo(endOf(arrow).y, 1);
  // The drawn stroke starts there too (a hand-drawn end is nudged by under a pixel).
  await frame(page);
  const d = await svg(page)
    .locator(`[data-id="${arrow.id}"] [data-line]`)
    .first()
    .getAttribute('d');
  const [mx, my] = (d?.match(/^M\s*(-?[\d.]+)[\s,]+(-?[\d.]+)/) ?? []).slice(1).map(Number);
  expect(Math.abs((mx ?? 0) - moved.x)).toBeLessThan(1.5);
  expect(Math.abs((my ?? 0) - moved.y)).toBeLessThan(1.5);
});

test('a line from row 2 of one table to row 1 of another keeps both rows when rows are inserted', async ({
  page,
}) => {
  await load(page, [table('users', 40, 'users'), table('posts', 460, 'posts')]);
  await click(page, 700, 560);
  await page.keyboard.press('l');
  const from = await rowCell(page, 'users', 2);
  const to = await rowCell(page, 'posts', 1);
  await drag(page, from.centre, to.centre);
  const [link] = await lines(page);
  if (!link) throw new Error('no line');
  expect(link.startBinding).toEqual({ elementId: 'users', row: 2 });
  expect(link.endBinding).toEqual({ elementId: 'posts', row: 1 });
  // Row to row is an S-curve, leaving from the sides that face each other.
  expect(link.route).toBe('smooth');
  expect(startOf(link).x).toBeCloseTo(40 + 200 + 6, 0);
  expect(endOf(link).x).toBeCloseTo(460 - 6, 0);

  // A row inserted above each tied row: the ties move down with their rows.
  await canvas(page).evaluate((el: DevellaCanvas) => {
    el.editor?.insertTableRow('users', 1);
    el.editor?.insertTableRow('posts', 1);
  });
  await frame(page);
  const after = await byId(page, link.id);
  expect(after.startBinding).toEqual({ elementId: 'users', row: 3 });
  expect(after.endBinding).toEqual({ elementId: 'posts', row: 2 });
  const fromRow = await rowCell(page, 'users', 3);
  const toRow = await rowCell(page, 'posts', 2);
  expect(fromRow.text).toBe(from.text);
  expect(toRow.text).toBe(to.text);
  // Each end sits at the height of its row's text.
  expect(startOf(after).y).toBeGreaterThan(fromRow.y);
  expect(startOf(after).y).toBeLessThan(fromRow.y + fromRow.height);
  expect(endOf(after).y).toBeGreaterThan(toRow.y);
  expect(endOf(after).y).toBeLessThan(toRow.y + toRow.height);
});

test('each route draws; Alt draws without attaching; a label is typed and undone', async ({
  page,
}) => {
  await load(page, [rect('a', 40, 40), rect('b', 520, 40)]);
  const routes = ['straight', 'curve', 'elbow', 'smooth'] as const;
  for (const [i, route] of routes.entries()) {
    await canvas(page).evaluate(
      (el: DevellaCanvas, r) => el.editor?.setTool('arrow', { route: r }),
      route,
    );
    const y = 200 + i * 80;
    await drag(page, [80, y], [400, y + 50]);
    const drawn = (await lines(page))[i];
    expect(drawn?.route ?? 'straight').toBe(route);
    await frame(page);
    await expect(svg(page).locator(`[data-id="${drawn?.id}"] [data-route="${route}"]`)).toHaveCount(
      1,
    );
  }

  // Block to block attaches; with Alt held it does not.
  await canvas(page).evaluate((el: DevellaCanvas) =>
    el.editor?.setTool('line', { route: 'straight' }),
  );
  await drag(page, [120, 90], [600, 90]);
  const tied = (await lines(page)).at(-1);
  expect(tied).toMatchObject({ startBinding: { elementId: 'a' }, endBinding: { elementId: 'b' } });
  await click(page, 700, 560);
  await page.keyboard.press('l');
  await page.keyboard.down('Alt');
  await drag(page, [120, 70], [600, 70]);
  await page.keyboard.up('Alt');
  const free = (await lines(page)).at(-1);
  expect(free?.id).not.toBe(tied?.id);
  expect(free?.startBinding).toBeUndefined();
  expect(free?.endBinding).toBeUndefined();
  expect(startOf(free as El)).toEqual({ x: 120, y: 70 });

  // A label at the halfway point, by double-click; the stroke is cut around it.
  const id = tied?.id as string;
  const c = await at(page, 300, 90);
  await page.mouse.dblclick(c.x, c.y);
  await expect(textarea(page)).toBeFocused();
  await page.keyboard.type('owns');
  await page.keyboard.press('Escape');
  await expect(textarea(page)).toBeHidden();
  expect((await byId(page, id)).label?.text).toBe('owns');
  await frame(page);
  await expect(svg(page).locator(`[data-id="${id}"] [data-cut]`)).toHaveCount(1);
  await expect(svg(page).locator(`[data-id="${id}"] [data-text]`)).toContainText('owns');

  // The label follows when a block moves: the hole in the stroke stays at the halfway point.
  await click(page, 650, 120);
  await drag(page, [650, 120], [650, 320]);
  expect((await byId(page, 'b')).y).toBeGreaterThan(200);
  await frame(page);
  const moved = await byId(page, id);
  const cut = svg(page).locator(`[data-id="${id}"] [data-cut]`);
  const hole = await cut.evaluate((r) =>
    ['x', 'y', 'width', 'height'].map((k) => Number(r.getAttribute(k))),
  );
  const [hx = 0, hy = 0, hw = 0, hh = 0] = hole;
  expect(hx + hw / 2).toBeCloseTo(moved.x + moved.width / 2, 0);
  expect(hy + hh / 2).toBeCloseTo(moved.y + moved.height / 2, 0);

  // Undo takes back the move, then the label.
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  expect((await byId(page, id)).label).toBeUndefined();
  await frame(page);
  await expect(svg(page).locator(`[data-id="${id}"] [data-cut]`)).toHaveCount(0);
});
