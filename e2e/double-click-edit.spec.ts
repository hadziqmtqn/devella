// A double-click right on letters, or on an empty line, of a block already there starts typing in
// it (#186). The prototype found this failing in Safari only: the node under the pointer was
// redrawn after the first click and WebKit lost the second. Checked in every engine.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const style = { font: 'Patrick Hand', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 };
const base = { parentId: null, rotation: 0, z: 0, locked: false };
const elements = [
  // Three lines, the middle one empty.
  {
    ...base,
    id: 't1',
    type: 'text',
    x: 100,
    y: 100,
    text: 'Hello world\n\nthird line',
    style,
    width: 260,
    autoWidth: false,
  },
  {
    ...base,
    id: 'n1',
    type: 'note',
    x: 500,
    y: 100,
    text: 'Sticky words',
    style,
    width: 220,
    minHeight: 120,
    color: '#fff3c4',
    padding: 14,
  },
  {
    ...base,
    id: 'd1',
    type: 'todo',
    x: 100,
    y: 400,
    title: 'Plan',
    items: [{ text: 'draft', done: false }],
    width: 280,
    color: '#ffffff',
    style,
  },
];

const canvas = (page: Page) => page.locator('devella-canvas');
const typing = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => el.editor?.getActivity().typing ?? null);

// The centre of the first drawn glyphs of block `id`'s text containing `words`, on screen.
const wordsAt = (page: Page, id: string, words: string) =>
  canvas(page).evaluate(
    (el, [id, words]) => {
      const block = el.shadowRoot?.querySelector(`[data-id="${id}"]`);
      const text = [...(block?.querySelectorAll('tspan, text') ?? [])].find((t) =>
        t.textContent?.includes(words),
      );
      const r = text?.getBoundingClientRect();
      return r ? { x: r.left + Math.min(20, r.width / 2), y: r.top + r.height / 2 } : null;
    },
    [id, words] as const,
  );

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await canvas(page).evaluate((el: DevellaCanvas, elements) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    editor.load({ ...editor.getDocument(), elements, viewport: { x: 0, y: 0, zoom: 1 } } as never);
  }, elements);
  // Drawn on the next frame.
  await expect
    .poll(() =>
      canvas(page).evaluate((el) => el.shadowRoot?.querySelectorAll('[data-id="d1"]').length),
    )
    .toBe(1);
});

for (const [id, words] of [
  ['t1', 'Hello'],
  ['n1', 'Sticky'],
  ['d1', 'draft'],
] as const) {
  test(`a double-click on the letters of ${id} starts typing in it`, async ({ page }) => {
    const at = await wordsAt(page, id, words);
    expect(at).not.toBeNull();
    if (!at) return;
    await page.mouse.dblclick(at.x, at.y);
    await expect.poll(() => typing(page)).toBe(id);
  });
}

test('a double-click on an empty line of a text box starts typing in it', async ({ page }) => {
  const first = await wordsAt(page, 't1', 'Hello');
  const third = await wordsAt(page, 't1', 'third');
  expect(first && third).toBeTruthy();
  if (!first || !third) return;
  await page.mouse.dblclick(first.x, (first.y + third.y) / 2);
  await expect.poll(() => typing(page)).toBe('t1');
});
