// TEMPORARY diagnostic for #92 — not committed.
import { test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { bigDocument } from './big-document';

const pct = (v: number[], p: number) =>
  [...v].sort((a, b) => a - b)[Math.floor((v.length * p) / 100)] ?? 0;

async function pan(page: import('@playwright/test').Page, doc: unknown, zoom: number) {
  return page.locator('devella-canvas').evaluate(
    async (el: DevellaCanvas, { doc, zoom }) => {
      el.document = { ...(doc as object), viewport: { x: 0, y: 0, zoom } } as never;
      const svg = el.shadowRoot?.querySelector('svg') as SVGSVGElement;
      const next = () => new Promise<number>((r) => requestAnimationFrame(r));
      await next();
      await next();
      const box = svg.getBoundingClientRect();
      const frames: number[] = [];
      let last = await next();
      const h = (doc as { sheets: { height: number }[] }).sheets[0]?.height ?? 8000;
      const count = 240;
      const step = Math.max(4, (h * zoom - box.height) / (count / 2) / 2);
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < 2; k++)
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
        const now = await next();
        frames.push(now - last);
        last = now;
      }
      return frames;
    },
    { doc, zoom },
  );
}

test('diag', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'firefox');
  test.setTimeout(900_000);
  const full = bigDocument(2000);
  const variants: [string, Record<string, unknown>][] = [
    ['step 4 (now)', {}],
    ['step 6', { __inkStep: 6 }],
    ['step 8', { __inkStep: 8 }],
    ['step 12', { __inkStep: 12 }],
    ['no retrace', { __inkNoRetrace: true }],
    ['step 8 no retrace', { __inkStep: 8, __inkNoRetrace: true }],
  ];
  const out: Record<string, string> = {};
  for (const [name, globals] of variants) {
    await page.goto('about:blank');
    await page.addInitScript((g) => Object.assign(globalThis, g), globals);
    await page.goto('/');
    await page.locator('devella-canvas svg.devella-canvas').waitFor();
    for (const zoom of [0.4, 1]) {
      for (const rep of [1, 2]) {
        const g = await pan(page, full, zoom);
        out[`${zoom} ${name} #${rep}`] =
          `p50 ${pct(g, 50).toFixed(1)} p95 ${pct(g, 95).toFixed(1)} long ${g.filter((x) => x > 25).length}/${g.length}`;
      }
    }
    const chars = await page.locator('devella-canvas').evaluate((el) => {
      const ds = [...(el.shadowRoot?.querySelectorAll('[data-ink]') ?? [])].map(
        (n) => n.getAttribute('d') ?? '',
      );
      return {
        inkPaths: ds.length,
        avgChars: Math.round(ds.reduce((s, d) => s + d.length, 0) / Math.max(1, ds.length)),
        avgVerts: Math.round(
          ds.reduce((s, d) => s + (d.match(/[ML]/g)?.length ?? 0), 0) / Math.max(1, ds.length),
        ),
      };
    });
    out[`${name} size`] = JSON.stringify(chars);
  }
  console.log(`[${info.project.name}] ${JSON.stringify(out, null, 1)}`);
});
