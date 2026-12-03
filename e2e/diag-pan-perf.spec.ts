// DIAGNOSTIC for #65, removed before review: compares panning with the scene repainted every
// frame (main) against the scene moved on the compositor, in the same run on the same machine.
import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { bigDocument } from './big-document';

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * p) / 100))] ?? 0;
};
const r = (n: number) => Math.round(n * 10) / 10;

async function open(page: Page, mode: string) {
  await page.addInitScript((mode) => {
    const g = window as unknown as { __devellaPan?: string; __devellaDesk?: boolean };
    g.__devellaPan = mode.split('+')[0];
    g.__devellaDesk = mode.includes('+desk');
    const raf = window.requestAnimationFrame.bind(window);
    const w = window as unknown as { __script: number[] };
    w.__script = [];
    window.requestAnimationFrame = (callback) =>
      raf((time) => {
        const start = performance.now();
        callback(time);
        w.__script.push(performance.now() - start);
      });
  }, mode);
  await page.goto('/');
  await expect(page.locator('devella-canvas svg.devella-canvas')).toHaveCount(1);
}

interface Run {
  anchors: number;
  frames: number[];
  script: number[];
  added: number[];
  drawn: number;
}

async function pan(
  page: Page,
  doc: unknown,
  zoom: number,
  { count = 240, ms = 7000, ctrl = false, settle = 0 } = {},
): Promise<Run> {
  return page.locator('devella-canvas').evaluate(
    async (el: DevellaCanvas, { doc, zoom, count, ms, ctrl, settle }) => {
      el.document = { ...doc, viewport: { x: 0, y: 0, zoom } };
      const svg = el.shadowRoot?.querySelector('svg');
      if (!svg) throw new Error('no canvas');
      const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
      await new Promise((resolve) => setTimeout(resolve, 400));
      await nextFrame();
      await nextFrame();
      const w = window as unknown as { __script: number[] };
      const box = svg.getBoundingClientRect();
      const frames: number[] = [];
      const script: number[] = [];
      const added: number[] = [];
      let adds = 0;
      const observer = new MutationObserver((records) => {
        for (const rec of records) adds += rec.addedNodes.length + rec.removedNodes.length;
      });
      if (el.shadowRoot) observer.observe(el.shadowRoot, { childList: true, subtree: true });
      const anchorsBefore =
        (window as unknown as { __devellaAnchors?: number }).__devellaAnchors ?? 0;
      let last = await nextFrame();
      const page = (doc.sheets[0] as { height: number } | undefined) ?? { height: 8000 };
      const step = Math.max(4, (page.height * zoom - box.height) / (count / 2) / 2);
      const deadline = performance.now() + ms;
      for (let i = 0; i < count && performance.now() < deadline; i++) {
        w.__script = [];
        const start = performance.now();
        for (let k = 0; k < 2; k++) {
          svg.dispatchEvent(
            new WheelEvent('wheel', {
              deltaX: ctrl ? 0 : Math.sin(i / 20) * 12,
              deltaY: ctrl ? (i < count / 2 ? 3 : -3) : i < count / 2 ? step : -step,
              ctrlKey: ctrl,
              clientX: box.left + box.width / 2,
              clientY: box.top + box.height / 2,
              bubbles: true,
              cancelable: true,
            }),
          );
        }
        const handlers = performance.now() - start;
        adds = 0;
        const now = await nextFrame();
        observer.takeRecords().forEach((rec) => {
          adds += rec.addedNodes.length + rec.removedNodes.length;
        });
        frames.push(now - last);
        added.push(adds);
        script.push(handlers + w.__script.reduce((sum, t) => sum + t, 0));
        last = now;
      }
      observer.disconnect();
      // After the pan stops: the frames while it settles (the layer is drawn again).
      for (let i = 0; i < settle; i++) {
        w.__script = [];
        // Something asks for a frame each time, as a hover would.
        svg.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
        const now = await nextFrame();
        frames.push(now - last);
        script.push(w.__script.reduce((sum, t) => sum + t, 0));
        last = now;
      }
      const anchors = (window as unknown as { __devellaAnchors?: number }).__devellaAnchors ?? 0;
      return {
        anchors: anchors - anchorsBefore,
        frames,
        script,
        added,
        drawn: el.shadowRoot?.querySelectorAll('[data-id]').length ?? 0,
      };
    },
    { doc: doc as ReturnType<typeof bigDocument>, zoom, count, ms, ctrl, settle },
  );
}

const mean = (v: number[]) => (v.length ? r(v.reduce((a, b) => a + b, 0) / v.length) : 0);
const sum = (run: Run) => ({
  n: run.frames.length,
  anchors: run.anchors,
  // Frames where nodes came or went (culling, fill) against frames where none did.
  dom: mean(run.frames.filter((_, i) => (run.added[i] ?? 0) > 0)),
  domN: run.added.filter((a) => a > 0).length,
  still: mean(run.frames.filter((_, i) => (run.added[i] ?? 0) === 0)),
  drawn: run.drawn,
  p50: r(percentile(run.frames, 50)),
  p95: r(percentile(run.frames, 95)),
  max: r(Math.max(...run.frames)),
  s50: r(percentile(run.script, 50)),
  s95: r(percentile(run.script, 95)),
});

for (const mode of ['main', 'box', 'dir', 'lane']) {
  test(`diag pan ${mode}`, async ({ page }, info) => {
    test.setTimeout(180_000);
    await open(page, mode);
    const full = bigDocument(2000);
    const empty = { ...full, elements: [] };
    const out: Record<string, unknown> = {};
    for (const zoom of [1, 0.4]) {
      const before = sum(await pan(page, empty, zoom));
      const stats = sum(await pan(page, full, zoom));
      const after = sum(await pan(page, empty, zoom));
      out[`pan ${zoom}`] = {
        full: stats,
        control: { p50: (before.p50 + after.p50) / 2, p95: (before.p95 + after.p95) / 2 },
      };
    }
    // A short pan, then 40 frames while it settles: the slowest of those is the redraw.
    const settle = await pan(page, full, 0.4, { count: 30, settle: 40 });
    out.settle = {
      pan: sum({
        ...settle,
        frames: settle.frames.slice(0, 30),
        script: settle.script.slice(0, 30),
      }),
      after: settle.frames.slice(30).map(r),
    };
    out.zoom = sum(await pan(page, full, 0.6, { count: 60, ctrl: true }));
    const layer = await page.locator('devella-canvas').evaluate((el: DevellaCanvas) => {
      const scene = el.shadowRoot?.querySelector('svg.devella-scene') as SVGSVGElement | null;
      const world = el.shadowRoot?.querySelector('[data-layer="world"]');
      return {
        transform: scene?.style.transform ?? null,
        world: world?.getAttribute('transform'),
        viewport: el.editor?.getViewport(),
      };
    });
    out.layer = layer;
    console.log(`[${info.project.name}] diag ${mode} ${JSON.stringify(out)}`);
  });
}
