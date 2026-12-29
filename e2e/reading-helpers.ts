// What the reading mode specs share: a notebook of two pages or more, an editor of a given size, and where
// the page being read, the bar and the watermark are.

import { expect, type Page } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

export type Insets = {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
  safeArea?: boolean;
};
type Ui = DevellaCanvas['ui'];

export const canvas = (page: Page) => page.locator('devella-canvas');
export const PAGE = { width: 794, height: 1123 };

const sheet = (id: string, name: string, order: number) => ({
  id,
  name,
  x: order * 900,
  y: 0,
  ...PAGE,
  paper: { color: '#fffdf9', template: 'blank', spacing: 24, lineColor: '#e2e5ee' },
  order,
});
/** A notebook of `pages` pages, p1 on; every other one has a long name. */
const notebook = (pages: number) => ({
  schemaVersion: 2,
  id: 'doc_reading_insets',
  title: 'Reading',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 40, y: 40, zoom: 0.5 },
  canvas: { color: null, template: 'blank' },
  sheets: Array.from({ length: pages }, (_, i) =>
    sheet(`p${i + 1}`, i % 2 ? 'A page with a name too long for the bar' : 'Intro', i),
  ),
  elements: [],
  assets: {},
});

export async function open(
  page: Page,
  [width, height]: readonly [number, number],
  {
    insets,
    ui,
    toolbar = true,
    pages = 2,
  }: { insets?: Insets; ui?: Ui; toolbar?: boolean; pages?: number } = {},
) {
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await expect(canvas(page).locator('[data-devella-watermark]')).toBeVisible();
  // The watermark's font may land late and widen it.
  await page.evaluate(() => document.fonts.ready);
  await canvas(page).evaluate(
    (el: DevellaCanvas, [doc, options, tools]) => {
      if (options || !tools) {
        // `ui` and `toolbar` are read when the element joins the page.
        const parent = el.parentNode;
        el.remove();
        el.ui = options;
        el.toolbar = tools;
        parent?.append(el);
      }
      el.document = doc;
    },
    [notebook(pages), ui, toolbar] as const,
  );
  if (insets) await setInsets(page, insets);
}

export const setInsets = (page: Page, insets: Insets) =>
  canvas(page).evaluate((el: DevellaCanvas, value) => el.editor?.setUiInsets(value), insets);

/**
 * Where the page being read, the bar and the watermark are, px from the editor's corner. `enter` starts
 * reading first, in the same task: what is measured is what the first frame draws.
 */
export const measure = (page: Page, enter?: 'enter') =>
  canvas(page).evaluate((el: DevellaCanvas, start) => {
    const { editor } = el;
    if (!editor) throw new Error('no editor');
    if (start) editor.enterReadingMode('p1');
    const { sheets, viewport } = editor.getDocument();
    const read = sheets.find((s) => s.id === editor.getReadingPage()?.id) ?? sheets[0];
    if (!read) throw new Error('no page');
    const bar = el.shadowRoot?.querySelector<HTMLElement>('.devella-read');
    const box = bar?.getBoundingClientRect();
    const mark = el.shadowRoot?.querySelector('[data-devella-watermark]')?.getBoundingClientRect();
    const left = viewport.x + read.x * viewport.zoom;
    const top = viewport.y + read.y * viewport.zoom;
    return {
      left,
      top,
      right: left + read.width * viewport.zoom,
      bottom: top + read.height * viewport.zoom,
      zoom: viewport.zoom,
      bar: box?.width
        ? { left: box.left, right: box.right, top: box.top, bottom: box.bottom }
        : null,
      lifted: bar?.hasAttribute('data-lifted') ?? false,
      side: bar?.hasAttribute('data-side') ?? false,
      watermark: { left: mark?.left ?? 0, top: mark?.top ?? 0 },
    };
  }, enter);

export const settled = async (page: Page) => {
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  return measure(page);
};
