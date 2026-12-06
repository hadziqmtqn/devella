import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const overlay = (page: Page) => svg(page).locator('[data-layer="overlay"]');
// Text boxes and sticky notes are typed in the rich text surface.
const textarea = (page: Page) => canvas(page).locator('[data-devella-rich]');

// Free layout, no sheets, viewport at the origin: a canvas point is a world point.
const empty = {
  schemaVersion: 2,
  id: 'doc_text',
  title: 'Text blocks',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [],
  assets: {},
};

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const elements = (page: Page) =>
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

// Where a handle is drawn, in canvas coordinates.
async function handle(page: Page, name: string) {
  const node = overlay(page).locator(`[data-handle="${name}"]`);
  await expect(node).toHaveCount(1);
  return [Number(await node.getAttribute('cx')), Number(await node.getAttribute('cy'))] as [
    number,
    number,
  ];
}

// The lines a block draws.
const lines = (page: Page, id: string) =>
  svg(page).locator(`[data-id="${id}"] [data-text] tspan`).allTextContents();

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, empty);
  await frame(page);
});

test('T and a click make a text box; typing and Esc commit it; one undo takes it back', async ({
  page,
}) => {
  await click(page, 600, 500); // focus the canvas, so its keys work
  await page.keyboard.press('t');
  expect(await tool(page)).toBe('text');
  await click(page, 200, 200);
  await expect(textarea(page)).toBeVisible();
  await expect(textarea(page)).toBeFocused();
  expect(await tool(page)).toBe('select');

  // Letters that are shortcuts type, and Backspace deletes a letter, not the block.
  await page.keyboard.type('Hello world tnv');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  expect(await tool(page)).toBe('select');
  const [typed] = await elements(page);
  expect(typed).toMatchObject({ type: 'text', text: 'Hello world', autoWidth: true });

  await page.keyboard.press('Escape');
  await expect(textarea(page)).toBeHidden();
  await frame(page);
  expect(await lines(page, typed.id)).toEqual(['Hello world']);
  // Committed and selected: the drawn text sits where the textarea showed it.
  await expect(overlay(page).locator(`[data-selected="${typed.id}"]`)).toHaveCount(1);

  await page.keyboard.press('ControlOrMeta+z');
  expect(await elements(page)).toEqual([]);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  expect(await elements(page)).toMatchObject([{ text: 'Hello world' }]);
});

test('the textarea lies over the block in its font, size and colour', async ({ page }) => {
  await canvas(page).evaluate((el: DevellaCanvas) => {
    el.editor?.setViewport({ x: 30, y: 20, zoom: 1.5 });
    el.editor?.setTool('text', { font: 'Caveat', fontSize: 30, color: '#c2410c' });
  });
  await click(page, 200, 200);
  await expect(textarea(page)).toBeFocused();
  await page.keyboard.type('Aligned');
  const style = await textarea(page).evaluate((el) => {
    const s = getComputedStyle(el);
    return { font: s.fontFamily, size: s.fontSize, color: s.color };
  });
  expect(style.font).toMatch(/^"?Caveat"?,/);
  expect(style.size).toBe('45px');
  expect(style.color).toBe('rgb(194, 65, 12)');
  // At the block's place on screen: (world × zoom + pan), from the canvas's corner.
  const area = await textarea(page).boundingBox();
  const canvasBox = await svg(page).boundingBox();
  const [typed] = await elements(page);
  expect(area?.x).toBeCloseTo((canvasBox?.x ?? 0) + typed.x * 1.5 + 30, 0);
  expect(area?.y).toBeCloseTo((canvasBox?.y ?? 0) + typed.y * 1.5 + 20, 0);
  await page.keyboard.press('Escape');
  // And over the drawn text (whose box is the glyphs', so only roughly the same). Whenever a font
  // finishes loading, the editor measures text again and draws it in a new node (#83); a box read
  // while the node is swapped is null (#120). So the box is read again until it is there.
  const text = svg(page).locator(`[data-id="${typed.id}"] [data-text]`);
  await expect(async () => {
    const drawn = await text.boundingBox();
    expect(drawn).not.toBeNull();
    expect(Math.abs((drawn?.x ?? 0) - (area?.x ?? 0))).toBeLessThan(10);
    expect(Math.abs((drawn?.y ?? 0) - (area?.y ?? 0))).toBeLessThan(12);
  }).toPass({ timeout: 5000 });
});

test('typing into another block straight away selects that one', async ({ page }) => {
  await canvas(page).evaluate((el: DevellaCanvas) => {
    const style = {
      font: 'Patrick Hand',
      fontSize: 24,
      color: 'auto',
      align: 'left',
      lineHeight: 1.3,
    };
    const common = {
      parentId: null,
      rotation: 0,
      locked: false,
      style,
      width: 100,
      autoWidth: true,
    };
    el.load({
      ...el.getDocument(),
      elements: [
        { ...common, id: 'one', type: 'text', x: 100, y: 100, z: 1, text: 'One' },
        { ...common, id: 'two', type: 'text', x: 100, y: 200, z: 2, text: 'Two' },
      ],
    });
    el.editor?.editText('one');
    el.editor?.editText('two');
  });
  await expect(textarea(page)).toHaveText('Two');
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getSelection())).toEqual([
    'two',
  ]);
});

test('an empty text box is removed when typing ends', async ({ page }) => {
  await click(page, 600, 500);
  await page.keyboard.press('t');
  await click(page, 200, 200);
  await expect(textarea(page)).toBeFocused();
  await page.keyboard.press('Escape');
  expect(await elements(page)).toEqual([]);
  // Nothing to undo either.
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.undo())).toBe(false);
});

test('N makes a sticky note; a click outside commits; colours and the pin come from setTool', async ({
  page,
}) => {
  await click(page, 600, 500);
  await page.keyboard.press('n');
  await click(page, 124, 124);
  await expect(textarea(page)).toBeFocused();
  await page.keyboard.type('Buy milk and bread for the weekend');
  await click(page, 700, 520);
  await expect(textarea(page)).toBeHidden();
  const [note] = await elements(page);
  expect(note).toMatchObject({
    type: 'note',
    x: 100,
    y: 100,
    width: 230,
    color: '#fff2b8',
    text: 'Buy milk and bread for the weekend',
  });
  const card = svg(page).locator(`[data-id="${note.id}"]`);
  await expect(card.locator('[data-note]')).toHaveAttribute('fill', '#fff2b8');
  await expect(card.locator('[data-tape]')).toHaveCount(1);
  expect((await lines(page, note.id)).length).toBeGreaterThan(1);

  await canvas(page).evaluate((el: DevellaCanvas) =>
    el.editor?.setTool('note', { color: '#fde4ec', pinned: true }),
  );
  await click(page, 474, 124);
  await expect(textarea(page)).toBeFocused();
  await page.keyboard.type('Pinned');
  await page.keyboard.press('Escape');
  const pinned = (await elements(page))[1];
  expect(pinned).toMatchObject({ color: '#fde4ec', pinned: true, text: 'Pinned' });
  await expect(svg(page).locator(`[data-id="${pinned.id}"] [data-pin]`)).toHaveCount(1);
  await expect(svg(page).locator(`[data-id="${pinned.id}"] [data-note]`)).toHaveAttribute(
    'fill',
    '#fde4ec',
  );
});

test('a double-click makes a text box, and types into one that is there', async ({ page }) => {
  const p = await at(page, 150, 150);
  await page.mouse.dblclick(p.x, p.y);
  await expect(textarea(page)).toBeFocused();
  await page.keyboard.type('First');
  await page.keyboard.press('Escape');
  const [block] = await elements(page);
  expect(block).toMatchObject({ type: 'text', text: 'First' });

  // Back in: the caret goes to the end.
  const q = await at(page, 160, 150);
  await page.mouse.dblclick(q.x, q.y);
  await expect(textarea(page)).toHaveText('First');
  await page.keyboard.type(' and second');
  await page.keyboard.press('Escape');
  expect(await elements(page)).toMatchObject([{ id: block.id, text: 'First and second' }]);
  // Enter types into the selected block too.
  await page.keyboard.press('Enter');
  await expect(textarea(page)).toBeFocused();
  await page.keyboard.press('Escape');
});

test('a text box moves and resizes with the selection, and comes back after a reload', async ({
  page,
}) => {
  await click(page, 600, 500);
  await page.keyboard.press('t');
  await click(page, 100, 120);
  await expect(textarea(page)).toBeFocused();
  await page.keyboard.type('Remember to water the plants');
  await page.keyboard.press('Escape');
  const [block] = await elements(page);
  await frame(page);

  // Move: drag the text.
  await drag(page, [130, 120], [230, 220]);
  expect((await elements(page))[0]).toMatchObject({ x: block.x + 100, y: block.y + 100 });
  await frame(page); // the handles follow on the next frame

  // A side handle sets a width: the text wraps from then on.
  const e = await handle(page, 'e');
  await drag(page, e, [360, e[1]]);
  const resized = (await elements(page))[0];
  expect(resized.autoWidth).toBe(false);
  expect(resized.width).toBeCloseTo(160, -1);
  await frame(page);
  expect((await lines(page, block.id)).length).toBeGreaterThan(1);

  // Autosave keeps it.
  await expect
    .poll(async () => {
      const saved = await page.evaluate(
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
                resolve(get.result?.document?.elements?.[0] ?? null);
              };
            };
          }),
      );
      return saved;
    })
    .toMatchObject({ width: resized.width, autoWidth: false });
  await page.reload();
  await expect(svg(page)).toHaveCount(1);
  await expect.poll(() => elements(page)).toMatchObject([{ id: block.id, width: resized.width }]);
  await frame(page);
  expect((await lines(page, block.id)).join(' ')).toBe('Remember to water the plants');
});
