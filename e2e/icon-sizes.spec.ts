import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// Icons as diagram nodes (#262): an icon placed from the Library gets a Size chip in the bubble,
// 32 / 48 / 64 px on its longest side with its proportions kept, one undo step. Lines attach to
// it and follow a new size, and it takes a caption, as any picture does.

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const pictures = (page: Page) => svg(page).locator('image[data-image]');
const bar = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tools' });
const bubble = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Quick settings' });
const sub = (page: Page) => bubble(page).locator('.devella-bar-sub');
const library = (page: Page) => canvas(page).locator('.devella-library');

const PACK = {
  prefix: 'e2e-nodes',
  info: { name: 'E2E Nodes', version: '1.0.0', license: { title: 'MIT License', spdx: 'MIT' } },
  width: 24,
  height: 24,
  icons: {
    server: {
      body: '<rect x="4" y="4" width="16" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/>',
    },
  },
};

const doc = {
  schemaVersion: 2,
  id: 'doc_icon_sizes',
  title: 'Icon sizes',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [
    {
      id: 'box',
      type: 'shape',
      parentId: null,
      x: 120,
      y: 120,
      rotation: 0,
      z: 0,
      locked: false,
      shape: 'rect',
      width: 120,
      height: 80,
      stroke: 'auto',
      fill: null,
      strokeStyle: 'neat',
      wobble: 0,
      seed: 1,
    },
  ],
  assets: {},
};

type El = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  caption?: { text: string };
  startBinding?: { elementId: string };
  endBinding?: { elementId: string };
};

const elements = (page: Page) =>
  canvas(page).evaluate(
    (el: DevellaCanvas) => (el.editor?.getDocument().elements ?? []) as unknown as El[],
  );
const iconOf = async (page: Page) => (await elements(page)).find((e) => e.type === 'image') as El;

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

async function placeIcon(page: Page) {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate(
    (el: DevellaCanvas, { doc, pack }) => {
      el.document = doc;
      for (const p of el.editor?.getIconPacks() ?? []) el.editor?.unregisterIconPack(p.prefix);
      el.editor?.registerIconPack(pack);
    },
    { doc, pack: PACK },
  );
  await frame(page);
  await bar(page).locator('[data-slot="insert"]').click();
  await canvas(page)
    .locator('.devella-tool-menu')
    .getByRole('menuitem', { name: /^Library/ })
    .click();
  await library(page).locator('.devella-library-item').first().click();
  await expect(pictures(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(library(page)).toBeHidden();
}

async function at(page: Page, x: number, y: number) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('no layout');
  return { x: box.x + x, y: box.y + y };
}

async function pickSize(page: Page, size: number) {
  await bubble(page).getByRole('button', { name: 'Size', exact: true }).click();
  await sub(page)
    .getByRole('button', { name: `${size} px` })
    .click();
}

test('the Size chip sizes an icon to 32, 48 or 64 px, proportions kept, one undo step', async ({
  page,
}) => {
  await placeIcon(page);
  const placed = await iconOf(page);
  const centre = { x: placed.x + placed.width / 2, y: placed.y + placed.height / 2 };
  // Selected after placing: the bubble shows the size in use.
  await expect(bubble(page).getByRole('button', { name: 'Size', exact: true })).toHaveText(
    String(Math.round(placed.width)),
  );

  await pickSize(page, 48);
  const sized = await iconOf(page);
  expect([sized.width, sized.height]).toEqual([48, 48]);
  expect(sized.x + 24).toBeCloseTo(centre.x, 5);
  expect(sized.y + 24).toBeCloseTo(centre.y, 5);
  await expect(bubble(page).getByRole('button', { name: 'Size', exact: true })).toHaveText('48');
  await bubble(page).getByRole('button', { name: 'Size', exact: true }).click();
  await expect(sub(page).getByRole('button', { name: '48 px' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await sub(page).getByRole('button', { name: '32 px' }).click();
  expect((await iconOf(page)).width).toBe(32);

  await page.keyboard.press('ControlOrMeta+z');
  expect((await iconOf(page)).width).toBe(48);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await iconOf(page)).width).toBe(placed.width);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(pictures(page)).toHaveCount(0);
});

test('a line attaches to an icon and follows its new size; the icon takes a caption', async ({
  page,
}) => {
  await placeIcon(page);
  await pickSize(page, 64);
  const icon = await iconOf(page);
  const middle = { x: icon.x + 32, y: icon.y + 32 };

  // A line from the box to the icon attaches at both ends.
  await canvas(page).evaluate((el: DevellaCanvas) =>
    el.editor?.setTool('line', { route: 'straight' }),
  );
  const from = await at(page, 180, 160);
  const to = await at(page, middle.x, middle.y);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  const line = (await elements(page)).find((e) => e.type === 'shape' && e.id !== 'box') as El;
  expect(line).toMatchObject({
    startBinding: { elementId: 'box' },
    endBinding: { elementId: icon.id },
  });

  // Sized down to 32, the line's end moves in with the icon's edge.
  await canvas(page).evaluate((el: DevellaCanvas, id) => el.editor?.setSelection([id]), icon.id);
  await pickSize(page, 32);
  const after = (await elements(page)).find((e) => e.id === line.id) as El;
  expect(after.endBinding?.elementId).toBe(icon.id);
  const end = (l: El) => ({ x: l.x + l.width, y: l.y + l.height });
  // The end was on the 64 px icon's edge, now on the 32 px one's: 16 px nearer its middle.
  const gap = (l: El) => Math.hypot(end(l).x - middle.x, end(l).y - middle.y);
  expect(gap(line) - gap(after)).toBeGreaterThan(8);

  // A double-click types a caption under it.
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('select'));
  const centre = await at(page, middle.x, middle.y);
  await page.mouse.dblclick(centre.x, centre.y);
  await page.keyboard.type('API');
  await page.keyboard.press('Escape');
  expect((await iconOf(page)).caption?.text).toBe('API');
});
