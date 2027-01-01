// The settings panel as the prototype has it, per kind of block and for a tool (#145): its title,
// its rows in order, the choice in use pressed in every row, and every row inside the panel's
// width on one line (seven swatches, the five font samples, the text size control).

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const panel = (page: Page) => canvas(page).getByRole('complementary', { name: 'Settings' });
const bubble = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Quick settings' });
const strip = (page: Page) => canvas(page).getByRole('toolbar', { name: 'Tool settings' });
const row = (page: Page, id: string) => panel(page).locator(`[data-row="${id}"]`);

const style = { font: 'Patrick Hand', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 };
const base = { parentId: null, rotation: 0, z: 0, locked: false };
const shape = (id: string, kind: string, y: number, extra: object = {}) => ({
  ...base,
  id,
  type: 'shape',
  shape: kind,
  x: 200,
  y,
  width: 160,
  height: 100,
  stroke: 'auto',
  fill: null,
  strokeStyle: 'neat',
  wobble: 0,
  seed: 1,
  ...extra,
});
const ELEMENTS = [
  {
    ...base,
    id: 't1',
    type: 'text',
    x: 600,
    y: 80,
    text: 'Hi',
    style,
    width: 200,
    autoWidth: false,
  },
  shape('r0', 'rect', 120),
  shape('r1', 'rect', 300, { fill: '#fde4ec', fillStyle: 'hachure' }),
  shape('l1', 'arrow', 480, { height: 0, width: 240 }),
  {
    ...base,
    id: 'n1',
    type: 'note',
    x: 600,
    y: 200,
    text: 'Note',
    style: { ...style, natural: true },
    width: 200,
    minHeight: 100,
    color: '#fff2b8',
    padding: 14,
    pinned: true,
  },
  {
    ...base,
    id: 'd1',
    type: 'todo',
    x: 600,
    y: 380,
    title: 'Plan',
    items: [{ text: 'Write', done: false }],
    width: 280,
    color: '#fff2b8',
    style,
  },
  {
    ...base,
    id: 'b1',
    type: 'table',
    x: 900,
    y: 80,
    cells: [
      ['A', 'B'],
      ['1', '2'],
    ],
    colWidths: [100, 100],
    header: true,
    headerFill: '#e8e2ff',
    stroke: 'auto',
    strokeStyle: 'hand',
    seed: 1,
    style: { ...style, align: 'center' },
  },
  {
    ...base,
    id: 'p1',
    type: 'stroke',
    tool: 'pen',
    x: 200,
    y: 640,
    color: '#f0666b',
    size: 6,
    points: [
      [0, 0, 0.5],
      [80, 10, 0.5],
    ],
  },
  {
    ...base,
    id: 'h1',
    type: 'highlight',
    x: 200,
    y: 720,
    color: '#ffc2d4',
    size: 12,
    opacity: 0.7,
    points: [
      [0, 0],
      [120, 0],
    ],
  },
  {
    ...base,
    id: 'w1',
    type: 'tape',
    x: 0,
    y: 0,
    color: '#f4b6c6',
    size: 36,
    pattern: 'dots',
    seed: 1,
    cover: true,
    points: [
      [600, 600],
      [760, 600],
    ],
  },
];

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect(svg(page)).toBeVisible();
  await canvas(page).evaluate((el: DevellaCanvas, elements) => {
    el.document = {
      schemaVersion: 2,
      id: 'doc_parity',
      title: 'Parity',
      layout: { mode: 'free', notebookGap: 48 },
      viewport: { x: 0, y: 0, zoom: 1 },
      canvas: { color: null, template: 'blank' },
      sheets: [],
      elements,
      assets: {},
    } as never;
  }, ELEMENTS as unknown[]);
});

// Selects `ids` and opens the panel from the bubble's ⋯.
async function open(page: Page, ids: string[]) {
  await canvas(page).evaluate((el: DevellaCanvas, ids) => el.editor?.setSelection(ids), ids);
  await bubble(page).getByRole('button', { name: 'More settings' }).click();
  await expect(panel(page)).toBeVisible();
}

const rows = (page: Page) =>
  panel(page)
    .locator('[data-row]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-row')));

/** The ids of the pressed choices, row by row (`picked` for the custom colour in use). */
/** The px field of each size row (text size, thickness, tape width), by row. */
const pxFields = (page: Page) =>
  panel(page)
    .locator('[data-row]')
    .evaluateAll((els) =>
      Object.fromEntries(
        els.flatMap((el) => {
          const field = el.querySelector<HTMLInputElement>('.devella-px-field');
          return field ? [[el.getAttribute('data-row'), field.value]] : [];
        }),
      ),
    );

const pressed = (page: Page) =>
  panel(page)
    .locator('[data-row]')
    .evaluateAll((els) =>
      Object.fromEntries(
        els.map((el) => [
          el.getAttribute('data-row'),
          [...el.querySelectorAll('[aria-pressed="true"], [data-picked]')].map((b) =>
            b.getAttribute('data-id'),
          ),
        ]),
      ),
    );

/** Rows whose controls wrap onto a second line or reach past the panel's padding. */
const misfits = (page: Page) =>
  panel(page).evaluate((aside) => {
    const body = aside.querySelector('.devella-sp-body') as HTMLElement;
    const box = body.getBoundingClientRect();
    const right = box.right - Number.parseFloat(getComputedStyle(body).paddingRight) + 0.5;
    const bad: string[] = [];
    for (const r of aside.querySelectorAll('[data-row]')) {
      const id = r.getAttribute('data-row') ?? '';
      const controls = [...r.querySelectorAll('button, label, input')].filter(
        (c) => !c.closest('label') || c.tagName === 'LABEL',
      );
      const rects = controls.map((c) => c.getBoundingClientRect()).filter((c) => c.width > 0);
      if (rects.some((c) => c.right > right)) bad.push(`${id}: overflows`);
      const grid = r.querySelector('.devella-sp-grid');
      const lines = new Set(rects.map((c) => Math.round(c.top + c.height / 2)));
      if (!grid && lines.size > 1) bad.push(`${id}: ${lines.size} lines`);
    }
    return bad;
  });

const title = (page: Page) => panel(page).getByRole('heading');

test('a shape without words: Shape first, every row showing what it will use', async ({ page }) => {
  await open(page, ['r0']);
  await expect(title(page)).toHaveText('Shape');
  expect(await rows(page)).toEqual([
    'shape',
    'ink',
    'fill',
    'edges',
    'rotation',
    'font',
    'size',
    'handwriting',
    'align-text',
    'stroke-style',
    'sloppiness',
    'footer',
  ]);
  const on = await pressed(page);
  expect(on).toMatchObject({
    shape: ['shape-rect'],
    ink: ['ink-auto'],
    fill: ['fill-none'],
    edges: ['edges-round'],
    rotation: ['rotate-reset'],
    font: ['font-Patrick Hand'],
    handwriting: ['handwriting-false'],
    'align-text': ['align-text-center'],
    'stroke-style': ['stroke-style-solid'],
    sloppiness: ['sloppiness-neat'],
  });
  await expect(row(page, 'size').locator('input[type="number"]')).not.toHaveValue('');
  await expect(row(page, 'ink')).toContainText('Stroke');
  expect(await misfits(page)).toEqual([]);
  // A choice is kept for the label to come, and shows at once.
  await row(page, 'handwriting').getByRole('button', { name: 'Natural', exact: true }).click();
  await expect(row(page, 'handwriting').locator('[data-id="handwriting-true"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('a filled shape adds Fill style after Edges, with its style pressed', async ({ page }) => {
  await open(page, ['r1']);
  const ids = await rows(page);
  expect(ids.slice(0, 5)).toEqual(['shape', 'ink', 'fill', 'edges', 'fill-style']);
  expect(await pressed(page)).toMatchObject({
    fill: ['fill-#fde4ec'],
    'fill-style': ['fill-style-hachure'],
  });
  expect(await misfits(page)).toEqual([]);
});

test('text, sticky note and to-do list', async ({ page }) => {
  await open(page, ['t1']);
  await expect(title(page)).toHaveText('Text');
  expect(await rows(page)).toEqual([
    'ink',
    'rotation',
    'font',
    'size',
    'handwriting',
    'align-text',
    'format',
    'list',
    'highlight',
    'footer',
  ]);
  expect(await pressed(page)).toMatchObject({
    ink: ['ink-auto'],
    font: ['font-Patrick Hand'],
    handwriting: ['handwriting-false'],
    'align-text': ['align-text-left'],
    list: ['list-none'],
    highlight: ['highlight-none'],
  });
  await expect(row(page, 'size').locator('input[type="number"]')).toHaveValue('24');
  expect(await misfits(page)).toEqual([]);

  await open(page, ['n1']);
  await expect(title(page)).toHaveText('Sticky note');
  expect((await rows(page)).slice(0, 4)).toEqual(['ink', 'attached', 'note-color', 'rotation']);
  expect(await pressed(page)).toMatchObject({
    attached: ['attached-true'],
    'note-color': ['note-color-#fff2b8'],
    handwriting: ['handwriting-true'],
  });
  expect(await misfits(page)).toEqual([]);

  await open(page, ['d1']);
  await expect(title(page)).toHaveText('To-do list');
  expect(await rows(page)).toEqual([
    'ink',
    'card-color',
    'rotation',
    'font',
    'size',
    'handwriting',
    'check-style',
    'highlight',
    'tasks',
    'footer',
  ]);
  expect(await pressed(page)).toMatchObject({
    'card-color': ['card-color-#fff2b8'],
    'check-style': ['check-style-bullet'],
  });
  expect(await misfits(page)).toEqual([]);
});

test('table, line, pen, highlighter and washi tape', async ({ page }) => {
  await open(page, ['b1']);
  await expect(title(page)).toHaveText('Table');
  expect((await rows(page)).slice(0, 3)).toEqual(['ink', 'header-color', 'rotation']);
  await expect(row(page, 'ink')).toContainText('Line and text color');
  expect(await pressed(page)).toMatchObject({
    'header-color': ['header-color-#e8e2ff'],
    'align-text': ['align-text-center'],
    'header-row': ['header-row-true'],
    sloppiness: ['sloppiness-hand'],
  });
  expect(await misfits(page)).toEqual([]);

  await open(page, ['l1']);
  await expect(title(page)).toHaveText('Line');
  expect(await rows(page)).toEqual([
    'ink',
    'line-type',
    'start-head',
    'end-head',
    'route',
    'curve-hint',
    'stroke-style',
    'sloppiness',
    'footer',
  ]);
  expect(await pressed(page)).toMatchObject({
    'line-type': ['line-type-arrow'],
    route: ['route-straight'],
  });
  expect(await misfits(page)).toEqual([]);

  await open(page, ['p1']);
  await expect(title(page)).toHaveText('Pen stroke');
  expect(await rows(page)).toEqual(['ink', 'thickness', 'footer']);
  expect(await pressed(page)).toMatchObject({ ink: ['ink-#f0666b'] });
  expect(await pxFields(page)).toEqual({ thickness: '6' });

  await open(page, ['h1']);
  await expect(title(page)).toHaveText('Highlighter');
  expect(await rows(page)).toEqual(['marker-color', 'marker-thickness', 'footer']);
  expect(await pressed(page)).toMatchObject({
    'marker-color': ['marker-color-#ffc2d4'],
  });
  expect(await pxFields(page)).toEqual({ 'marker-thickness': '12' });

  await open(page, ['w1']);
  await expect(title(page)).toHaveText('Washi tape');
  expect(await rows(page)).toEqual(['cover', 'tape-color', 'pattern', 'tape-width', 'footer']);
  expect(await pressed(page)).toMatchObject({
    cover: ['cover-true'],
    'tape-color': ['tape-color-#f4b6c6'],
    pattern: ['pattern-dots'],
  });
  expect(await pxFields(page)).toEqual({ 'tape-width': '36' });
  expect(await misfits(page)).toEqual([]);
});

// A preset applied from the panel keeps its place in the row (#221), with a mouse and a finger.
async function presetKeepsItsPlace(page: Page, press: 'click' | 'tap') {
  await open(page, ['b1']);
  const header = row(page, 'header-color');
  const swatches = () =>
    header
      .locator('[data-id^="header-color-"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-id')));
  const before = await swatches();
  const green = header.locator('[data-id="header-color-#d5f1e7"]');
  expect(before.indexOf('header-color-#d5f1e7')).toBeGreaterThan(0);
  await green[press]();
  await expect(green).toHaveAttribute('aria-pressed', 'true');
  expect(await swatches()).toEqual(before);
  expect((await pressed(page))['header-color']).toEqual(['header-color-#d5f1e7']);
}

test('a preset colour applied from the panel keeps its place in the row', async ({ page }) => {
  await presetKeepsItsPlace(page, 'click');
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });
  test('a tapped preset colour keeps its place in the row', async ({ page }) => {
    await presetKeepsItsPlace(page, 'tap');
  });
});

test('a mixed selection: every kind’s rows, mixed values pressed nowhere', async ({ page }) => {
  await open(page, ['t1', 'r0']);
  await expect(title(page)).toHaveText('2 elements selected');
  const ids = await rows(page);
  expect(ids.slice(0, 3)).toEqual(['shape', 'ink', 'fill']);
  expect(ids).toEqual(expect.arrayContaining(['font', 'format', 'list', 'sloppiness', 'group']));
  // Left text and a centred label: no alignment is the one in use.
  expect((await pressed(page))['align-text']).toEqual([]);
  expect(await misfits(page)).toEqual([]);
});

test('a tool’s defaults are titled for the next block', async ({ page }) => {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('rect'));
  await strip(page).getByRole('button', { name: 'More settings' }).click();
  await expect(title(page)).toHaveText('New rectangle');
  expect((await rows(page))[0]).toBe('ink');
  expect(await misfits(page)).toEqual([]);
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setTool('pen'));
  await expect(title(page)).toHaveText('Pen');
});

test('another selection starts the panel at its top', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  await open(page, ['b1']);
  const body = panel(page).locator('.devella-sp-body');
  await body.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  expect(await body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setSelection(['r0']));
  await expect(title(page)).toHaveText('Shape');
  expect(await body.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(row(page, 'shape')).toBeInViewport();
});
