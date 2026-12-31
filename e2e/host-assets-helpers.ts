// A host that keeps picture files itself (the `assets` option, #345), for the specs about it: its
// server, which the test plays (`page.route`), and canvases whose stores talk to that server.

import { expect, type Page, type Route } from '@playwright/test';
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
export class Server {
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

export const el = (page: Page, id: string) => page.locator(`devella-canvas#${id}`);
export const pictures = (page: Page, id: string) => el(page, id).locator('image[data-image]');
export const placeholder = (page: Page, id: string, state: 'loading' | 'missing') =>
  el(page, id).locator(`[data-image-placeholder="${state}"]`);
export const toast = (page: Page, id: string) => el(page, id).locator('.devella-toast');

export const documentOf = (page: Page, id: string) =>
  el(page, id).evaluate((node: DevellaCanvas) => JSON.parse(JSON.stringify(node.getDocument())));

/**
 * Puts a canvas on the page, in place of what was there under that id. `space`: where on the server
 * its pictures go; null: no store of its own.
 */
export async function add(page: Page, id: string, space: string | null, doc: unknown = empty(id)) {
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
export async function drop(page: Page, id: string, color: string, svg = false) {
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
export async function offBy(page: Page, id: string, rgb: readonly number[]): Promise<number> {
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

export const RED = [229, 72, 77] as const; // #e5484d
export const BLUE = [59, 127, 196] as const; // #3b7fc4

/** The app's server, on an empty page: no canvas is left on it. `errors` are those of the page. */
export async function openPage(page: Page): Promise<{ server: Server; errors: string[] }> {
  const server = new Server();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(`**${SERVER}**`, (route) => server.handle(route));
  await page.goto('/');
  await expect(page.locator('devella-canvas svg.devella-canvas')).toHaveCount(1);
  await page.evaluate(() => document.querySelector('devella-canvas')?.remove());
  return { server, errors };
}

/** A viewport half of which is wide enough for the document's name. */
export const WIDE = { width: 2800, height: 800 };

/** The document of canvas `id` as a `.devella` file for the file picker. */
export async function archiveOf(page: Page, id: string) {
  const base64 = await el(page, id).evaluate(async (node: DevellaCanvas) => {
    const file = await node.editor?.exportArchive();
    const bytes = new Uint8Array((await file?.arrayBuffer()) ?? new ArrayBuffer(0));
    return btoa(String.fromCharCode(...bytes));
  });
  const buffer = Buffer.from(base64, 'base64');
  return { name: 'notes.devella', mimeType: 'application/zip', buffer };
}

/** Opens `file` from the context menu of the left canvas, which is empty: nothing is asked first. */
export async function openArchive(page: Page, file: Awaited<ReturnType<typeof archiveOf>>) {
  await page.mouse.click(150, 300, { button: 'right' });
  const chooser = page.waitForEvent('filechooser');
  await el(page, 'left').getByRole('menuitem', { name: 'Open .devella file…' }).click();
  await (await chooser).setFiles(file);
}

/** Has the app open `file` in the left canvas, called `name`; resolves to what the editor says. */
export function openAsHost(page: Page, file: Awaited<ReturnType<typeof archiveOf>>, name = '') {
  return el(page, 'left').evaluate(
    async (node: DevellaCanvas, [base64, name]) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      return node.editor?.importArchive(name ? new File([bytes], name) : new Blob([bytes]));
    },
    [file.buffer.toString('base64'), name] as const,
  );
}

/** The ids of the files this browser's own database has, or the records of its `owners`. */
export const inBrowser = (page: Page, what: 'files' | 'owners' = 'files') =>
  page.evaluate(async (what) => {
    const names = (await indexedDB.databases()).map((db) => db.name);
    if (!names.includes('devella-assets')) return [];
    return new Promise<unknown[]>((resolve, reject) => {
      const open = indexedDB.open('devella-assets');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const store = open.result.transaction(what).objectStore(what);
        const got = what === 'files' ? store.getAllKeys() : store.getAll();
        got.onsuccess = () => {
          open.result.close();
          resolve(got.result);
        };
      };
    });
  }, what);
