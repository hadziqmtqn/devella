import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { bigDocument } from './big-document';

// A 500-point pen stroke draws without visible lag (#28), on a page of 2,000 elements.
//
// The stroke grows in the view's active layer, at most once a frame; the scene is not touched
// until the pointer is let go. Measured per stroke, in our own code only (what this code
// controls, so the budgets hold in every engine; see viewport-perf.spec.ts for why frame time is
// the machine's as much as ours):
// - handler time: each pointermove from the first listener on the window (capture) to the last
//   (bubble), so it covers the editor's handler and the tool;
// - frame script: every animation-frame callback while drawing (the live stroke is drawn there,
//   its whole outline worked out again each frame);
// - commit: the pointerup handler (simplify, add the stroke: one store change) plus the frame
//   after it, which draws the stroke into the scene.
// Runs in the `*-perf` projects, after each engine's other tests (playwright.config.ts).

const MOVES = 500;

interface Stats {
  handlers: number[];
  frames: number[];
  up: number;
  commitFrame: number;
  points: number;
  liveDuring: boolean;
  docUnchangedDuring: boolean;
}

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * p) / 100))] ?? 0;
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as {
      __frames: number[];
      __handlers: number[];
      __up: number;
      __start: number;
    };
    w.__frames = [];
    w.__handlers = [];
    w.__up = 0;
    w.__start = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      raf((time) => {
        const start = performance.now();
        callback(time);
        w.__frames.push(performance.now() - start);
      });
    const begin = () => {
      w.__start = performance.now();
    };
    window.addEventListener('pointermove', begin, { capture: true });
    window.addEventListener('pointerup', begin, { capture: true });
    window.addEventListener('pointermove', () => w.__handlers.push(performance.now() - w.__start));
    window.addEventListener('pointerup', () => {
      w.__up = performance.now() - w.__start;
    });
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.locator('devella-canvas svg.devella-canvas')).toHaveCount(1);
});

async function drawLongStroke(page: Page): Promise<Stats> {
  const canvas = page.locator('devella-canvas');
  const svg = canvas.locator('svg.devella-canvas');
  await canvas.evaluate((el: DevellaCanvas, doc) => {
    el.document = { ...doc, viewport: { x: 0, y: 0, zoom: 1 } };
    el.editor?.setTool('pen');
  }, bigDocument(2000));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
  const box = await svg.boundingBox();
  if (!box) throw new Error('canvas not laid out');

  // A spiral over the middle of the canvas, one pointermove per point.
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const at = (i: number) => {
    const a = i / 18;
    const r = 30 + i * 0.5;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  };
  await page.mouse.move(at(0).x, at(0).y);
  await page.mouse.down();
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __handlers: number[] };
    w.__frames = [];
    w.__handlers = [];
  });
  for (let i = 1; i <= MOVES; i++) await page.mouse.move(at(i).x, at(i).y);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
  const during = await canvas.evaluate((el: DevellaCanvas) => {
    const live = el.shadowRoot?.querySelector('[data-layer="active"] [data-ink="pen"]');
    return { live: !!live, same: el.getDocument()?.elements.length === 2000 };
  });
  const moved = await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __handlers: number[] };
    const out = { frames: w.__frames, handlers: w.__handlers };
    w.__frames = [];
    return out;
  });
  await page.mouse.up();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
  return canvas.evaluate(
    (el: DevellaCanvas, { moved, during }) => {
      const w = window as unknown as { __frames: number[]; __up: number };
      const stroke = el.getDocument()?.elements.at(-1);
      if (stroke?.type !== 'stroke') throw new Error('no stroke was added');
      return {
        handlers: moved.handlers,
        frames: moved.frames,
        up: w.__up,
        commitFrame: Math.max(0, ...w.__frames),
        points: stroke.points.length,
        liveDuring: during.live,
        docUnchangedDuring: during.same,
      };
    },
    { moved, during },
  );
}

test('a 500-point pen stroke draws without visible lag on a page of 2,000 elements', async ({
  page,
}, info) => {
  const stats = await drawLongStroke(page);
  const report = {
    moves: stats.handlers.length,
    frames: stats.frames.length,
    points: stats.points,
    handlerP50: percentile(stats.handlers, 50),
    handlerP95: percentile(stats.handlers, 95),
    frameScriptP50: percentile(stats.frames, 50),
    frameScriptP95: percentile(stats.frames, 95),
    frameScriptMax: Math.max(...stats.frames),
    up: stats.up,
    commitFrame: stats.commitFrame,
  };
  await info.attach('stroke-stats', {
    body: JSON.stringify(report, null, 2),
    contentType: 'application/json',
  });
  console.log(`[${info.project.name}] ${JSON.stringify(report)}`);

  // Every move reached the tool, and the stroke grew in the active layer, not in the document.
  expect(report.moves).toBeGreaterThanOrEqual(MOVES * 0.95);
  expect(stats.liveDuring).toBe(true);
  expect(stats.docUnchangedDuring).toBe(true);
  // Simplified on release, still a long stroke.
  expect(report.points).toBeGreaterThan(50);
  // A pointer move costs well under a millisecond or two.
  expect(report.handlerP95).toBeLessThan(4);
  // Redrawing the whole live stroke fits inside a 60 fps frame, even at its longest.
  expect(report.frameScriptP50).toBeLessThan(6);
  expect(report.frameScriptP95).toBeLessThan(10);
  // Letting go adds the stroke and draws it into the scene within a frame or two.
  expect(report.up).toBeLessThan(30);
  expect(report.commitFrame).toBeLessThan(50);
});
