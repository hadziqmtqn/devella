import { expect, type Page, type TestInfo } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// Export matches the screen, the comparison itself (#32): the same area is taken from the screen
// at zoom 1, with the editor's UI hidden, and exported as a PNG at the screen's pixel ratio, and
// the two pictures are compared pixel by pixel in the browser. Used by export-matches-screen.spec
// and notebook.spec.

export const canvas = (page: Page) => page.locator('devella-canvas');

export type Doc = Record<string, unknown>;
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const FONTS = ['Patrick Hand', 'Caveat', 'Gochi Hand', 'Kalam', 'Playpen Sans', 'Pacifico'];

export interface Case {
  name: string;
  doc: Doc;
  scope: 'page' | 'canvas';
  sheet?: string;
  /** The editor's theme, for the canvas without a colour of its own. */
  theme?: 'light' | 'dark';
}

/** Loads `doc` with the frame `box` filling a window of its size, the editor's UI hidden. */
export async function showFrame(page: Page, doc: Doc, box: Box, theme?: 'light' | 'dark') {
  await page.setViewportSize({ width: box.width, height: box.height });
  await canvas(page).evaluate(
    (el: DevellaCanvas, { doc, box, theme }) => {
      const editor = el.editor;
      if (!editor) throw new Error('no editor');
      const root = el.shadowRoot as ShadowRoot;
      if (!root.querySelector('style[data-test]')) {
        const style = document.createElement('style');
        style.setAttribute('data-test', '');
        style.textContent = '.devella-ui{display:none!important}';
        root.append(style);
      }
      // The theme of the canvas and the UI together (#114); without one, the system's.
      editor.setTheme(theme ?? 'system');
      const base = structuredClone(editor.getDocument()) as Record<string, unknown>;
      editor.load({
        ...base,
        ...doc,
        layout: { mode: 'free', notebookGap: 48 },
        viewport: { x: -box.x, y: -box.y, zoom: 1 },
      });
      editor.setSelection([]);
    },
    { doc, box, theme },
  );
  await page.mouse.move(0, 0);
}

/** The export frame's box, from the exported SVG's view box. */
async function frameOf(page: Page, c: Case): Promise<Box> {
  const svg = await canvas(page).evaluate(
    async (el: DevellaCanvas, { scope, sheet }) => {
      const [svg] = (await el.editor?.exportSvg({ scope, sheet, scale: 1 })) ?? [];
      return svg as string;
    },
    { scope: c.scope, sheet: c.sheet },
  );
  const [x, y, width, height] = (/viewBox="([^"]+)"/.exec(svg)?.[1] ?? '')
    .split(' ')
    .map(Number) as [number, number, number, number];
  return { x, y, width, height };
}

interface Diff {
  /** Share of pixels that differ by more than the per-channel threshold. */
  share: number;
  differing: number;
  total: number;
  /** Where the differing pixels are, for the failure message. */
  bounds: Box | null;
  /** The pictures and the difference, as PNG data URLs, attached to the report. */
  screen: string;
  exported: string;
  diff: string;
}

/**
 * Both pictures are blurred with a 3 × 3 [1 2 1] kernel before they are compared, and a pixel
 * differs when a channel (alpha included) is off by more than this. The blur takes out how an
 * engine anti-aliases a glyph's edge: Chromium on Linux rasterises text on screen and text in a
 * picture with different anti-aliasing and a bias of about 0.3 device px, the same everywhere, and
 * that alone made 0.8% of pixels differ by more than 64 unblurred. What the comparison is for is
 * still caught: the whole picture 1 px off makes 2 to 3% of pixels differ, and wrong colours or a
 * fallback font change far more than an edge.
 */
const THRESHOLD = 48;

/** Compares the screen's PNG with the export's, decoded and diffed in the browser. */
async function compare(page: Page, screen: Buffer, c: Case, scale: number): Promise<Diff> {
  return canvas(page).evaluate(
    async (el: DevellaCanvas, { screen, scope, sheet, scale, threshold }) => {
      const editor = el.editor;
      if (!editor) throw new Error('no editor');
      const file = await editor.export({ scope, sheet, scale, format: 'png' });
      const bytes = Uint8Array.from(atob(screen), (ch) => ch.charCodeAt(0));
      const decode = async (blob: Blob) => {
        const bitmap = await createImageBitmap(blob);
        const c = document.createElement('canvas');
        c.width = bitmap.width;
        c.height = bitmap.height;
        const ctx = c.getContext('2d') as CanvasRenderingContext2D;
        ctx.drawImage(bitmap, 0, 0);
        return { c, data: ctx.getImageData(0, 0, c.width, c.height) };
      };
      const a = await decode(new Blob([bytes], { type: 'image/png' }));
      const b = await decode(file);
      if (a.c.width !== b.c.width || a.c.height !== b.c.height) {
        throw new Error(`sizes differ: ${a.c.width}×${a.c.height} ${b.c.width}×${b.c.height}`);
      }
      const { width, height } = a.c;
      const out = document.createElement('canvas');
      out.width = width;
      out.height = height;
      const octx = out.getContext('2d') as CanvasRenderingContext2D;
      const mask = octx.createImageData(width, height);
      let differing = 0;
      let x1 = width;
      let y1 = height;
      let x2 = -1;
      let y2 = -1;
      const blur = (src: Uint8ClampedArray) => {
        const out = new Float32Array(src.length);
        const k = [1, 2, 1];
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) {
            for (let c = 0; c < 4; c += 1) {
              let sum = 0;
              for (let dy = -1; dy <= 1; dy += 1) {
                const yy = Math.min(height - 1, Math.max(0, y + dy));
                for (let dx = -1; dx <= 1; dx += 1) {
                  const xx = Math.min(width - 1, Math.max(0, x + dx));
                  sum +=
                    (src[(yy * width + xx) * 4 + c] ?? 0) * (k[dx + 1] ?? 0) * (k[dy + 1] ?? 0);
                }
              }
              out[(y * width + x) * 4 + c] = sum / 16;
            }
          }
        }
        return out;
      };
      const pa = blur(a.data.data);
      const pb = blur(b.data.data);
      for (let i = 0; i < pa.length; i += 4) {
        // Alpha counts as a channel: a transparent pixel in the export is a difference.
        let d = 0;
        for (let k = 0; k < 4; k += 1)
          d = Math.max(d, Math.abs((pa[i + k] ?? 0) - (pb[i + k] ?? 0)));
        const p = i / 4;
        if (d > threshold) {
          differing += 1;
          const x = p % width;
          const y = (p - x) / width;
          x1 = Math.min(x1, x);
          y1 = Math.min(y1, y);
          x2 = Math.max(x2, x);
          y2 = Math.max(y2, y);
          mask.data.set([255, 0, 0, 255], i);
        } else {
          const sp = a.data.data;
          mask.data.set([sp[i] ?? 0, sp[i + 1] ?? 0, sp[i + 2] ?? 0, 40], i);
        }
      }
      octx.putImageData(mask, 0, 0);
      return {
        share: differing / (width * height),
        differing,
        total: width * height,
        bounds: x2 < 0 ? null : { x: x1, y: y1, width: x2 - x1 + 1, height: y2 - y1 + 1 },
        screen: a.c.toDataURL(),
        exported: b.c.toDataURL(),
        diff: out.toDataURL(),
      };
    },
    {
      screen: screen.toString('base64'),
      scope: c.scope,
      sheet: c.sheet,
      scale,
      threshold: THRESHOLD,
    },
  );
}

/** Waits until every bundled font is loaded and the canvas has drawn with them. */
async function fontsReady(page: Page) {
  await page.evaluate(async (fonts) => {
    await Promise.all(fonts.map((f) => document.fonts.load(`24px "${f}"`)));
    await document.fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, FONTS);
}

const dataUrl = (url: string) => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');

/**
 * The share of pixels allowed to differ (after the blur, by more than THRESHOLD), per scale and
 * engine. Seen, macOS and Linux (Playwright's image, as CI) alike:
 * - scale 1: 0 in Chromium and WebKit, up to 0.014% in Firefox on macOS;
 * - scale 2: up to 0.03% in Chromium on Linux, 0.045% in Firefox on macOS (synthetic bold and
 *   text anti-aliasing in a picture), 0.003% in WebKit.
 * Each limit sits about twice above what was seen and under what a real mismatch costs: the
 * watermark 4 px off, as it was before #32, made 0.05% differ at scale 1 and 0.11% at scale 2.
 */
const TOLERANCE: Record<number, Record<string, number>> = {
  1: { chromium: 0.0001, firefox: 0.0003, webkit: 0.0001 },
  2: { chromium: 0.0006, firefox: 0.0009, webkit: 0.0001 },
};

/**
 * Loads case `c`, takes the screen at its export frame and checks the export at `scale` draws the
 * same, attaching both pictures and their difference to the report when it does not.
 */
export async function expectExportMatchesScreen(
  page: Page,
  c: Case,
  scale: number,
  browserName: string,
  info: TestInfo,
): Promise<void> {
  // Load once at a guessed size to read the frame, then size the window to it.
  await showFrame(page, c.doc, { x: 0, y: 0, width: 600, height: 600 }, c.theme);
  await fontsReady(page);
  const box = await frameOf(page, c);
  expect(Number.isInteger(box.width) && Number.isInteger(box.height)).toBe(true);
  await showFrame(page, c.doc, box, c.theme);
  await fontsReady(page);
  const screen = await page.screenshot({
    clip: { x: 0, y: 0, width: box.width, height: box.height },
    animations: 'disabled',
    caret: 'hide',
  });
  const diff = await compare(page, screen, c, scale);
  const tolerance = TOLERANCE[scale]?.[browserName] ?? 0.0001;
  if (diff.share >= tolerance) {
    for (const [name, url] of [
      ['screen.png', diff.screen],
      ['export.png', diff.exported],
      ['diff.png', diff.diff],
    ] as const) {
      await info.attach(name, { body: dataUrl(url), contentType: 'image/png' });
    }
  }
  expect(
    diff.share,
    `${diff.differing} of ${diff.total} pixels differ, within ${JSON.stringify(diff.bounds)}`,
  ).toBeLessThan(tolerance);
}
