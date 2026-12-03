import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const textarea = (page: Page) => canvas(page).locator('textarea[data-devella-text-editor]');

// Free layout, no sheets, viewport at the origin: a canvas point is a world point.
const empty = {
  schemaVersion: 2,
  id: 'doc_shapes',
  title: 'Shapes',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [],
  assets: {},
};

type Shape = {
  id: string;
  shape: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label?: { text: string };
};

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const elements = (page: Page): Promise<Shape[]> =>
  canvas(page).evaluate((el: DevellaCanvas) =>
    JSON.parse(JSON.stringify(el.getDocument()?.elements ?? [])),
  );

const tool = (page: Page) => canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getTool());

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
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}

// What a shape draws: its kind, whether it has an outline, and its label's lines.
async function drawn(page: Page, id: string) {
  const group = svg(page).locator(`[data-id="${id}"] [data-shape]`);
  await expect(group).toHaveCount(1);
  return {
    kind: await group.getAttribute('data-shape'),
    outline: await group.locator('[data-outline]').getAttribute('d'),
    label: await group.locator('[data-text] tspan').allTextContents(),
  };
}

// The first element in the autosaved document, once it matches.
const saved = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open('devella-autosave', 1);
        open.onsuccess = () => {
          const get = open.result
            .transaction('documents')
            .objectStore('documents')
            .get('playground');
          get.onsuccess = () => {
            open.result.close();
            resolve(get.result?.document?.elements ?? null);
          };
        };
      }),
  );

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, empty);
  await frame(page);
});

test('R, O and D draw each shape; it is labelled, changes kind, undoes and comes back after a reload', async ({
  page,
}) => {
  await click(page, 700, 560); // focus the canvas, so its keys work
  const kinds = [
    { key: 'r', kind: 'rect', to: 'ellipse', at: [60, 60] as [number, number] },
    { key: 'o', kind: 'ellipse', to: 'diamond', at: [300, 60] as [number, number] },
    { key: 'd', kind: 'diamond', to: 'rect', at: [540, 60] as [number, number] },
  ];
  for (const [i, s] of kinds.entries()) {
    await page.keyboard.press(s.key);
    expect(await tool(page)).toBe(s.kind);
    await drag(page, s.at, [s.at[0] + 200, s.at[1] + 120]);
    // The select tool comes back with the new shape selected.
    expect(await tool(page)).toBe('select');
    const shape = (await elements(page))[i] as Shape;
    expect(shape).toMatchObject({ shape: s.kind, x: s.at[0], y: s.at[1], width: 200, height: 120 });
    await frame(page);
    expect(await drawn(page, shape.id)).toMatchObject({ kind: s.kind, label: [] });

    // The first label by double-click, the others by Enter on the selected shape.
    if (i === 0) {
      const c = await at(page, s.at[0] + 100, s.at[1] + 60);
      await page.mouse.dblclick(c.x, c.y);
    } else {
      await page.keyboard.press('Enter');
    }
    await expect(textarea(page)).toBeFocused();
    await page.keyboard.type(`Step ${i + 1}`);
    await page.keyboard.press('Escape');
    await expect(textarea(page)).toBeHidden();
    await frame(page);
    expect((await drawn(page, shape.id)).label).toEqual([`Step ${i + 1}`]);
  }

  // Each shape changes kind and keeps its label; one undo takes back the last change.
  const ids = (await elements(page)).map((e) => e.id);
  for (const [i, s] of kinds.entries()) {
    await canvas(page).evaluate(
      (el: DevellaCanvas, [id, to]) => el.editor?.updateShapes({ shape: to as 'rect' }, [id]),
      [ids[i] as string, s.to] as const,
    );
  }
  await frame(page);
  for (const [i, s] of kinds.entries()) {
    expect(await drawn(page, ids[i] as string)).toMatchObject({
      kind: s.to,
      label: [`Step ${i + 1}`],
    });
  }
  await page.keyboard.press('ControlOrMeta+z');
  await frame(page);
  expect((await drawn(page, ids[2] as string)).kind).toBe('diamond');
  expect((await drawn(page, ids[1] as string)).kind).toBe('diamond');

  // Autosave keeps them.
  const expected = [
    { shape: 'ellipse', label: { text: 'Step 1' } },
    { shape: 'diamond', label: { text: 'Step 2' } },
    { shape: 'diamond', label: { text: 'Step 3' } },
  ];
  await expect.poll(() => saved(page)).toMatchObject(expected);
  const before = await Promise.all(ids.map((id) => drawn(page, id)));
  await page.reload();
  await expect(svg(page)).toHaveCount(1);
  await expect.poll(() => elements(page)).toMatchObject(expected);
  await frame(page);
  // Hand-drawn outlines are seeded, so they come back the same.
  expect(await Promise.all(ids.map((id) => drawn(page, id)))).toEqual(before);
});

test('Shift keeps a drawn shape square; a click makes one of the default size', async ({
  page,
}) => {
  await click(page, 700, 560);
  await page.keyboard.press('r');
  const a = await at(page, 100, 100);
  const b = await at(page, 260, 180);
  await page.keyboard.down('Shift');
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  expect((await elements(page))[0]).toMatchObject({ x: 100, y: 100, width: 160, height: 160 });

  await page.keyboard.press('o');
  await click(page, 500, 300);
  expect((await elements(page))[1]).toMatchObject({
    shape: 'ellipse',
    x: 415,
    y: 245,
    width: 170,
    height: 110,
  });
});

test('a press on the empty corner of an ellipse does not select it', async ({ page }) => {
  await click(page, 700, 560);
  await page.keyboard.press('o');
  await drag(page, [100, 100], [300, 220]);
  await click(page, 700, 560); // clear the selection
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getSelection())).toEqual([]);
  await click(page, 106, 106);
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getSelection())).toEqual([]);
  await click(page, 200, 160);
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getSelection().length)).toBe(
    1,
  );
});
