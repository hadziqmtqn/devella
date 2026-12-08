// Natural handwriting under the pointer (#113). WebKit ties a trackpad pinch or scroll to the node
// under the pointer, and replacing it ends the gesture: panning and zooming change nothing in the
// scene but the world transform, and natural letters keep their angles throughout (below 45% they
// stand upright once the view settles, in the same nodes). Hover, a click
// to select, a double-click to type, checklist ticks and Ctrl/Cmd + click on links work on natural
// text.

import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const canvas = (page: Page) => page.locator('devella-canvas');
const svg = (page: Page) => canvas(page).locator('svg.devella-canvas');
const surface = (page: Page) => canvas(page).locator('[data-devella-rich]');

const frame = (page: Page) =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));

const NOTE_TEXT = 'Today plans\n☐ write\nsee [ideas](#Ideas%20board) now';

const doc = {
  schemaVersion: 2,
  id: 'doc_natural_hit',
  title: 'Natural hit',
  layout: { mode: 'free', notebookGap: 48 },
  viewport: { x: 0, y: 0, zoom: 1 },
  canvas: { color: null, template: 'blank' },
  sheets: [
    {
      id: 'sh_ideas',
      name: 'Ideas board',
      x: 2000,
      y: 0,
      width: 400,
      height: 300,
      paper: { color: '#ffffff', template: 'blank', spacing: 32, lineColor: '#dde3ee' },
      order: 0,
    },
  ],
  elements: [
    {
      id: 'n',
      type: 'note',
      parentId: null,
      x: 100,
      y: 100,
      rotation: 0,
      z: 0,
      locked: false,
      text: NOTE_TEXT,
      style: {
        font: 'Patrick Hand',
        fontSize: 24,
        color: 'auto',
        align: 'left',
        lineHeight: 1.3,
        natural: true,
      },
      width: 260,
      minHeight: 160,
      color: '#fff2b8',
      padding: 18,
    },
  ],
  assets: {},
};

const state = (page: Page) =>
  canvas(page).evaluate((el: DevellaCanvas) => ({
    selection: [...(el.editor?.getSelection() ?? [])],
    text: (el.getDocument()?.elements[0] as { text?: string } | undefined)?.text,
    viewport: el.editor?.getViewport(),
  }));

// The centre of the box of `selector` in the canvas, in page coordinates.
async function centre(page: Page, selector: string, dy = 0) {
  const box = await svg(page).locator(selector).first().boundingBox();
  if (!box) throw new Error(`${selector} not drawn`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 + dy };
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(svg(page)).toHaveCount(1);
  await page.evaluate(() => document.fonts.load('24px "Patrick Hand"'));
  await page.evaluate(() => document.fonts.ready);
  await canvas(page).evaluate((el: DevellaCanvas, d) => {
    el.document = d as never;
  }, doc);
  await frame(page);
  await expect(svg(page).locator('[data-id="n"] tspan[rotate]').first()).toBeAttached();
});

test('the node under the pointer and the letters stay as they are while the view pans, zooms and settles', async ({
  page,
}) => {
  // A spot on the card below the text, and the letters' first line.
  const spot = await canvas(page).evaluate((el: DevellaCanvas) => {
    const root = el.shadowRoot as ShadowRoot;
    const card = (
      root.querySelector('[data-id="n"] [data-note]') as Element
    ).getBoundingClientRect();
    const x = card.right - 16;
    const y = card.bottom - 16;
    const w = window as unknown as Record<string, unknown>;
    w.__target = root.elementFromPoint(x, y);
    w.__line = root.querySelector('[data-id="n"] [data-text] tspan');
    return {
      x,
      y,
      card: (w.__target as Element | null)?.hasAttribute('data-note'),
      rotate: (w.__line as Element).getAttribute('rotate'),
    };
  });
  expect(spot.card).toBe(true);
  expect(spot.rotate).toBeTruthy();
  // Same node under the pointer, still in the page, and the letters' angles.
  const check = () =>
    canvas(page).evaluate((el: DevellaCanvas, { x, y }) => {
      const root = el.shadowRoot as ShadowRoot;
      const w = window as unknown as Record<string, Element>;
      const line = w.__line as Element;
      return {
        same: root.elementFromPoint(x, y) === w.__target,
        connected: !!w.__target?.isConnected && line.isConnected,
        rotate: line.getAttribute('rotate'),
      };
    }, spot);
  const still = { same: true, connected: true, rotate: spot.rotate };

  await page.mouse.move(spot.x, spot.y);
  // Small pans back and forth, so the spot stays on the card.
  for (let i = 0; i < 12; i++) {
    await page.mouse.wheel(0, i % 2 ? -4 : 4);
    expect(await check()).toEqual(still);
  }
  // Zooming in and out around the pointer.
  await page.keyboard.down('Control');
  for (let i = 0; i < 8; i++) {
    await page.mouse.wheel(0, i < 4 ? -10 : 10);
    expect(await check()).toEqual(still);
  }
  await page.keyboard.up('Control');
  // Past the moment the view counts as still.
  await page.waitForTimeout(500);
  expect(await check()).toEqual(still);
});

test('a zoom sweep and a pan change nothing but the world transform', async ({ page }) => {
  const mutations = await canvas(page).evaluate(async (el: DevellaCanvas) => {
    const editor = el.editor as NonNullable<DevellaCanvas['editor']>;
    // A grid on the desk, a hand-drawn box (its detail changes below 45%) and a selection.
    const current = el.getDocument() as unknown as { elements: unknown[]; canvas: unknown };
    el.document = {
      ...current,
      canvas: { color: null, template: 'grid' },
      // No far page: zooming out would bring it into the DOM (a new node, which is fine).
      sheets: [],
      elements: [
        ...current.elements,
        {
          id: 'box',
          type: 'shape',
          shape: 'rect',
          parentId: null,
          x: 420,
          y: 120,
          width: 120,
          height: 80,
          rotation: 0,
          z: 1,
          locked: false,
          fill: '#fde4ec',
          stroke: '#e5484d',
          strokeStyle: 'hand',
          wobble: 1,
          seed: 7,
        },
      ],
    } as never;
    editor.setSelection(['n']);
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    await frame();
    await frame();
    const root = el.shadowRoot as ShadowRoot;
    const svg = root.querySelector('svg.devella-canvas') as SVGSVGElement;
    const world = root.querySelector('[data-layer="world"]') as Element;
    // The pages, loose blocks and the desk's pattern (#118) stay as drawn; the overlay (selection
    // handles, sized for the zoom) is the only part of the world that may change.
    const still = [
      ...world.querySelectorAll(
        '[data-layer="desk-lines"], [data-layer="sheets"], [data-layer="loose"]',
      ),
    ];
    const culled = [...world.querySelectorAll('[data-layer="sheets"], [data-layer="loose"]')];
    const deskLines = world.querySelector('[data-layer="desk-lines"]') as Element;
    const paintedClip = svg.querySelector('[data-layer="painted-clip"]');
    const extended = new Set<string>();
    // Frames a pan moved the painted canvas on the compositor (#65).
    let moved = 0;
    const found: string[] = [];
    // A long pan puts blocks into the DOM and takes them out as they near and leave the screen
    // (culling, #8); nothing else changes.
    let culling = false;
    const name = (n: Node) =>
      n.nodeType === 1
        ? `${(n as Element).tagName}${[...(n as Element).attributes].map((a) => `[${a.name}=${a.value.slice(0, 20)}]`).join('')}`
        : n.nodeName;
    const observer = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'attributes' && r.target === world && r.attributeName === 'transform') {
          continue;
        }
        // The canvas is the compositor layer (#65): a pan moves it with a CSS transform, and the
        // clip around the world says how much past the screen it paints.
        if (r.type === 'attributes' && paintedClip?.contains(r.target)) continue;
        if (r.type === 'attributes' && r.target === svg && r.attributeName === 'style') {
          const rest = (style: string | null) =>
            (style ?? '')
              .split(';')
              .map((rule) => rule.trim())
              .filter((rule) => rule && !/^transform:/.test(rule))
              .sort()
              .join(';');
          if (rest(r.oldValue) === rest(svg.getAttribute('style'))) {
            if (/translate\(/.test(svg.style.transform)) moved += 1;
            continue;
          }
        }
        if (culling && r.type === 'childList' && culled.includes(r.target as Element)) continue;
        // Past two screens, a pan that paints the canvas again anyway (past the compositor
        // layer's margin) extends the desk's pattern in its own nodes, spaced as it is.
        if (culling && r.type === 'attributes' && deskLines.contains(r.target)) {
          extended.add(r.attributeName ?? '');
          continue;
        }
        const inWorld = world.contains(r.target);
        const inStill = still.some((layer) => layer.contains(r.target));
        if (r.type === 'childList' || !inWorld || inStill) {
          found.push(
            `${r.type} ${r.attributeName ?? ''} on ${name(r.target)} +${[...r.addedNodes].map(name)} -${[...r.removedNodes].map(name)}`,
          );
        }
      }
    });
    observer.observe(svg, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeOldValue: true,
      characterData: true,
    });
    for (let i = 0; i <= 60; i++) {
      const t = i <= 30 ? i / 30 : (60 - i) / 30;
      const zoom = 0.3 ** t;
      editor.setViewport({ x: 150 - 150 * zoom, y: 150 - 150 * zoom, zoom });
      await frame();
    }
    // The zoom settles: the next gesture is a pan, which the compositor moves.
    await new Promise((resolve) => setTimeout(resolve, 450));
    await frame();
    // Pans without settling in between: a short one, inside the area culling keeps in the DOM,
    // then one of three screens there and back.
    const { width } = svg.getBoundingClientRect();
    for (const [screens, allowCulling] of [
      [0.2, false],
      [3, true],
    ] as const) {
      culling = allowCulling;
      for (let i = 0; i <= 60; i++) {
        const t = i <= 30 ? i / 30 : (60 - i) / 30;
        editor.setViewport({ x: -screens * width * t, y: 20 * Math.sin(i / 5), zoom: 1 });
        await frame();
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    observer.disconnect();
    return { found, extended: [...extended].sort(), moved };
  });
  expect(mutations.found).toEqual([]);
  expect(mutations.moved).toBeGreaterThan(20);
  // Only where the desk's colour and lines reach, if anything.
  expect(mutations.extended.filter((name) => !['d', 'x', 'y'].includes(name))).toEqual([]);
});

test('zoomed out past 45%, the letters stand upright once settled, in the same nodes', async ({
  page,
}) => {
  const state = () =>
    canvas(page).evaluate((el: DevellaCanvas) => {
      const root = el.shadowRoot as ShadowRoot;
      const w = window as unknown as Record<string, Element>;
      const card = root.querySelector('[data-id="n"] [data-note]') as Element;
      const box = card.getBoundingClientRect();
      const line = w.__line as Element;
      return {
        same: root.elementFromPoint(box.left + box.width / 2, box.bottom - 4) === w.__target,
        connected: !!w.__target?.isConnected && line.isConnected,
        rotate: line.getAttribute('rotate'),
        kept: line.getAttribute('data-rotate'),
      };
    });
  const angles = await canvas(page).evaluate((el: DevellaCanvas) => {
    const root = el.shadowRoot as ShadowRoot;
    const w = window as unknown as Record<string, Element | null>;
    const card = root.querySelector('[data-id="n"] [data-note]') as Element;
    const box = card.getBoundingClientRect();
    w.__target = root.elementFromPoint(box.left + box.width / 2, box.bottom - 4);
    w.__line = root.querySelector('[data-id="n"] [data-text] tspan');
    return w.__line?.getAttribute('rotate');
  });
  expect(angles).toBeTruthy();
  // Zooms around the note's centre, a frame a step, from the zoom now to `to`.
  const pinch = (to: number) =>
    canvas(page).evaluate(async (el: DevellaCanvas, to) => {
      const editor = el.editor as NonNullable<DevellaCanvas['editor']>;
      const from = editor.getViewport().zoom;
      const centre = { x: 230, y: 180 };
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      for (let i = 1; i <= 20; i++) {
        const zoom = from + ((to - from) * i) / 20;
        editor.setViewport({ x: centre.x - centre.x * zoom, y: centre.y - centre.y * zoom, zoom });
        await frame();
      }
    }, to);

  await pinch(0.3);
  // Mid-gesture (just after it) nothing has changed.
  expect(await state()).toEqual({ same: true, connected: true, rotate: angles, kept: null });
  await expect.poll(async () => (await state()).kept).toBe(angles);
  expect(await state()).toEqual({ same: true, connected: true, rotate: null, kept: angles });

  await pinch(1);
  expect(await state()).toEqual({ same: true, connected: true, rotate: null, kept: angles });
  await expect.poll(async () => (await state()).rotate).toBe(angles);
  expect(await state()).toEqual({ same: true, connected: true, rotate: angles, kept: null });
});

test('hover, click, link, checklist and double-click work on natural text', async ({ page }) => {
  const words = await centre(page, '[data-id="n"] [data-text] tspan');

  // Hover: the select tool's cursor over a block.
  await page.mouse.move(words.x, words.y);
  await expect.poll(() => svg(page).evaluate((el) => el.style.cursor)).toBe('move');

  // A click on the letters selects the note.
  await page.mouse.click(words.x, words.y);
  await expect.poll(async () => (await state(page)).selection).toEqual(['n']);

  // Ctrl/Cmd + click on the link (a little above its underline, on the word) shows its page.
  const before = (await state(page)).viewport;
  const link = await centre(page, '[data-link-line]', -6);
  await page.mouse.move(link.x, link.y);
  await page.keyboard.down('ControlOrMeta');
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.up('ControlOrMeta');
  await expect.poll(async () => (await state(page)).viewport?.x).toBeLessThan(-1000);
  await canvas(page).evaluate((el: DevellaCanvas, v) => el.editor?.setViewport(v as never), before);
  await frame(page);

  // A press on the checkbox ticks it. (The view moved, so the note is redrawn once it settles.)
  await expect(svg(page).locator('[data-id="n"] tspan[rotate]').first()).toBeAttached();
  const check = await centre(page, '[data-marker="check"]');
  await page.mouse.click(check.x, check.y);
  await expect
    .poll(async () => (await state(page)).text)
    .toBe('Today plans\n☑ write\nsee [ideas](#Ideas%20board) now');

  // A double-click on the letters (where they were: the view is back) starts typing in the note.
  await page.mouse.dblclick(words.x, words.y);
  await expect(surface(page)).toBeFocused();
});
