// For the specs about exports from a store on the app's own server (host-assets-helpers.ts): two notes,
// of which the app shows the second while the first is being exported, and the colours in a file.

import { expect, type Page } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { add, documentOf, drop, el, pictures, type Server } from './host-assets-helpers';

export const PAPER = [255, 253, 249] as const; // #fffdf9
/** A place on the picture of a page, and one on the paper beside it. */
export const PLACES = [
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
export async function openTrip(page: Page, server: Server) {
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
  return { trip, budget };
}

/** The app shows `doc` in the left canvas, with a store that has no pictures. */
export const showInstead = (page: Page, doc: unknown) =>
  el(page, 'left').evaluate((node: DevellaCanvas, doc) => {
    node.assets = { kind: 'proxy', put: async () => 'none', get: async () => null };
    node.document = doc;
  }, doc);

/**
 * The colours at `PLACES` of every picture in the exported file `base64`: its PNG files (a ZIP holds
 * them as they are), or the JPEG files a PDF has for its pages.
 */
export const colorsIn = (page: Page, base64: string, png = true): Promise<number[][][]> =>
  page.evaluate(
    async ({ base64, png, places }) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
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
      return colors;
    },
    { base64, png, places: PLACES },
  );

/** How far colour `a` is from `b`: the largest difference of a channel. */
export const apart = (a: readonly number[], b: readonly number[]) =>
  Math.max(...b.map((channel, i) => Math.abs(channel - (a[i] ?? 0))));
