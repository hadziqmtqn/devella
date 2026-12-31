// A host that keeps picture files itself (the `assets` option, #345), as an app does that saves its
// documents on a server. The store here talks to a server the test plays, so it answers when the
// test lets it, and fails when the test says so. `.devella` files: host-archive.spec.ts.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import {
  add,
  BLUE,
  documentOf,
  drop,
  el,
  offBy,
  openPage,
  pictures,
  placeholder,
  RED,
  type Server,
  toast,
} from './host-assets-helpers';

/** The files this browser's own database has. */
const inBrowser = (page: Page) =>
  page.evaluate(async () => {
    const names = (await indexedDB.databases()).map((db) => db.name);
    if (!names.includes('devella-assets')) return [];
    return new Promise<string[]>((resolve, reject) => {
      const open = indexedDB.open('devella-assets');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const keys = open.result.transaction('files').objectStore('files').getAllKeys();
        keys.onsuccess = () => {
          open.result.close();
          resolve(keys.result as string[]);
        };
      };
    });
  });

let server: Server;
let errors: string[];

test.beforeEach(async ({ page }) => {
  ({ server, errors } = await openPage(page));
});

test.afterEach(() => expect(errors).toEqual([]));

test('two canvases on one page, each with its own store', async ({ page }) => {
  await add(page, 'left', 'ws1');
  await add(page, 'right', null);
  await drop(page, 'left', '#e5484d');
  await drop(page, 'right', '#30a46c');
  await expect(pictures(page, 'left')).toHaveCount(1);
  await expect(pictures(page, 'right')).toHaveCount(1);

  const [left] = Object.values((await documentOf(page, 'left')).assets) as [{ id: string }];
  const [right] = Object.values((await documentOf(page, 'right')).assets) as [{ id: string }];
  expect(left).toMatchObject({ store: 'proxy', ref: `ws1/${left.id}` });
  expect(right).toMatchObject({ store: 'local', ref: right.id });
  expect([...server.files.keys()]).toEqual([`ws1/${left.id}`]);
  expect(await inBrowser(page)).toEqual([right.id]);

  // On another device: only the document and the server are left.
  await add(page, 'left', 'ws1', await documentOf(page, 'left'));
  await expect(pictures(page, 'left')).toHaveAttribute('href', /^blob:/);
  await expect.poll(() => offBy(page, 'left', RED)).toBeLessThan(6);
});

test('an SVG file a server sends without its type is drawn', async ({ page }) => {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#3b7fc4', true);
  await expect(pictures(page, 'left')).toHaveCount(1);
  await add(page, 'left', 'ws1', await documentOf(page, 'left'));
  await expect(pictures(page, 'left')).toHaveCount(1);
  await expect.poll(() => offBy(page, 'left', BLUE)).toBeLessThan(6);
});

test('while an upload is under way the user goes on; the picture then lands as one undo step', async ({
  page,
}) => {
  await add(page, 'left', 'ws1');
  server.hold();
  await drop(page, 'left', '#e5484d');
  await expect.poll(() => server.waiting).toBe(1);
  await expect(pictures(page, 'left')).toHaveCount(0);

  // The user writes something meanwhile.
  await el(page, 'left').locator('svg.devella-canvas').focus();
  await page.keyboard.press('t');
  await page.mouse.click(200, 200);
  await page.keyboard.type('Shopping');
  await page.keyboard.press('Escape');
  await expect
    .poll(async () =>
      (await documentOf(page, 'left')).elements.map((e: { type: string }) => e.type),
    )
    .toEqual(['text']);

  server.answer();
  await expect(pictures(page, 'left')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(pictures(page, 'left')).toHaveCount(0);
  expect((await documentOf(page, 'left')).elements).toHaveLength(1);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(pictures(page, 'left')).toHaveAttribute('href', /^blob:/);
});

test('an upload that fails says so and leaves nothing; the next one works', async ({ page }) => {
  await add(page, 'left', 'ws1');
  await el(page, 'left').evaluate((node: DevellaCanvas) => {
    const told: unknown[] = [];
    Object.assign(window, { told });
    node.editor?.on('imageproblem', ({ files }) => told.push(...files));
  });
  server.down = true;
  await drop(page, 'left', '#e5484d');
  await expect(toast(page, 'left')).toContainText('Could not save “a.png”.');
  expect(await page.evaluate(() => (window as unknown as { told: unknown[] }).told)).toEqual([
    { name: 'a.png', problem: 'not-stored' },
  ]);
  const doc = await documentOf(page, 'left');
  expect(doc.elements).toEqual([]);
  expect(doc.assets).toEqual({});

  server.down = false;
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
});

test('files that come late show as loading, files that do not come as missing', async ({
  page,
}) => {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  const saved = await documentOf(page, 'left');

  server.hold();
  await add(page, 'left', 'ws1', saved);
  await expect(placeholder(page, 'left', 'loading')).toHaveCount(1);
  server.answer();
  await expect(pictures(page, 'left')).toHaveCount(1);

  server.down = true;
  await add(page, 'left', 'ws1', saved);
  await expect(placeholder(page, 'left', 'missing')).toHaveCount(1);
  await expect(placeholder(page, 'left', 'missing')).toContainText('Image not available');
  // Moving about does not ask the server over and over.
  server.asked.length = 0;
  await page.mouse.move(300, 300);
  for (let i = 0; i < 5; i += 1) await page.mouse.wheel(0, 40);
  expect(server.asked).toEqual([]);

  // Back again: an export has the picture, and the canvas shows it too.
  server.down = false;
  const svg = await el(page, 'left').evaluate((node: DevellaCanvas) =>
    node.editor?.exportSvg({ scope: 'canvas' }),
  );
  expect(svg?.[0]).toContain('href="data:image/');
  await expect(pictures(page, 'left')).toHaveCount(1);
});

test('copy and paste between two canvases of one slow store', async ({ page }) => {
  await add(page, 'left', 'ws1');
  await add(page, 'right', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  server.hold();
  const text = await el(page, 'left').evaluate((node: DevellaCanvas) => {
    const data = new DataTransfer();
    const event = new Event('copy', { bubbles: true, cancelable: true, composed: true });
    Object.defineProperty(event, 'clipboardData', { value: data });
    const svg = node.shadowRoot?.querySelector('svg.devella-canvas') as SVGElement;
    svg.focus();
    svg.dispatchEvent(event);
    return data.getData('text/plain');
  });
  await el(page, 'right').evaluate(async (node: DevellaCanvas, text) => {
    await node.editor?.pasteElements({ text });
  }, text);
  await expect(placeholder(page, 'right', 'loading')).toHaveCount(1);
  server.answer();
  await expect(pictures(page, 'right')).toHaveCount(1);
  await expect.poll(() => offBy(page, 'right', RED)).toBeLessThan(6);
});

test('a store set again takes the calls from then on', async ({ page }) => {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  await el(page, 'left').evaluate((node: DevellaCanvas) => {
    const before = node.assets;
    if (!before) throw new Error('no store');
    node.assets = {
      ...before,
      put: async (file, meta) => {
        const ref = await before.put(file, meta);
        Object.assign(window, { renewed: ref });
        return ref;
      },
    };
  });
  await drop(page, 'left', '#30a46c');
  await expect(pictures(page, 'left')).toHaveCount(2);
  expect(await page.evaluate(() => (window as unknown as { renewed?: string }).renewed)).toMatch(
    /^ws1\//,
  );
});

test('an export asks once for a picture the server does not give, not once for each page', async ({
  page,
}) => {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  // The same picture on three pages.
  const doc = await documentOf(page, 'left');
  const [picture] = doc.elements;
  const paper = { color: '#fffdf9', template: 'blank', spacing: 32, lineColor: '#d8d4e8' };
  const pages = ['p1', 'p2', 'p3'];
  doc.sheets = pages.map((id, order) => ({
    ...{ id, name: id, x: order * 500, y: 0, width: 400, height: 300, paper, order },
  }));
  doc.elements = pages.map((parentId) => ({
    ...picture,
    ...{ id: `on_${parentId}`, parentId, x: 40, y: 40 },
  }));
  server.down = true;
  await add(page, 'left', 'ws1', doc);
  await expect(placeholder(page, 'left', 'missing').first()).toBeAttached();
  server.asked.length = 0;
  const bytes = await el(page, 'left').evaluate(async (node: DevellaCanvas) => {
    const file = await node.editor?.export({ scope: 'pages', format: 'pdf' });
    return file?.size ?? 0;
  });
  expect(bytes).toBeGreaterThan(1000);
  expect(server.asked).toEqual(['GET ws1']);
});

test('a picture of one note never passes for that of another, kept in another store', async ({
  page,
}) => {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  const first = await documentOf(page, 'left');
  const [asset] = Object.values(first.assets) as [{ id: string }];
  await add(page, 'right', 'ws2');
  await drop(page, 'right', '#3b7fc4');
  await expect(pictures(page, 'right')).toHaveCount(1);
  // On the other server someone's blue picture has the id of the red one.
  const [blue] = [...server.files]
    .filter(([key]) => key.startsWith('ws2/'))
    .map(([, file]) => file);
  if (!blue) throw new Error('not stored');
  server.files.set(`ws2/${asset.id}`, blue);

  await expect.poll(() => offBy(page, 'left', RED)).toBeLessThan(8);
  const second = JSON.parse(JSON.stringify(first));
  second.assets[asset.id].ref = `ws2/${asset.id}`;
  // As an app does that shows a note of another workspace, here one with the same id.
  await page.evaluate((second) => {
    const [left, right] = ['left', 'right'].map((id) => document.getElementById(id));
    const canvas = left as DevellaCanvas;
    canvas.assets = (right as DevellaCanvas).assets;
    canvas.document = second;
  }, second);
  // Until the other one is here, there is no picture at all.
  await expect(async () => {
    expect(await offBy(page, 'left', BLUE)).toBeLessThan(8);
  }).toPass();
});
