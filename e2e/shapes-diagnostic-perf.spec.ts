// TEMPORARY diagnostic for PR #61: on CI WebKit (software rendering) every pan frame got slower
// once shapes were drawn for real (frameP50 26 → 57 ms at 40%). This pans the same 2,000-element
// page with one shape feature taken out at a time, so the CI log shows what the frames pay for.
// It only logs; remove it once the numbers are read.
import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { bigDocument } from './big-document';

const FRAMES = 160;

test.beforeEach(async ({ page, browserName }) => {
  test.skip(browserName !== 'webkit', 'only software WebKit on CI is in question');
  await page.goto('/');
  await expect(page.locator('devella-canvas svg.devella-canvas')).toHaveCount(1);
});

async function pan(page: Page, doc: unknown): Promise<{ p50: number; p95: number }> {
  return page.locator('devella-canvas').evaluate(
    async (el: DevellaCanvas, { doc, count }) => {
      el.document = { ...(doc as object), viewport: { x: 0, y: 0, zoom: 0.4 } };
      const svg = el.shadowRoot?.querySelector('svg');
      if (!svg) throw new Error('no canvas');
      const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
      await nextFrame();
      await nextFrame();
      const box = svg.getBoundingClientRect();
      const frames: number[] = [];
      let last = await nextFrame();
      const step = Math.max(4, (8020 * 0.4 - box.height) / (count / 2) / 2);
      const deadline = performance.now() + 6000;
      for (let i = 0; i < count && performance.now() < deadline; i++) {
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
        const now = await nextFrame();
        frames.push(now - last);
        last = now;
      }
      const sorted = [...frames].sort((a, b) => a - b);
      const at = (p: number) =>
        sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * p) / 100))] ?? 0;
      return { p50: Math.round(at(50)), p95: Math.round(at(95)) };
    },
    { doc, count: FRAMES },
  );
}

type Doc = ReturnType<typeof bigDocument>;
type El = { type: string } & Record<string, unknown>;
const variant = (change: (el: El) => El): Doc => {
  const doc = bigDocument(2000);
  return {
    ...doc,
    elements: doc.elements.map((el: El) => (el.type === 'shape' ? change(el) : el)),
  };
};

test('what pan frames pay for, by shape feature', async ({ page }) => {
  test.setTimeout(240_000);
  const variants: [string, unknown][] = [
    ['blank page', { ...bigDocument(2000), elements: [] }],
    ['as drawn', bigDocument(2000)],
    ['no labels', variant((el) => ({ ...el, label: undefined }))],
    ['neat strokes', variant((el) => ({ ...el, strokeStyle: 'neat' }))],
    ['no fill', variant((el) => ({ ...el, fill: null }))],
    [
      'neat, no fill, no labels',
      variant((el) => ({ ...el, strokeStyle: 'neat', fill: null, label: undefined })),
    ],
    [
      'no shapes (texts only)',
      {
        ...bigDocument(2000),
        elements: bigDocument(2000).elements.filter((el: El) => el.type !== 'shape'),
      },
    ],
  ];
  const report: Record<string, { p50: number; p95: number }> = {};
  const run = async (name: string, doc: unknown) => {
    report[name] = await pan(page, doc);
    console.log(`[shapes-diagnostic] ${name}: ${JSON.stringify(report[name])}`);
  };
  for (const [name, doc] of variants) await run(name, doc);
  for (const [name, doc] of variants.slice(0, 2)) await run(`${name} (again)`, doc);
  console.log(`[shapes-diagnostic] all ${JSON.stringify(report)}`);
});
