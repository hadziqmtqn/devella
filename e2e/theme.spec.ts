import { expect, type Locator, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

// Issue #114: one theme for the canvas and the whole built-in UI, chosen in the canvas settings
// (System, Light, Dark), remembered across reloads, with WCAG AA text in both themes.

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const ui = (page: Page) => canvas(page).locator('.devella-ui');
const panel = (page: Page) => canvas(page).getByRole('complementary', { name: 'Settings' });
const themeButton = (page: Page, name: 'System' | 'Light' | 'Dark') =>
  panel(page).getByRole('group', { name: 'Theme' }).getByRole('button', { name, exact: true });
const surface = (page: Page) => canvas(page).locator('[data-devella-rich]');

const DESK = { light: 'rgb(239, 238, 245)', dark: 'rgb(27, 25, 38)' };

const doc = {
  schemaVersion: 2,
  id: 'doc_theme',
  title: 'Theme',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [
    {
      id: 's',
      name: 'Page 1',
      x: 700,
      y: 120,
      width: 300,
      height: 400,
      paper: { color: '#fffdf9', template: 'blank', spacing: 32, lineColor: '#d8d4e8' },
      order: 0,
    },
  ],
  elements: [
    {
      id: 't1',
      parentId: null,
      type: 'text',
      x: 200,
      y: 300,
      rotation: 0,
      z: 0,
      locked: false,
      text: 'Hello there',
      style: { font: 'Patrick Hand', fontSize: 24, color: 'auto', align: 'left', lineHeight: 1.3 },
      width: 200,
      autoWidth: false,
    },
  ],
  assets: {},
};

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

async function open(page: Page) {
  // Menus and bubbles fade in; contrast is checked on what they settle at.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(svg(page)).toBeVisible();
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d;
  }, doc);
  await frame(page);
}

async function click(page: Page, x: number, y: number, button: 'left' | 'right' = 'left') {
  const box = await svg(page).boundingBox();
  if (!box) throw new Error('canvas not laid out');
  await page.mouse.click(box.x + x, box.y + y, { button });
}

async function openCanvasSettings(page: Page) {
  await click(page, 120, 160);
  await page.keyboard.press('Control+Backslash');
  await expect(panel(page).getByRole('heading')).toHaveText('Canvas');
}

async function closeEverything(page: Page) {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await click(page, 120, 160);
}

/**
 * The colour of `el`'s text and the colour behind it, as the eye sees them: backgrounds from the
 * desk up to `el` laid over each other, then the text (with its opacity) over that.
 */
function seenColors(el: Locator) {
  return el.evaluate((node) => {
    const parse = (c: string): number[] => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m?.[1]) return [0, 0, 0, 0];
      const p = m[1]
        .split(/[\s,/]+/)
        .filter(Boolean)
        .map(Number);
      return [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0, p[3] ?? 1];
    };
    const over = (top: number[], under: number[]) => {
      const a = top[3] ?? 1;
      return [0, 1, 2].map((i) => (top[i] ?? 0) * a + (under[i] ?? 0) * (1 - a)).concat(1);
    };
    const layers: number[][] = [];
    let opacity = 1;
    let at: Node | null = node;
    while (at && at.nodeType === 1 && !(at as Element).classList.contains('devella-ui')) {
      const style = getComputedStyle(at as Element);
      opacity *= Number(style.opacity);
      const bg = parse(style.backgroundColor);
      if ((bg[3] ?? 0) > 0) layers.unshift(bg);
      at = at.parentNode;
    }
    const desk = parse(
      getComputedStyle(
        (node.getRootNode() as ShadowRoot).querySelector('svg.devella-canvas') as Element,
      ).backgroundColor,
    );
    const back = layers.reduce((under, top) => over(top, under), desk);
    const fg = parse(getComputedStyle(node as Element).color);
    fg[3] = (fg[3] ?? 1) * opacity;
    const text = over(fg, back);
    const lum = (c: number[]) => {
      const [r, g, b] = c.slice(0, 3).map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
    };
    const [hi, lo] = [lum(text), lum(back)].sort((a, b) => b - a);
    return {
      back: lum(back),
      text: lum(text),
      contrast: ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05),
    };
  });
}

/** `el`'s background is dark (or light) and its text the other, with AA contrast. */
async function expectTone(el: Locator, tone: 'light' | 'dark', what: string) {
  await expect(el, what).toBeVisible();
  const seen = await seenColors(el);
  if (tone === 'dark') expect(seen.back, `${what}: background`).toBeLessThan(0.1);
  else expect(seen.back, `${what}: background`).toBeGreaterThan(0.5);
  expect(seen.contrast, `${what}: contrast`).toBeGreaterThanOrEqual(4.5);
}

/** Opens each part of the UI in turn and checks it shows `tone`. */
async function checkParts(page: Page, tone: 'light' | 'dark') {
  const c = canvas(page);
  await expect(svg(page)).toHaveAttribute('data-theme', tone);
  await expect(ui(page)).toHaveAttribute('data-theme', tone);
  const desk = await svg(page)
    .locator('[data-layer="desk"] rect.desk')
    .evaluate((r) => getComputedStyle(r).fill);
  expect(desk).toBe(DESK[tone]);
  await expect(c.locator('[data-devella-watermark]')).toHaveAttribute('data-tone', tone);

  await expectTone(c.locator('.devella-zoom-label'), tone, 'zoom bar');
  await expectTone(c.locator('.devella-export-button-label'), tone, 'export button');
  await expectTone(panel(page).getByRole('heading'), tone, 'settings panel title');
  await expectTone(panel(page).locator('.devella-sp-label').first(), tone, 'settings label');
  await expectTone(themeButton(page, 'System'), tone, 'segmented choice');

  // The toolbar: its background, and a tooltip and a menu.
  const bar = c.getByRole('toolbar', { name: 'Tools' });
  expect((await seenColors(bar)).back).toBeLessThan(tone === 'dark' ? 0.1 : 1.01);
  if (tone === 'light') expect((await seenColors(bar)).back).toBeGreaterThan(0.5);
  await bar.locator('[data-slot="text"]').hover();
  await expectTone(c.locator('.devella-tooltip'), 'dark', 'tooltip');
  await bar.locator('[data-slot="insert"]').click();
  await expectTone(
    c.locator('.devella-tool-menu .devella-tool-menu-label').first(),
    tone,
    'toolbar menu',
  );
  await page.keyboard.press('Escape');
  await expect(c.locator('.devella-tool-menu')).toHaveCount(0);

  // The quick-settings bubble.
  await click(page, 240, 315);
  await expectTone(c.locator('.devella-bubble .devella-bb').first(), tone, 'bubble');
  await closeEverything(page);

  // The strip of a drawing tool.
  await c.evaluate((el: DevellaCanvas) => el.editor?.setTool('pen'));
  await expectTone(c.getByRole('toolbar', { name: 'Tool settings' }), tone, 'strip');
  await c.evaluate((el: DevellaCanvas) => el.editor?.setTool('select'));

  // The context menu: an item, its shortcut, and the highlighted item.
  await click(page, 240, 315, 'right');
  const menu = c.locator('.devella-ctx');
  await expectTone(menu.locator('.devella-ctx-label').first(), tone, 'context menu item');
  await expectTone(menu.locator('.devella-ctx-key').first(), tone, 'context menu shortcut');
  await page.keyboard.press('ArrowDown');
  const active = menu.locator('.devella-ctx-item[data-active] .devella-ctx-label');
  const seen = await seenColors(active);
  expect(seen.contrast, 'highlighted menu item').toBeGreaterThanOrEqual(4.5);
  await closeEverything(page);

  // The format bubble over selected words.
  await c.evaluate((el: DevellaCanvas) => el.editor?.setTool('text'));
  await click(page, 120, 600);
  await expect(surface(page)).toBeFocused();
  await page.keyboard.type('Pack');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft');
  await expectTone(c.locator('.devella-format-bubble .devella-bb').first(), tone, 'format bubble');
  await page.keyboard.press('Escape');
  await closeEverything(page);

  // The Pages panel.
  await c.locator('.devella-pages-toggle').click();
  await expectTone(c.locator('.devella-page-name').first(), tone, 'pages panel');
  await expectTone(c.locator('.devella-page-size').first(), tone, 'pages panel size');
  await c.locator('.devella-pages-toggle').click();

  // The find bar.
  await svg(page).focus();
  await page.keyboard.press('ControlOrMeta+f');
  const find = c.locator('.devella-find');
  await page.keyboard.type('zzz');
  await expectTone(find.locator('input'), tone, 'find field');
  await expectTone(find.locator('.devella-find-count'), tone, 'find count');
  await page.keyboard.press('Escape');

  // The export dialog.
  await c.locator('.devella-export-button').click();
  const dialog = c.locator('.devella-export');
  await expectTone(dialog.locator('h2'), tone, 'export dialog title');
  await expectTone(dialog.locator('.devella-export-label').first(), tone, 'export label');
  const go = await seenColors(dialog.locator('.devella-export-go'));
  expect(go.contrast, 'export button').toBeGreaterThanOrEqual(4.5);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
}

test('System → Dark → Light from the canvas settings; every part follows; kept after a reload', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page);
  await openCanvasSettings(page);
  await expect(themeButton(page, 'System')).toHaveAttribute('aria-pressed', 'true');
  await expect(svg(page)).toHaveAttribute('data-theme', 'light');

  await themeButton(page, 'Dark').click();
  await expect(themeButton(page, 'Dark')).toHaveAttribute('aria-pressed', 'true');
  await checkParts(page, 'dark');

  await openCanvasSettings(page);
  await themeButton(page, 'Light').click();
  await checkParts(page, 'light');

  // Dark again, then a reload: the choice is kept.
  await openCanvasSettings(page);
  await themeButton(page, 'Dark').click();
  await page.reload();
  await expect(svg(page)).toHaveAttribute('data-theme', 'dark');
  await expect(ui(page)).toHaveAttribute('data-theme', 'dark');
  expect(await canvas(page).evaluate((el: DevellaCanvas) => el.theme)).toBe('dark');
  await open(page);
  await openCanvasSettings(page);
  await expect(themeButton(page, 'Dark')).toHaveAttribute('aria-pressed', 'true');
});

test('System follows the system mode live', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page);
  await expect(svg(page)).toHaveAttribute('data-theme', 'dark');
  await expect(ui(page)).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(svg(page)).toHaveAttribute('data-theme', 'light');
  await expect(ui(page)).toHaveAttribute('data-theme', 'light');

  // A forced theme ignores the system; System follows it again.
  await openCanvasSettings(page);
  await themeButton(page, 'Dark').click();
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(svg(page)).toHaveAttribute('data-theme', 'dark');
  await themeButton(page, 'System').click();
  await expect(svg(page)).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(ui(page)).toHaveAttribute('data-theme', 'dark');
});

test('the theme attribute wins over the stored choice; the user can still change it', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('devella-theme', 'dark'));
  await page.goto('/');
  await expect(svg(page)).toHaveAttribute('data-theme', 'dark');

  // A host-made element with theme="light": the attribute wins.
  await page.evaluate(() => {
    const old = document.querySelector('devella-canvas');
    const el = document.createElement('devella-canvas');
    el.setAttribute('theme', 'light');
    old?.replaceWith(el);
  });
  await expect(svg(page)).toHaveAttribute('data-theme', 'light');
  await expect(ui(page)).toHaveAttribute('data-theme', 'light');

  // The property and the attribute change it at runtime, and say so.
  const events = await canvas(page).evaluate((el: DevellaCanvas) => {
    const seen: string[] = [];
    el.addEventListener('devella-themechange', (e) => seen.push(e.detail.resolved));
    el.theme = 'dark';
    el.setAttribute('theme', 'light');
    return seen;
  });
  expect(events).toEqual(['dark', 'light']);
  await expect(ui(page)).toHaveAttribute('data-theme', 'light');
});

test('exports do not depend on the UI theme when the canvas has its own colour', async ({
  page,
}) => {
  await open(page);
  const exported = (theme: 'light' | 'dark') =>
    canvas(page).evaluate(async (el: DevellaCanvas, theme) => {
      const editor = el.editor;
      if (!editor) throw new Error('no editor');
      editor.setCanvas({ color: '#fdf6e7' });
      editor.setTheme(theme);
      const [svg] = await editor.exportSvg({ scope: 'canvas' });
      // Each export numbers its ids anew.
      return (svg ?? '').replace(/dvx\d+/g, 'dvx');
    }, theme);
  const dark = await exported('dark');
  expect(dark).toContain('#fdf6e7');
  expect(dark).toBe(await exported('light'));
});
