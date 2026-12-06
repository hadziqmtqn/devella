import { expect, test } from '@playwright/test';
import { type Case, canvas, type Doc, expectExportMatchesScreen, FONTS } from './export-compare';

// Export matches the screen (#32): the same area is taken from the screen at zoom 1, with the
// editor's UI hidden, and exported as a PNG at the screen's pixel ratio (1, and 2 as on a Retina
// screen and as the export dialog's default), and the two pictures are compared pixel by pixel in
// the browser. Live, in every engine, so no reference images are kept: what is
// checked is that an export draws what the canvas draws.

const common = { rotation: 0, z: 0, locked: false };
const style = (font = 'Patrick Hand', fontSize = 24, color = 'auto') => ({
  font,
  fontSize,
  color,
  align: 'left',
  lineHeight: 1.3,
});

/** Every kind of block the comparison covers, on `parentId` (a page, or null for the canvas). */
function blocks(parentId: string | null, prefix: string): Doc[] {
  let z = 0;
  const el = (fields: Doc): Doc => ({ ...common, parentId, z: z++, ...fields });
  return [
    ...FONTS.map((font, i) =>
      el({
        id: `${prefix}-font-${i}`,
        type: 'text',
        x: 32,
        y: 28 + i * 44,
        text: `${font}: quick brown fox`,
        style: style(font),
        width: 300,
        autoWidth: false,
      }),
    ),
    el({
      id: `${prefix}-note`,
      type: 'note',
      x: 360,
      y: 32,
      width: 160,
      minHeight: 120,
      color: '#fde68a',
      padding: 14,
      text: 'Sticky **note** with auto ink',
      style: style('Patrick Hand', 20),
    }),
    el({
      id: `${prefix}-shape`,
      type: 'shape',
      shape: 'rect',
      x: 360,
      y: 200,
      width: 150,
      height: 90,
      rotation: 18,
      stroke: 'auto',
      fill: '#bfdbfe',
      fillStyle: 'solid',
      strokeStyle: 'hand',
      wobble: 1,
      seed: 7,
    }),
    el({
      id: `${prefix}-turned`,
      type: 'text',
      x: 40,
      y: 260,
      rotation: -9,
      text: 'Turned text box',
      style: style('Caveat', 30),
      width: 240,
      autoWidth: false,
    }),
    el({
      id: `${prefix}-table`,
      type: 'table',
      x: 32,
      y: 340,
      cells: [
        ['Name', 'Qty'],
        ['Apples', '3'],
        ['Pears', '12'],
      ],
      colWidths: [140, 80],
      header: true,
      headerFill: '#ede9fe',
      stroke: 'auto',
      strokeStyle: 'neat',
      seed: 3,
      style: style('Patrick Hand', 18),
    }),
    el({
      id: `${prefix}-stroke`,
      type: 'stroke',
      tool: 'pen',
      color: '#2563eb',
      size: 4,
      x: 300,
      y: 380,
      points: Array.from({ length: 40 }, (_, i) => [
        i * 5,
        Math.sin(i / 4) * 24,
        0.4 + 0.3 * Math.sin(i / 7),
      ]),
    }),
    el({
      id: `${prefix}-highlight`,
      type: 'highlight',
      color: '#facc15',
      size: 18,
      opacity: 0.4,
      x: 30,
      y: 50,
      points: [
        [0, 0],
        [120, 2],
        [240, 0],
      ],
    }),
  ];
}

const sheet = (id: string, paper: Doc, x = 0) => ({
  id,
  name: id,
  x,
  y: 0,
  width: 560,
  height: 520,
  paper: { spacing: 32, ...paper },
  order: 0,
});

const CASES: Case[] = [
  {
    name: 'a lined light page',
    scope: 'page',
    sheet: 'light',
    doc: {
      canvas: { color: null, template: 'blank' },
      sheets: [sheet('light', { color: '#fffdf9', template: 'lined', lineColor: '#d8d4e8' })],
      elements: blocks('light', 'l'),
    },
  },
  {
    // The screen's watermark follows the desk under the window's corner, an export's the paper
    // under the frame's: with the dark theme both are dark, so both draw light ink.
    name: 'a dark grid page',
    scope: 'page',
    sheet: 'dark',
    theme: 'dark',
    doc: {
      canvas: { color: null, template: 'blank' },
      sheets: [sheet('dark', { color: '#26233a', template: 'grid', lineColor: '#4a4560' })],
      elements: blocks('dark', 'd'),
    },
  },
  {
    name: 'loose blocks on the dark canvas',
    scope: 'canvas',
    theme: 'dark',
    doc: {
      canvas: { color: null, template: 'blank' },
      sheets: [],
      elements: blocks(null, 'c'),
    },
  },
  {
    name: 'a grid canvas with loose blocks beside a dark Cornell page',
    scope: 'canvas',
    theme: 'light',
    doc: {
      canvas: { color: null, template: 'grid' },
      sheets: [
        sheet('cornell', { color: '#1f2937', template: 'cornell', lineColor: '#475569' }, 600),
      ],
      elements: [...blocks(null, 'g'), ...blocks('cornell', 'k')],
    },
  },
  {
    name: 'a dark dotted canvas of its own colour',
    scope: 'canvas',
    doc: {
      canvas: { color: '#1e293b', template: 'dot' },
      sheets: [],
      elements: blocks(null, 'o'),
    },
  },
];

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(canvas(page).locator('svg.devella-canvas')).toHaveCount(1);
});

for (const scale of [1, 2]) {
  test.describe(`at scale ${scale}`, () => {
    // One CSS px is `scale` screen pixels, and the export is made at that scale.
    test.use({ deviceScaleFactor: scale });

    for (const c of CASES) {
      test(`export matches the screen: ${c.name}`, async ({ page, browserName }, info) => {
        await expectExportMatchesScreen(page, c, scale, browserName, info);
      });
    }
  });
}
