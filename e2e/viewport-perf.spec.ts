import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { bigDocument } from './big-document';

// Pans a page of 2,000 elements for a few seconds and checks the frames.
//
// Two numbers per frame:
// - script time: what our code spends in animation-frame callbacks (drawing) plus the wheel
//   handlers. It is the part this code controls, so its budget is absolute, in every engine;
// - frame time: the time between frames, which adds style, layout, paint and compositing. That
//   depends on the machine as much as on us: headless WebKit on the Linux CI runners composites
//   in software and runs at 45–60 ms a frame even with nothing to draw, and any engine slows down
//   while other test workers share the CPU. So frame time is checked against a control run, the
//   same pan over the same page with no elements, measured in the same test: the elements may
//   only add a little to it.

const FRAMES = 240;

interface Stats {
  frames: number[];
  script: number[];
  handlers: number[];
  drawn: number;
}

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * p) / 100))] ?? 0;
};

test.beforeEach(async ({ page }) => {
  // Time every animation-frame callback, the editor's draw included.
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    const w = window as unknown as { __script: number[] };
    w.__script = [];
    window.requestAnimationFrame = (callback) =>
      raf((time) => {
        const start = performance.now();
        callback(time);
        w.__script.push(performance.now() - start);
      });
  });
  await page.goto('/');
  await expect(page.locator('devella-canvas svg.devella-canvas')).toHaveCount(1);
});

async function pan(page: Page, doc: unknown, zoom: number): Promise<Stats> {
  return page.locator('devella-canvas').evaluate(
    async (el: DevellaCanvas, { doc, zoom, count }) => {
      el.document = { ...doc, viewport: { x: 0, y: 0, zoom } };
      const svg = el.shadowRoot?.querySelector('svg');
      if (!svg) throw new Error('no canvas');
      const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
      await nextFrame();
      await nextFrame();

      const w = window as unknown as { __script: number[] };
      const box = svg.getBoundingClientRect();
      const frames: number[] = [];
      const script: number[] = [];
      const handlerTimes: number[] = [];
      let last = await nextFrame();
      // Down to the bottom of the page and back up, swaying sideways: a fast trackpad pan, two
      // wheel events a frame.
      const page = doc.sheets[0] as { width: number; height: number };
      const step = (page.height * zoom - box.height) / (count / 2) / 2;
      for (let i = 0; i < count; i++) {
        w.__script = [];
        const start = performance.now();
        for (let k = 0; k < 2; k++) {
          svg.dispatchEvent(
            new WheelEvent('wheel', {
              deltaX: Math.sin(i / 20) * 12,
              deltaY: i < count / 2 ? step : -step,
              clientX: box.left + box.width / 2,
              clientY: box.top + box.height / 2,
              bubbles: true,
              cancelable: true,
            }),
          );
        }
        const handlers = performance.now() - start;
        const now = await nextFrame();
        frames.push(now - last);
        handlerTimes.push(handlers);
        script.push(handlers + w.__script.reduce((sum, t) => sum + t, 0));
        last = now;
      }
      return {
        frames,
        script,
        handlers: handlerTimes,
        drawn: svg.querySelectorAll('[data-id]').length,
      };
    },
    { doc: doc as ReturnType<typeof bigDocument>, zoom, count: FRAMES },
  );
}

function summary(stats: Stats) {
  return {
    drawn: stats.drawn,
    scriptP50: percentile(stats.script, 50),
    scriptP95: percentile(stats.script, 95),
    handlersP95: percentile(stats.handlers, 95),
    frameP50: percentile(stats.frames, 50),
    frameP95: percentile(stats.frames, 95),
  };
}

for (const zoom of [1, 0.4]) {
  test(`panning 2,000 elements at ${zoom * 100}% stays smooth`, async ({ page }, info) => {
    const full = bigDocument(2000);
    const empty = { ...full, elements: [] };
    // Control runs before and after, so a machine that slows down midway affects both sides.
    const before = summary(await pan(page, empty, zoom));
    const stats = await pan(page, full, zoom);
    const after = summary(await pan(page, empty, zoom));
    const control = {
      frameP50: (before.frameP50 + after.frameP50) / 2,
      frameP95: (before.frameP95 + after.frameP95) / 2,
    };
    const report = { zoom, ...summary(stats), control };
    await info.attach('frame-stats', {
      body: JSON.stringify(report, null, 2),
      contentType: 'application/json',
    });
    console.log(`[${info.project.name}] ${JSON.stringify(report)}`);

    // Culling keeps the DOM to what is near the screen.
    expect(stats.drawn).toBeLessThan(2000);
    // Our work fits well inside a 60 fps frame (16.7 ms) nearly every frame.
    expect(report.scriptP50).toBeLessThan(4);
    expect(report.scriptP95).toBeLessThan(10);
    // The elements cost the browser little on top of an empty page: a typical frame at most 20%
    // + 4 ms slower, slow frames at most 50% + 8 ms. Without culling, WebKit on a Mac goes from
    // 17 to ~30 ms here.
    expect(report.frameP50).toBeLessThanOrEqual(control.frameP50 * 1.2 + 4);
    expect(report.frameP95).toBeLessThanOrEqual(control.frameP95 * 1.5 + 8);
  });
}
