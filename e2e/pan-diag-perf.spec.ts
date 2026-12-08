// DIAGNOSTIC (#137), reverted before review: pans the 2,000-element page with each pan-layer
// variant in the same job, alternating, and logs frame-time distributions.
import { type Browser, expect, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { bigDocument } from './big-document';

const VARIANTS = ['cur', 'b3', 'b9', 'pattern'];

async function open(browser: Browser, variant: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript((v) => {
    (globalThis as { __deskVariant?: string }).__deskVariant = v;
  }, variant);
  await page.goto('/');
  await expect(page.locator('devella-canvas svg.devella-canvas')).toHaveCount(1);
  return { context, page };
}

function stats(frames: number[]) {
  const sorted = [...frames].sort((a, b) => a - b);
  const pct = (p: number) =>
    sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * p) / 100))] ?? 0;
  const r = (n: number) => Math.round(n * 10) / 10;
  return {
    n: frames.length,
    p50: r(pct(50)),
    p90: r(pct(90)),
    p95: r(pct(95)),
    mean: r(frames.reduce((s, f) => s + f, 0) / frames.length),
    drop: frames.filter((f) => f > 25).length,
    drop2: frames.filter((f) => f > 42).length,
  };
}

test('pan-layer variants', async ({ browser, browserName }, info) => {
  test.skip(browserName === 'webkit', 'diagnostic: Gecko and Blink only');
  test.setTimeout(900_000);
  const full = bigDocument(2000);
  const blankDesk = { ...full, canvas: { color: null, template: 'blank' } };
  const runs: [string, unknown, number, number][] = [
    ['empty@1', { ...full, elements: [] }, 1, 0],
    ['full@1', full, 1, 0],
    ['full@0.4', full, 0.4, 0],
    ['zoom', full, 1, 0.4],
    ['blankdesk@1', blankDesk, 1, 0],
    ['blankdesk@0.4', blankDesk, 0.4, 0],
    ['blankdesk-zoom', blankDesk, 1, 0.4],
  ];
  const out: Record<string, Record<string, ReturnType<typeof stats>[]>> = {};
  for (let round = 0; round < 3; round++) {
    for (const variant of VARIANTS) {
      const { context, page } = await open(browser, variant);
      for (const [name, doc, zoom, zoomTo] of runs) {
        const frames = await page.locator('devella-canvas').evaluate(
          async (el: DevellaCanvas, { doc, zoom, zoomTo }) => {
            el.document = { ...doc, viewport: { x: 0, y: 0, zoom } };
            const svg = el.shadowRoot?.querySelector('svg');
            if (!svg) throw new Error('no canvas');
            const nextFrame = () =>
              new Promise<number>((resolve) => requestAnimationFrame(resolve));
            await nextFrame();
            await nextFrame();
            const box = svg.getBoundingClientRect();
            const frames: number[] = [];
            let last = await nextFrame();
            const count = 240;
            const sheet = (doc.sheets[0] as { height: number } | undefined) ?? { height: 8000 };
            const step = Math.max(4, (sheet.height * zoom - box.height) / (count / 2) / 2);
            const zoomStep = zoomTo > 0 ? (100 * Math.log(zoom / zoomTo)) / (count / 2) / 2 : 0;
            const deadline = performance.now() + 7000;
            for (let i = 0; i < count && performance.now() < deadline; i++) {
              for (let k = 0; k < 2; k++) {
                const outward = i < count / 2;
                svg.dispatchEvent(
                  new WheelEvent('wheel', {
                    deltaX: zoomStep ? 0 : Math.sin(i / 20) * 12,
                    deltaY: zoomStep ? (outward ? zoomStep : -zoomStep) : outward ? step : -step,
                    ctrlKey: zoomStep !== 0,
                    clientX: box.left + box.width / 2,
                    clientY: box.top + box.height / 2,
                    bubbles: true,
                    cancelable: true,
                  }),
                );
              }
              const now = await nextFrame();
              frames.push(now - last);
              last = now;
            }
            return frames;
          },
          { doc: doc as ReturnType<typeof bigDocument>, zoom, zoomTo },
        );
        out[name] ??= {};
        const row = out[name];
        row[variant] ??= [];
        row[variant].push(stats(frames));
      }
      await context.close();
    }
  }
  for (const [name, row] of Object.entries(out)) {
    for (const [variant, list] of Object.entries(row)) {
      console.log(`[${info.project.name}] DIAG ${name} ${variant} ${JSON.stringify(list)}`);
    }
  }
});
