// Exports from a store on the app's own server, which is slow: the app shows another note, with a
// store of its own, while the picture is still on its way. What is exported is the note the export was
// asked for (#356), read back here from the pixels of the file.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { BLUE, el, openPage, RED, type Server } from './host-assets-helpers';
import { apart, colorsIn, openTrip, PAPER, showInstead } from './host-export-helpers';

let server: Server;
let errors: string[];

test.beforeEach(async ({ page }) => {
  ({ server, errors } = await openPage(page));
});

test.afterEach(() => expect(errors).toEqual([]));

type Made = { name: string; colors: number[][][] };

/** Exports the left canvas at 1× (`copy`: to the clipboard), and reads the colours in the file. */
async function make(
  page: Page,
  options: { scope: 'page' | 'pages'; format?: string },
  copy = false,
): Promise<Made> {
  const { name, base64 } = await el(page, 'left').evaluate(
    async (node: DevellaCanvas, { options, copy }) => {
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
      let binary = '';
      for (const byte of new Uint8Array((await file?.arrayBuffer()) ?? []))
        binary += String.fromCharCode(byte);
      return { name: file instanceof File ? file.name : '', base64: btoa(binary) };
    },
    { options, copy },
  );
  const png = options.format === undefined || options.format === 'png';
  return { name, colors: await colorsIn(page, base64, png) };
}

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
    const { budget } = await openTrip(page, server);
    const making = make(page, options, name === '');
    await showInstead(page, budget);
    server.answer();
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
  const { budget } = await openTrip(page, server);
  const making = el(page, 'left').evaluate((node: DevellaCanvas) =>
    node.editor?.exportSvg({ scope: 'canvas' }),
  );
  await showInstead(page, budget);
  server.answer();
  const [svg = ''] = (await making) ?? [];
  expect(svg.match(/href="data:image\//g)).toHaveLength(2);
  expect(svg).toContain('#fffdf9');
  expect(svg).not.toContain('#3b7fc4');
});
