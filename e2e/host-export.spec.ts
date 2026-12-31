// Exports from a store on the app's own server, which is slow: the app shows another note, with a
// store of its own, while the picture is still on its way. What is exported is the note the export was
// asked for (#356), read back here from the pixels of the file.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import {
  add,
  BLUE,
  documentOf,
  drop,
  el,
  openPage,
  pictures,
  RED,
  type Server,
} from './host-assets-helpers';

let server: Server;
let errors: string[];

test.beforeEach(async ({ page }) => {
  ({ server, errors } = await openPage(page));
});

test.afterEach(() => expect(errors).toEqual([]));

const PAPER = [255, 253, 249] as const; // #fffdf9
// A place on the picture, and one on the paper beside it.
const PLACES = [
  { x: 100, y: 80 },
  { x: 300, y: 250 },
];

const sheets = (ids: string[], color: string) =>
  ids.map((id, order) => ({
    ...{ id, name: id, x: order * 500, y: 0, width: 400, height: 300, order },
    paper: { color, template: 'blank', spacing: 32, lineColor: '#d8d4e8' },
  }));

/**
 * The left canvas shows "Trip", two light pages with a red picture on each that the server has not
 * sent yet. "Budget", three blue pages without one, is what the app shows next.
 */
async function openTrip(page: Page) {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  const doc = await documentOf(page, 'left');
  const [picture] = doc.elements;
  const trip = {
    ...{ ...doc, title: 'Trip', sheets: sheets(['p1', 'p2'], '#fffdf9') },
    elements: ['p1', 'p2'].map((parentId) => ({
      ...picture,
      ...{ id: `on_${parentId}`, parentId, x: 40, y: 40, width: 120, height: 80 },
    })),
  };
  const budget = {
    ...{ ...doc, id: 'budget', title: 'Budget', elements: [], assets: {} },
    sheets: sheets(['p1', 'b2', 'b3'], '#3b7fc4'),
  };
  server.hold();
  await add(page, 'left', 'ws1', trip);
  await expect.poll(() => server.waiting).toBe(1);
  return budget;
}

/** The app shows `doc` in the left canvas, and only then the server sends the picture. */
async function showInstead(page: Page, doc: unknown) {
  await el(page, 'left').evaluate((node: DevellaCanvas, doc) => {
    node.assets = { kind: 'proxy', put: async () => 'none', get: async () => null };
    node.document = doc;
  }, doc);
  server.answer();
}

type Made = { name: string; colors: number[][][] };

/**
 * Exports the left canvas at 1× (`copy`: to the clipboard), and reads the colours at `PLACES` of
 * every picture in the file.
 */
const make = (page: Page, options: { scope: 'page' | 'pages'; format?: string }, copy = false) =>
  el(page, 'left').evaluate(
    async (node: DevellaCanvas, { options, copy, places }): Promise<Made> => {
      const { editor } = node;
      if (!editor) throw new Error('no editor');
      let file: Blob | undefined;
      if (copy) {
        // Automation may not use the clipboard in every engine: this one keeps what it is given.
        Object.defineProperty(navigator.clipboard, 'write', {
          value: async ([item]: ClipboardItem[]) => {
            file = await item?.getType('image/png');
          },
        });
        if (!(await editor.copyImage({ ...options, scale: 1 } as object)))
          throw new Error('no copy');
      } else file = await editor.export({ ...options, scale: 1 } as object);
      const bytes = new Uint8Array((await file?.arrayBuffer()) ?? []);

      // A PDF holds its pages as JPEG files, a ZIP its PNG files as they are.
      const png = options.format === undefined || options.format === 'png';
      const magic = png ? [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a] : [0xff, 0xd8, 0xff];
      const colors: number[][][] = [];
      for (let at = 0; at < bytes.length; at += 1) {
        if (!magic.every((byte, i) => bytes[at + i] === byte)) continue;
        const type = png ? 'image/png' : 'image/jpeg';
        const bitmap = await createImageBitmap(new Blob([bytes.slice(at)], { type }));
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
        ctx.drawImage(bitmap, 0, 0);
        colors.push(places.map(({ x, y }) => [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)]));
      }
      return { name: file instanceof File ? file.name : '', colors };
    },
    { options, copy, places: PLACES },
  );

/** How far colour `a` is from `b`: the largest difference of a channel. */
const apart = (a: readonly number[], b: readonly number[]) =>
  Math.max(...b.map((channel, i) => Math.abs(channel - (a[i] ?? 0))));

const cases = [
  ['a PNG', { scope: 'page' }, 'trip-p1.png', 1],
  ['a JPG', { scope: 'page', format: 'jpg' }, 'trip-p1.jpg', 1],
  ['a PDF of all pages', { scope: 'pages', format: 'pdf' }, 'trip-all-pages.pdf', 2],
  ['a ZIP of all pages', { scope: 'pages' }, 'trip-all-pages.zip', 2],
  ['a copied picture', { scope: 'page' }, '', 1],
] as const;

for (const [what, options, name, count] of cases) {
  test(`${what} is of the note it was asked for, also when another one is shown meanwhile`, async ({
    page,
  }) => {
    const budget = await openTrip(page);
    const making = make(page, options, name === '');
    await showInstead(page, budget);
    const made = await making;
    expect(made.name).toBe(name);
    expect(made.colors).toHaveLength(count);
    for (const [picture = [], paper = []] of made.colors) {
      expect(apart(picture, RED)).toBeLessThan(8);
      expect(apart(paper, PAPER)).toBeLessThan(8);
    }

    // The canvas shows the other note, and an export from now on is of that one.
    const next = await make(page, { scope: 'pages' });
    expect(next.name).toBe('budget-all-pages.zip');
    expect(next.colors).toHaveLength(3);
    for (const [picture = []] of next.colors) expect(apart(picture, BLUE)).toBeLessThan(8);
  });
}

test('an SVG of the whole canvas is of the note it was asked for', async ({ page }) => {
  const budget = await openTrip(page);
  const making = el(page, 'left').evaluate((node: DevellaCanvas) =>
    node.editor?.exportSvg({ scope: 'canvas' }),
  );
  await showInstead(page, budget);
  const [svg = ''] = (await making) ?? [];
  expect(svg.match(/href="data:image\//g)).toHaveLength(2);
  expect(svg).toContain('#fffdf9');
  expect(svg).not.toContain('#3b7fc4');
});
