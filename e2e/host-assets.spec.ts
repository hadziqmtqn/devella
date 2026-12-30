// A host that keeps picture files itself (the `assets` option, #345), as an app does that saves its
// documents on a server. The store here talks to a server the test plays (`page.route`), so it
// answers when the test lets it, and fails when the test says so.

import { expect, type Page, type Route, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const SERVER = '/test-pictures/';

const empty = (id: string) => ({
  schemaVersion: 2,
  id,
  title: 'Pictures',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [],
  elements: [],
  assets: {},
});

/** The app's server: the files it has, and whether it answers late or not at all. */
class Server {
  readonly files = new Map<string, Buffer>();
  readonly asked: string[] = [];
  down = false;
  #held: (() => void)[] | null = null;

  /** From here on nothing is answered until `answer()`. */
  hold() {
    this.#held = [];
  }
  get waiting() {
    return this.#held?.length ?? 0;
  }
  answer() {
    const held = this.#held ?? [];
    this.#held = null;
    for (const go of held) go();
  }

  async handle(route: Route) {
    const request = route.request();
    const key = new URL(request.url()).pathname.slice(SERVER.length);
    this.asked.push(`${request.method()} ${key.split('/')[0]}`);
    if (this.#held) await new Promise<void>((resolve) => this.#held?.push(resolve));
    if (this.down) return route.fulfill({ status: 503, body: 'down' });
    if (request.method() === 'PUT') {
      this.files.set(key, request.postDataBuffer() ?? Buffer.alloc(0));
      return route.fulfill({ status: 204 });
    }
    const body = this.files.get(key);
    // As a bucket does that was not told the type.
    if (body) return route.fulfill({ body, contentType: 'application/octet-stream' });
    return route.fulfill({ status: 404, body: 'none' });
  }
}

const el = (page: Page, id: string) => page.locator(`devella-canvas#${id}`);
const pictures = (page: Page, id: string) => el(page, id).locator('image[data-image]');
const placeholder = (page: Page, id: string, state: 'loading' | 'missing') =>
  el(page, id).locator(`[data-image-placeholder="${state}"]`);
const toast = (page: Page, id: string) => el(page, id).locator('.devella-toast');

const documentOf = (page: Page, id: string) =>
  el(page, id).evaluate((node: DevellaCanvas) => JSON.parse(JSON.stringify(node.getDocument())));

/**
 * Puts a canvas on the page, in place of what was there under that id. `space`: where on the server
 * its pictures go; null: no store of its own.
 */
async function add(page: Page, id: string, space: string | null, doc: unknown = empty(id)) {
  await page.evaluate(
    ([id, space, doc, server]) => {
      document.getElementById(id as string)?.remove();
      const node = document.createElement('devella-canvas') as DevellaCanvas;
      node.id = id as string;
      const left = id === 'right' ? '50%' : '0';
      node.style.cssText = `position: fixed; top: 0; bottom: 0; left: ${left}; width: 50%`;
      if (space !== null) {
        node.assets = {
          kind: 'proxy',
          async put(file, { hash }) {
            const body = await file.arrayBuffer();
            const sent = await fetch(`${server}${space}/${hash}`, { method: 'PUT', body });
            if (!sent.ok) throw new Error(`${sent.status}`);
            return `${space}/${hash}`;
          },
          async get(ref) {
            const got = await fetch(`${server}${ref}`);
            if (got.status === 404) return null;
            if (!got.ok) throw new Error(`${got.status}`);
            return got.blob();
          },
        };
      }
      node.document = doc;
      document.body.append(node);
    },
    [id, space, doc, SERVER] as const,
  );
  await expect(el(page, id).locator('svg.devella-canvas')).toHaveCount(1);
}

/** Drops a picture of one colour on canvas `id`, or with `svg` an SVG file. */
async function drop(page: Page, id: string, color: string, svg = false) {
  const box = await el(page, id).boundingBox();
  if (!box) throw new Error('not laid out');
  await el(page, id)
    .locator('svg.devella-canvas')
    .evaluate(
      async (node, [color, svg, x, y]) => {
        const source = document.createElement('canvas');
        source.width = 120;
        source.height = 80;
        const ctx = source.getContext('2d') as CanvasRenderingContext2D;
        ctx.fillStyle = color as string;
        ctx.fillRect(0, 0, 120, 80);
        const text = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><path fill="${color}" d="M0 0h120v80H0z"/></svg>`;
        const file = svg
          ? new File([text], 'icon.svg', { type: 'image/svg+xml' })
          : new File([(await new Promise<Blob | null>((r) => source.toBlob(r))) as Blob], 'a.png', {
              type: 'image/png',
            });
        const data = new DataTransfer();
        data.items.add(file);
        for (const type of ['dragover', 'drop']) {
          const event = new Event(type, { bubbles: true, cancelable: true, composed: true });
          Object.assign(event, { clientX: x, clientY: y });
          Object.defineProperty(event, 'dataTransfer', { value: data });
          node.dispatchEvent(event);
        }
      },
      [color, svg, box.x + box.width / 2, box.y + box.height / 2] as const,
    );
}

/**
 * How far the picture on canvas `id`, as it is on the screen, is from colour `rgb`: the largest
 * difference of a channel (stored pictures are WebP, which is off by one or two).
 */
async function offBy(page: Page, id: string, rgb: readonly number[]): Promise<number> {
  const box = await pictures(page, id).boundingBox();
  if (!box) throw new Error('no picture');
  const clip = { x: box.x + box.width / 2 - 20, y: box.y + box.height / 4, width: 4, height: 4 };
  const png = (await page.screenshot({ clip })).toString('base64');
  const shown = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    ctx.drawImage(image, 0, 0);
    return [...ctx.getImageData(1, 1, 1, 1).data.slice(0, 3)];
  }, png);
  return Math.max(...rgb.map((channel, i) => Math.abs(channel - (shown[i] ?? 0))));
}

const RED = [229, 72, 77] as const; // #e5484d
const BLUE = [59, 127, 196] as const; // #3b7fc4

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
  server = new Server();
  errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(`**${SERVER}**`, (route) => server.handle(route));
  await page.goto('/');
  await expect(page.locator('devella-canvas svg.devella-canvas')).toHaveCount(1);
  await page.evaluate(() => document.querySelector('devella-canvas')?.remove());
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

test('a .devella file goes from one slow store to another', async ({ page }) => {
  await add(page, 'left', 'ws1');
  await add(page, 'right', 'ws2');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  // A canvas that has to ask for the file first.
  await add(page, 'left', 'ws1', await documentOf(page, 'left'));
  server.hold();
  const moving = page.evaluate(async () => {
    const at = (id: string) => (document.getElementById(id) as DevellaCanvas).editor;
    const file = await at('left')?.exportArchive();
    return file && at('right')?.importArchive(file);
  });
  // First the file is asked for, then sent to where it goes.
  await expect.poll(() => server.waiting).toBe(1);
  server.answer();
  expect(await moving).toEqual({ ok: true, missing: 0 });
  await expect(pictures(page, 'right')).toHaveCount(1);
  expect([...server.files.keys()].map((key) => key.split('/')[0])).toEqual(['ws1', 'ws2']);
});

test('a canvas that goes while a .devella file is being stored leaves no error', async ({
  page,
}) => {
  await add(page, 'left', 'ws1');
  await drop(page, 'left', '#e5484d');
  await expect(pictures(page, 'left')).toHaveCount(1);
  const base64 = await el(page, 'left').evaluate(async (node: DevellaCanvas) => {
    const file = await node.editor?.exportArchive();
    const bytes = new Uint8Array((await file?.arrayBuffer()) ?? new ArrayBuffer(0));
    return btoa(String.fromCharCode(...bytes));
  });
  await add(page, 'left', 'ws2');
  server.hold();
  await page.mouse.click(150, 300, { button: 'right' });
  const chooser = page.waitForEvent('filechooser');
  await el(page, 'left').getByRole('menuitem', { name: 'Open .devella file…' }).click();
  await (await chooser).setFiles({
    name: 'notes.devella',
    mimeType: 'application/zip',
    buffer: Buffer.from(base64, 'base64'),
  });
  await expect.poll(() => server.waiting).toBe(1);
  await el(page, 'left').evaluate((node) => node.remove());
  const answered = page.waitForResponse((response) => response.url().includes('/ws2/'));
  server.answer();
  await (await answered).finished();
  // An error would come a few turns after the answer.
  await page.waitForTimeout(200);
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
