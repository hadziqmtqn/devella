import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const textarea = (page: Page) => canvas(page).locator('textarea[data-devella-text-editor]');

// Free layout, no sheets, viewport at the origin: a canvas point is a world point.
const empty = {
  schemaVersion: 2,
  id: 'doc_todo',
  title: 'To-do lists',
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

const items = async (page: Page) => (await elements(page))[0]?.items ?? [];

async function click(page: Page, x: number, y: number) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.click(box.x + x, box.y + y);
}

// Clicks the middle of a part of the drawn list, as a person aiming at it would.
// Where a part of the drawn list is on the page. The scene redraws a changed list, and every list
// once its font has loaded, so the part is looked up again until it is there.
async function boxOf(page: Page, selector: string) {
  const node = svg(page).locator(selector);
  let box = null as Awaited<ReturnType<typeof node.boundingBox>>;
  await expect
    .poll(async () => {
      box = await node.boundingBox();
      return box;
    })
    .not.toBeNull();
  if (!box) throw new Error(`${selector} is not drawn`);
  return box;
}

// Clicks the middle of a part of the drawn list, then waits for the redraw.
async function press(page: Page, selector: string) {
  const box = await boxOf(page, selector);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await frame(page);
}

// Puts the caret in the textarea (Home and End don't move it on every platform).
const caret = (page: Page, at: number | 'end') =>
  textarea(page).evaluate((el: HTMLTextAreaElement, at) => {
    const i = at === 'end' ? el.value.length : at;
    el.setSelectionRange(i, i);
  }, at);

const count = (page: Page) => svg(page).locator('[data-todo-count]');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, empty);
  await frame(page);
});

test('make a list, add items, tick them, undo, and keep it after a reload', async ({ page }) => {
  await click(page, 700, 500); // focus the canvas, so its keys work
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('todo'));
  await click(page, 120, 100);
  await expect(textarea(page)).toBeFocused();
  await expect(textarea(page)).toHaveAttribute('aria-label', 'Task 1');

  // Enter starts the next item.
  await page.keyboard.type('Milk');
  await page.keyboard.press('Enter');
  await expect(textarea(page)).toHaveAttribute('aria-label', 'Task 2');
  await page.keyboard.type('Eggs');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Bread');
  await page.keyboard.press('Escape');
  await expect(textarea(page)).toBeHidden();
  const [list] = await elements(page);
  expect(list).toMatchObject({
    type: 'todo',
    title: 'To-do list',
    items: [
      { text: 'Milk', done: false },
      { text: 'Eggs', done: false },
      { text: 'Bread', done: false },
    ],
  });
  await frame(page);
  await expect(count(page)).toHaveText('0/3');
  await expect(svg(page).locator('[data-todo-item]')).toHaveText(['Milk', 'Eggs', 'Bread']);

  // Tick two: the progress bar fills to two thirds.
  await press(page, '[data-todo-check="0"]');
  await press(page, '[data-todo-check="2"]');
  expect((await items(page)).map((item: { done: boolean }) => item.done)).toEqual([
    true,
    false,
    true,
  ]);
  await expect(count(page)).toHaveText('2/3');
  await expect(svg(page).locator('[data-todo-progress]')).toHaveAttribute('data-done', '2');
  const track = await svg(page).locator('[data-todo-progress] rect').first().boundingBox();
  const bar = await svg(page).locator('[data-todo-bar]').boundingBox();
  expect((bar?.width ?? 0) / (track?.width ?? 1)).toBeCloseTo(2 / 3, 1);

  // A tick is one undo step.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(count(page)).toHaveText('1/3');
  expect((await items(page))[2].done).toBe(false);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(count(page)).toHaveText('2/3');
  // And again to open it.
  await press(page, '[data-todo-check="2"]');
  await expect(count(page)).toHaveText('1/3');

  // "+ Add task" adds an item to type in.
  await press(page, '[data-todo-add]');
  await expect(textarea(page)).toBeFocused();
  await expect(textarea(page)).toHaveAttribute('aria-label', 'Task 4');
  await page.keyboard.type('Tea');
  await page.keyboard.press('Escape');
  await expect(count(page)).toHaveText('1/4');

  // Autosave keeps it.
  await expect
    .poll(async () =>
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
                resolve(get.result?.document?.elements?.[0]?.items ?? null);
              };
            };
          }),
      ),
    )
    .toHaveLength(4);
  await page.reload();
  await expect(svg(page)).toHaveCount(1);
  await expect.poll(() => items(page)).toHaveLength(4);
  await frame(page);
  await expect(count(page)).toHaveText('1/4');
  await expect(svg(page).locator('[data-todo-item]')).toHaveText(['Milk', 'Eggs', 'Bread', 'Tea']);
  await expect(svg(page).locator(`[data-id="${list.id}"] [data-todo-check="0"]`)).toHaveAttribute(
    'data-done',
    '',
  );
});

test('typing edits a line: Backspace joins items, Enter on an empty item ends', async ({
  page,
}) => {
  await canvas(page).evaluate((el: DevellaCanvas) => {
    el.document = {
      ...el.getDocument(),
      elements: [
        {
          id: 'list',
          type: 'todo',
          parentId: null,
          x: 100,
          y: 100,
          rotation: 0,
          z: 0,
          locked: false,
          title: 'Plan',
          items: [
            { text: 'Write', done: false },
            { text: 'Test', done: false },
          ],
          width: 280,
          color: '#fff2b8',
          style: {
            font: 'Patrick Hand',
            fontSize: 24,
            color: 'auto',
            align: 'left',
            lineHeight: 1.3,
          },
          checkStyle: 'box',
        },
      ],
    } as never;
  });
  await frame(page);
  // A double-click on an item types into it.
  const item = await boxOf(page, '[data-todo-item="1"]');
  await page.mouse.dblclick(item.x + 2, item.y + item.height / 2);
  await expect(textarea(page)).toBeFocused();
  await expect(textarea(page)).toHaveValue('Test');
  await expect(textarea(page)).toHaveAttribute('aria-label', 'Task 2');
  await caret(page, 0);
  await page.keyboard.press('Backspace');
  await expect(textarea(page)).toHaveValue('WriteTest');
  expect((await items(page)).map((i: { text: string }) => i.text)).toEqual(['WriteTest']);
  await caret(page, 'end');
  await page.keyboard.press('Enter');
  await expect(textarea(page)).toHaveAttribute('aria-label', 'Task 2');
  await page.keyboard.press('Enter'); // on the empty item: done
  await expect(textarea(page)).toBeHidden();
  expect((await items(page)).map((i: { text: string }) => i.text)).toEqual(['WriteTest']);
  // The whole edit is one undo step.
  await page.keyboard.press('ControlOrMeta+z');
  expect((await items(page)).map((i: { text: string }) => i.text)).toEqual(['Write', 'Test']);
});
