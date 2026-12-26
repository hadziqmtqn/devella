import { readFile } from 'node:fs/promises';
import { type Download, expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// The export dialog (#31): each format is exported through the dialog and the downloaded file is
// checked: PNG and JPEG magic bytes and pixel size, the PDF's pages, the ZIP's entries.

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const dialog = (page: Page) => canvas(page).locator('.devella-export');
const segment = (page: Page, row: string, value: string) =>
  dialog(page).locator(`[data-row="${row}"] [data-value="${value}"]`);

const style = {
  font: 'Patrick Hand',
  fontSize: 20,
  color: 'auto',
  align: 'left',
  lineHeight: 1.3,
};
const common = { rotation: 0, z: 0, locked: false };
const sheet = (id: string, name: string, x: number, order: number) => ({
  id,
  name,
  x,
  y: 0,
  width: 400,
  height: 300,
  paper: { color: '#fffdf9', template: 'lined', spacing: 32, lineColor: '#d8d4e8' },
  order,
});

/** Loads a document titled "Project Plan" with three 400 × 300 pages and a few blocks. */
async function loadDocument(page: Page) {
  await canvas(page).evaluate(
    (el: DevellaCanvas, { sheets, common, style }) => {
      const editor = el.editor;
      if (!editor) throw new Error('no editor');
      const doc = structuredClone(editor.getDocument()) as Record<string, unknown>;
      editor.load({
        ...doc,
        title: 'Project Plan',
        layout: { mode: 'free', notebookGap: 48 },
        viewport: { x: 40, y: 40, zoom: 1 },
        sheets,
        elements: [
          {
            ...common,
            id: 'text-1',
            parentId: 'p1',
            type: 'text',
            x: 40,
            y: 60,
            text: 'Hello export',
            style,
            width: 220,
            autoWidth: false,
          },
          {
            ...common,
            id: 'box-1',
            parentId: 'p2',
            type: 'shape',
            shape: 'rect',
            x: 60,
            y: 60,
            width: 120,
            height: 80,
            stroke: '#e0457b',
            fill: null,
            strokeStyle: 'neat',
            wobble: 0,
            seed: 1,
          },
        ],
      });
      editor.setSelection([]);
    },
    {
      sheets: [
        sheet('p1', 'Page 1', 0, 0),
        sheet('p2', 'Page 2', 490, 1),
        sheet('p3', 'Page 3', 980, 2),
      ],
      common,
      style,
    },
  );
}

async function openDialog(page: Page) {
  await canvas(page).locator('.devella-export-button').click();
  await expect(dialog(page)).toBeVisible();
}

async function exportFile(page: Page): Promise<{ download: Download; bytes: Buffer }> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog(page).locator('.devella-export-go').click(),
  ]);
  const path = await download.path();
  const bytes = await readFile(path);
  return { download, bytes };
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function pngSize(bytes: Buffer): { width: number; height: number } {
  expect([...bytes.subarray(0, 8)]).toEqual(PNG_MAGIC);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function jpegSize(bytes: Buffer): { width: number; height: number } {
  expect([...bytes.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  let at = 2;
  while (at < bytes.length) {
    if (bytes[at] !== 0xff) throw new Error(`bad JPEG marker at ${at}`);
    const marker = bytes[at + 1] as number;
    const length = bytes.readUInt16BE(at + 2);
    // SOF0 to SOF15, except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
    }
    at += 2 + length;
  }
  throw new Error('no JPEG frame');
}

/** The names in a ZIP's central directory. */
function zipNames(bytes: Buffer): string[] {
  const names: string[] = [];
  for (let at = 0; at < bytes.length - 4; at += 1) {
    if (bytes.readUInt32LE(at) !== 0x02014b50) continue;
    const length = bytes.readUInt16LE(at + 28);
    names.push(bytes.subarray(at + 46, at + 46 + length).toString('utf8'));
  }
  return names;
}

/** The alpha of the picture's top-left pixel, decoded by the browser. */
async function cornerAlpha(page: Page, bytes: Buffer): Promise<number> {
  return page.evaluate(async (base64) => {
    const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([data], { type: 'image/png' }));
    const c = document.createElement('canvas');
    c.width = bitmap.width;
    c.height = bitmap.height;
    const ctx = c.getContext('2d') as CanvasRenderingContext2D;
    ctx.drawImage(bitmap, 0, 0);
    return ctx.getImageData(1, 1, 1, 1).data[3] as number;
  }, bytes.toString('base64'));
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await loadDocument(page);
});

test('this page as PNG: named after the title and page, at 2×', async ({ page }) => {
  await openDialog(page);
  // Nothing selected: the dialog starts on the page most in view.
  await expect(segment(page, 'scope', 'page')).toHaveAttribute('aria-checked', 'true');
  await expect(segment(page, 'scope', 'selection')).toBeDisabled();
  await expect(segment(page, 'format', 'png')).toHaveAttribute('aria-checked', 'true');
  await expect(dialog(page).locator('.devella-export-info')).toContainText('800 × 600 pixels');
  await expect(dialog(page).locator('.devella-export-preview img')).toHaveAttribute(
    'src',
    /^blob:/,
  );

  const { download, bytes } = await exportFile(page);
  expect(download.suggestedFilename()).toBe('project-plan-page-1.png');
  expect(pngSize(bytes)).toEqual({ width: 800, height: 600 });
  await expect(dialog(page)).toBeHidden();
});

test('this page as JPG at 1×', async ({ page }) => {
  await openDialog(page);
  await segment(page, 'format', 'jpg').click();
  await segment(page, 'scale', '1').click();
  const { download, bytes } = await exportFile(page);
  expect(download.suggestedFilename()).toBe('project-plan-page-1.jpg');
  expect(jpegSize(bytes)).toEqual({ width: 400, height: 300 });
});

/** Notes every picture that is encoded from here on: by a canvas, or handed to a worker for it. */
async function watchEncodes(page: Page) {
  await page.evaluate(() => {
    const encodes: string[] = [];
    Object.assign(window, { encodes });
    const { toBlob } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.toBlob = function (done, type, quality) {
      encodes.push(`canvas: ${this.width} × ${this.height} ${type}`);
      toBlob.call(this, done, type, quality);
    };
    const { postMessage } = Worker.prototype;
    Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
      const { bitmap, type } = args[0] as { bitmap?: ImageBitmap; type?: string };
      if (bitmap) encodes.push(`worker: ${bitmap.width} × ${bitmap.height} ${type}`);
      Reflect.apply(postMessage, this, args);
    };
  });
  return () => page.evaluate(() => (window as unknown as { encodes: string[] }).encodes);
}

// Chromium's `toBlob` encodes in idle time. On a slow phone there is little of it: the export waited
// for many seconds, longer still next to previews that were encoded too (#311).
test('Export right after changing options encodes its own picture only', async ({ page }) => {
  const encodes = await watchEncodes(page);
  await openDialog(page);
  const preview = dialog(page).locator('.devella-export-preview img');
  await expect(preview).toHaveJSProperty('naturalWidth', 520);
  await expect(preview).toHaveJSProperty('naturalHeight', 390);
  expect(await encodes()).toEqual([]);

  // In one go, so that no preview is ready before the next change or before Export.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog(page).evaluate((el) => {
      const click = (selector: string) => el.querySelector<HTMLElement>(selector)?.click();
      const choose = (row: string, value: string) =>
        click(`[data-row="${row}"] [data-value="${value}"]`);
      choose('scope', 'canvas');
      choose('format', 'jpg');
      choose('scale', '3');
      choose('scope', 'page');
      choose('format', 'png');
      choose('scale', '1');
      click('.devella-export-go');
    }),
  ]);
  expect(download.suggestedFilename()).toBe('project-plan-page-1.png');
  expect(pngSize(await readFile(await download.path()))).toEqual({ width: 400, height: 300 });
  await expect(dialog(page)).toBeHidden();
  expect(await encodes()).toEqual(['worker: 400 × 300 image/png']);
});

test('where the page allows no workers, the canvas encodes the export', async ({ page }) => {
  const encodes = await watchEncodes(page);
  await page.evaluate(() => {
    // As with a content security policy without `worker-src blob:`.
    window.Worker = class {
      constructor() {
        throw new DOMException('Not allowed', 'SecurityError');
      }
    } as unknown as typeof Worker;
  });
  await openDialog(page);
  await segment(page, 'format', 'jpg').click();
  const { download, bytes } = await exportFile(page);
  expect(download.suggestedFilename()).toBe('project-plan-page-1.jpg');
  expect(jpegSize(bytes)).toEqual({ width: 800, height: 600 });
  expect(await encodes()).toEqual(['canvas: 800 × 600 image/jpeg']);
});

test('an SVG the browser cannot draw leaves the preview empty', async ({ page }) => {
  await canvas(page).evaluate((el: DevellaCanvas) => {
    if (!el.editor) return;
    // Not a character XML knows, so the SVG cannot be read.
    el.editor.exportSvg = async () => ['<svg xmlns="http://www.w3.org/2000/svg">\u000b</svg>'];
  });
  const preview = dialog(page).locator('.devella-export-preview img');
  const seen = await preview.evaluateHandle((img) => {
    const seen = { failed: false };
    img.addEventListener('error', () => {
      seen.failed = true;
    });
    return seen;
  });
  await openDialog(page);
  await expect.poll(() => seen.evaluate((s) => s.failed)).toBe(true);
  await expect(preview).not.toHaveAttribute('src');
  await expect(preview).toHaveCSS('visibility', 'hidden');
});

test('all pages as one PDF, a page each', async ({ page }) => {
  await openDialog(page);
  await segment(page, 'scope', 'pages').click();
  await segment(page, 'format', 'pdf').click();
  await expect(dialog(page).locator('[data-row="scale"]')).toBeHidden();
  await expect(dialog(page).locator('.devella-export-badge')).toHaveText('3 pages');
  await expect(dialog(page).locator('.devella-export-copy')).toBeHidden();
  const { download, bytes } = await exportFile(page);
  expect(download.suggestedFilename()).toBe('project-plan-all-pages.pdf');
  const text = bytes.toString('latin1');
  expect(text.startsWith('%PDF-1.4')).toBe(true);
  expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  expect(text).toContain('/Count 3');
  expect(text.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(3);
  expect(text.match(/\/Filter \/DCTDecode/g)).toHaveLength(3);
  // 400 × 300 px pages are 300 × 225 pt.
  expect(text.match(/\/MediaBox \[0 0 300 225\]/g)).toHaveLength(3);
  expect(text).toMatch(/startxref\n\d+\n%%EOF/);
});

test('all pages as PNG come in a ZIP, numbered by page', async ({ page }) => {
  await openDialog(page);
  await segment(page, 'scope', 'pages').click();
  await expect(dialog(page).locator('.devella-export-info')).toContainText('3 PNG images');
  const { download, bytes } = await exportFile(page);
  expect(download.suggestedFilename()).toBe('project-plan-all-pages.zip');
  expect(bytes.readUInt32LE(0)).toBe(0x04034b50);
  expect(zipNames(bytes)).toEqual(['01-page-1.png', '02-page-2.png', '03-page-3.png']);
});

test('the selection as transparent PNG, opened with Ctrl/Cmd + Shift + E', async ({ page }) => {
  await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.setSelection(['box-1']));
  await svg(page).focus();
  await page.keyboard.press('ControlOrMeta+Shift+E');
  await expect(dialog(page)).toBeVisible();
  await expect(segment(page, 'scope', 'selection')).toHaveAttribute('aria-checked', 'true');
  await expect(segment(page, 'background', 'transparent')).toHaveAttribute('aria-checked', 'true');
  await segment(page, 'scale', '1').click();
  const { download, bytes } = await exportFile(page);
  expect(download.suggestedFilename()).toBe('project-plan-selection.png');
  // The rectangle's box and 24 px around it.
  const size = pngSize(bytes);
  expect(size.width).toBeGreaterThanOrEqual(120 + 48);
  expect(size.width).toBeLessThanOrEqual(120 + 48 + 4);
  expect(await cornerAlpha(page, bytes)).toBe(0);

  // With the paper colour behind, the corner is opaque.
  await page.keyboard.press('ControlOrMeta+Shift+E');
  await segment(page, 'background', 'paper').click();
  const paper = await exportFile(page);
  expect(await cornerAlpha(page, paper.bytes)).toBe(255);
});

test('the whole canvas as PNG; Esc closes the dialog', async ({ page }) => {
  await openDialog(page);
  await segment(page, 'scope', 'canvas').click();
  const { download, bytes } = await exportFile(page);
  expect(download.suggestedFilename()).toBe('project-plan-canvas.png');
  // Three pages 1,380 px across and 300 high, 48 px around them, at 2×.
  expect(pngSize(bytes)).toEqual({ width: (1380 + 96) * 2, height: (300 + 96) * 2 });

  await openDialog(page);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
});

test('every export carries the watermark and embeds the fonts its text uses', async ({ page }) => {
  const svgs = await canvas(page).evaluate((el: DevellaCanvas) =>
    el.editor?.exportSvg({ scope: 'page', sheet: 'p1' }),
  );
  expect(svgs).toHaveLength(1);
  const [doc] = svgs as string[];
  expect(doc).toContain('data-layer="watermark"');
  expect(doc).toContain('Devella');
  expect(doc).toMatch(/@font-face\{font-family:"Patrick Hand";src:url\(data:font\/woff2;base64,/);
  expect(doc).toMatch(/@font-face\{font-family:"Caveat"/);
});

test('copy as image where the browser can write images', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  }
  await openDialog(page);
  const copy = dialog(page).locator('.devella-export-copy');
  const can = await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.canCopyImage());
  if (!can) {
    // The button is only offered where the clipboard takes PNG.
    await expect(copy).toBeHidden();
    test.skip(true, `${browserName} cannot write images to the clipboard here`);
    return;
  }
  await copy.click();
  const status = dialog(page).locator('.devella-export-status');
  await expect(status).not.toBeEmpty();
  const text = (await status.textContent()) ?? '';
  // Playwright can only grant Chromium the clipboard; other engines may refuse the write.
  test.skip(
    browserName !== 'chromium' && !text.includes('copied'),
    `${browserName} refused the clipboard write in automation`,
  );
  expect(text).toContain('Image copied');
  if (browserName === 'chromium') {
    const types = await page.evaluate(async () => {
      const items = await navigator.clipboard.read();
      return items.flatMap((item) => [...item.types]);
    });
    expect(types).toContain('image/png');
  }
});

// The context menu's export items (#78): they open the dialog on the scope of what was right-clicked.
const menuItem = (page: Page, name: string) =>
  canvas(page).getByRole('menuitem', { name, exact: true });

/** Right-clicks point (`x`, `y`) of the canvas and waits for the menu. */
async function rightClick(page: Page, x: number, y: number) {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.click(box.x + x, box.y + y, { button: 'right' });
  await expect(canvas(page).locator('.devella-ctx')).toHaveCount(1);
}

test('context menu: Export this page… exports the page that was right-clicked', async ({
  page,
}) => {
  // Page 1 is the one most in view; page 2 (490 px to its right, from 530 px on screen) is
  // right-clicked on an empty spot.
  await rightClick(page, 850, 300);
  await menuItem(page, 'Export this page…').click();
  await expect(dialog(page)).toBeVisible();
  await expect(canvas(page).locator('.devella-ctx')).toHaveCount(0);
  await expect(segment(page, 'scope', 'page')).toHaveAttribute('aria-checked', 'true');
  await expect(dialog(page).locator('.devella-export-info')).toContainText('800 × 600 pixels');
  await expect(dialog(page).locator('.devella-export-info')).toContainText('watermark');
  await segment(page, 'format', 'png').click();
  const { download, bytes } = await exportFile(page);
  expect(download.suggestedFilename()).toBe('project-plan-page-2.png');
  // A 400 × 300 page at 2×.
  expect(pngSize(bytes)).toEqual({ width: 800, height: 600 });
});

test('context menu: Export › Export selection… exports the right-clicked block', async ({
  page,
}) => {
  // The text on page 1: 220 px wide at (40, 60) of the page, (80, 100) on screen.
  await rightClick(page, 120, 112);
  await menuItem(page, 'Export').click();
  const exportSelection = menuItem(page, 'Export selection…');
  await expect(exportSelection).toHaveAttribute('aria-keyshortcuts', /^(Meta|Control)\+Shift\+E$/);
  await exportSelection.click();
  await expect(dialog(page)).toBeVisible();
  await expect(segment(page, 'scope', 'selection')).toHaveAttribute('aria-checked', 'true');
  await segment(page, 'scale', '1').click();
  const { download, bytes } = await exportFile(page);
  expect(download.suggestedFilename()).toBe('project-plan-selection.png');
  // The text box and 24 px around it.
  const size = pngSize(bytes);
  expect(size.width).toBeGreaterThanOrEqual(220 + 48);
  expect(size.width).toBeLessThanOrEqual(220 + 48 + 4);
});

test('context menu: Export the whole canvas… opens the dialog on the canvas', async ({ page }) => {
  // Below the pages: the empty canvas.
  await rightClick(page, 600, 500);
  await menuItem(page, 'Export whole canvas…').click();
  await expect(dialog(page)).toBeVisible();
  await expect(segment(page, 'scope', 'canvas')).toHaveAttribute('aria-checked', 'true');
});

test('context menu: Copy as image only where the browser can write images', async ({
  page,
  context,
  browserName,
}) => {
  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  }
  const can = await canvas(page).evaluate((el: DevellaCanvas) => el.editor?.canCopyImage());
  await rightClick(page, 120, 112);
  await menuItem(page, 'Export').click();
  await expect(menuItem(page, 'Export selection…')).toBeVisible();
  const copy = menuItem(page, 'Copy as image');
  if (!can) {
    await expect(copy).toHaveCount(0);
    return;
  }
  await copy.click();
  await expect(canvas(page).locator('.devella-ctx')).toHaveCount(0);
  if (browserName !== 'chromium') return; // Playwright can only grant Chromium the clipboard.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const items = await navigator.clipboard.read().catch(() => []);
        return items.flatMap((item) => [...item.types]);
      }),
    )
    .toContain('image/png');
});

test('text in a picture is drawn in its own font, from the first export', async ({ page }) => {
  // A picture drawn through an <img> cannot use the page's fonts, so export embeds them. Text in
  // Pacifico must come out unlike text in a font that does not exist (the fallback), and the same
  // on every export, including the first, before anything on screen asked for Pacifico.
  const sums = await canvas(page).evaluate(async (el: DevellaCanvas) => {
    const editor = el.editor;
    if (!editor) throw new Error('no editor');
    const out: number[] = [];
    for (const font of ['Pacifico', 'No Such Font', 'Pacifico']) {
      const doc = structuredClone(editor.getDocument()) as Record<string, unknown>;
      editor.load({
        ...doc,
        sheets: [
          {
            id: 'p',
            name: 'P',
            x: 0,
            y: 0,
            width: 300,
            height: 100,
            paper: { color: '#ffffff', template: 'blank', spacing: 32, lineColor: '#cccccc' },
            order: 0,
          },
        ],
        elements: [
          {
            id: 't',
            type: 'text',
            parentId: 'p',
            x: 10,
            y: 10,
            rotation: 0,
            z: 0,
            locked: false,
            text: 'Hello Wg',
            width: 280,
            autoWidth: false,
            style: { font, fontSize: 40, color: '#000000', align: 'left', lineHeight: 1.3 },
          },
        ],
      });
      const file = await editor.export({ scope: 'page', sheet: 'p', scale: 1 });
      const bitmap = await createImageBitmap(file);
      const c = document.createElement('canvas');
      c.width = bitmap.width;
      c.height = bitmap.height;
      const ctx = c.getContext('2d') as CanvasRenderingContext2D;
      ctx.drawImage(bitmap, 0, 0);
      // The text's band only, above the watermark; ink weighted by where it is.
      const data = ctx.getImageData(0, 0, 300, 70).data;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += (255 - (data[i] as number)) * (i % 997);
      out.push(sum);
    }
    return out;
  });
  const [first, fallback, again] = sums as [number, number, number];
  // WebKit anti-aliases the first picture a hair differently (well under 0.1%); a fallback font
  // changes the ink by half.
  expect(Math.abs(first - again) / again).toBeLessThan(0.002);
  expect(Math.abs(first - fallback) / again).toBeGreaterThan(0.2);
});

test('pen strokes and highlights are exported; the live stroke and faded ink are not', async ({
  page,
}) => {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  // Page 1 is at world 0, 0 and the view at 40, 40: screen = world + 40.
  const at = (x: number, y: number) => ({ x: box.x + 40 + x, y: box.y + 40 + y });
  const drag = async (from: [number, number], to: [number, number], release = true) => {
    const a = at(...from);
    const b = at(...to);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 8 });
    if (release) await page.mouse.up();
  };
  const exported = async () => {
    const svgs = await canvas(page).evaluate((el: DevellaCanvas) =>
      el.editor?.exportSvg({ scope: 'page', sheet: 'p1' }),
    );
    return (svgs as string[])[0] as string;
  };
  const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;
  const setTool = (tool: 'pen' | 'highlighter' | 'eraser') =>
    canvas(page).evaluate((el: DevellaCanvas, t) => el.editor?.setTool(t as 'pen'), tool);

  await setTool('pen');
  await drag([60, 160], [300, 200]);
  await setTool('highlighter');
  await drag([60, 230], [300, 230]);
  await expect(svg(page).locator('[data-sheet="p1"] [data-ink]')).toHaveCount(2);
  let doc = await exported();
  expect(count(doc, /data-ink="pen"/g)).toBe(1);
  expect(count(doc, /data-ink="highlighter"/g)).toBe(1);

  // A stroke still being drawn lives in the view's active layer, not in the document.
  await setTool('pen');
  await drag([60, 100], [300, 120], false);
  await expect(svg(page).locator('[data-layer="active"] [data-ink="pen"]')).toHaveCount(1);
  doc = await exported();
  expect(count(doc, /data-ink="pen"/g)).toBe(1);
  expect(doc).not.toContain('data-layer="active"');
  await page.keyboard.press('Escape');
  await page.mouse.up();

  // Ink the eraser is passing over is faded on screen, drawn as it is in an export.
  await setTool('eraser');
  await drag([180, 140], [180, 240], false);
  await expect(svg(page).locator('[data-id][opacity="0.25"]')).not.toHaveCount(0);
  doc = await exported();
  expect(doc).not.toContain('opacity="0.25"');
  expect(count(doc, /data-ink="pen"/g)).toBe(1);
  expect(count(doc, /data-ink="highlighter"/g)).toBe(1);
  await page.mouse.up();
});
