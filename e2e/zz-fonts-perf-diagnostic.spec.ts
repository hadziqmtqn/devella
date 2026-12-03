// Temporary diagnostic for PR #57: does registering the bundled fonts change pan script time in
// WebKit? Alternates "fonts on" and "fonts off" (window.FontFace removed, so registerFonts does
// nothing) in fresh contexts within one test, so both sides share the runner and its load.
// Logs only; to be removed once the CI numbers are read.
import { type Browser, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { bigDocument } from './big-document';

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * p) / 100))] ?? 0;
};

async function run(browser: Browser, baseURL: string, fonts: boolean, zoom: number) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript((fonts) => {
    if (!fonts) Object.defineProperty(window, 'FontFace', { value: undefined });
    const w = window as unknown as { __script: number[]; __fontEvents: string[] };
    w.__script = [];
    w.__fontEvents = [];
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      raf((time) => {
        const start = performance.now();
        callback(time);
        w.__script.push(performance.now() - start);
      });
    for (const type of ['loading', 'loadingdone', 'loadingerror']) {
      document.fonts.addEventListener(type, () =>
        w.__fontEvents.push(`${type}@${Math.round(performance.now())}`),
      );
    }
  }, fonts);
  await page.goto(baseURL);
  await page.locator('devella-canvas svg.devella-canvas').waitFor();
  const doc = bigDocument(2000);
  const result = await page.locator('devella-canvas').evaluate(
    async (el: DevellaCanvas, { doc, zoom }) => {
      const w = window as unknown as { __script: number[]; __fontEvents: string[] };
      el.document = { ...doc, viewport: { x: 0, y: 0, zoom } };
      const svg = el.shadowRoot?.querySelector('svg');
      if (!svg) throw new Error('no canvas');
      const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
      await nextFrame();
      await nextFrame();
      const faces = () =>
        [...document.fonts].map((f) => `${f.family.replace(/"/g, '')}:${f.status}`).join(',');
      const facesBefore = faces();
      const box = svg.getBoundingClientRect();
      const script: number[] = [];
      const handlers: number[] = [];
      const frames: number[] = [];
      const count = 240;
      const step = Math.max(4, (doc.sheets[0].height * zoom - box.height) / (count / 2) / 2);
      const panStart = performance.now();
      const deadline = panStart + 7000;
      let last = await nextFrame();
      for (let i = 0; i < count && performance.now() < deadline; i++) {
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
        const h = performance.now() - start;
        const now = await nextFrame();
        frames.push(now - last);
        last = now;
        handlers.push(h);
        script.push(h + w.__script.reduce((sum, t) => sum + t, 0));
      }
      const panEnd = performance.now();
      const fontLoadsInPan = performance
        .getEntriesByType('resource')
        .filter((e) => e.name.endsWith('.woff2'))
        .filter((e) => (e as PerformanceResourceTiming).responseEnd > panStart)
        .map((e) => e.name.split('/').pop());
      const eventsInPan = w.__fontEvents.filter((e) => {
        const t = Number(e.split('@')[1]);
        return t >= panStart && t <= panEnd;
      });
      return {
        script,
        handlers,
        frames,
        facesBefore,
        fontLoadsInPan,
        eventsInPan,
        allEvents: w.__fontEvents,
      };
    },
    { doc, zoom },
  );
  await context.close();
  return result;
}

test('diagnostic: pan script time with and without registered fonts', async ({
  browser,
  browserName,
  baseURL,
}, info) => {
  test.skip(browserName !== 'webkit', 'WebKit only');
  test.setTimeout(600_000);
  const rounds = 6;
  const pooled: Record<string, number[]> = { on: [], off: [] };
  for (const zoom of [0.4, 1]) {
    for (let r = 0; r < rounds; r++) {
      // Alternate which side goes first, so drift over time hits both.
      const order = r % 2 === 0 ? [true, false] : [false, true];
      for (const fonts of order) {
        const res = await run(browser, baseURL ?? '/', fonts, zoom);
        const key = fonts ? 'on' : 'off';
        pooled[key]?.push(...res.script);
        console.log(
          `[${info.project.name}] diag zoom=${zoom} round=${r} fonts=${key} ${JSON.stringify({
            frames: res.frames.length,
            scriptP50: percentile(res.script, 50),
            scriptP95: percentile(res.script, 95),
            scriptMax: Math.max(...res.script),
            handlersP95: percentile(res.handlers, 95),
            frameP50: percentile(res.frames, 50),
            facesBefore: res.facesBefore,
            fontLoadsInPan: res.fontLoadsInPan,
            eventsInPan: res.eventsInPan,
            allEvents: res.allEvents.length,
          })}`,
        );
      }
    }
  }
  for (const key of ['on', 'off']) {
    const all = pooled[key] ?? [];
    console.log(
      `[${info.project.name}] diag pooled fonts=${key} ${JSON.stringify({
        n: all.length,
        p50: percentile(all, 50),
        p90: percentile(all, 90),
        p95: percentile(all, 95),
        p99: percentile(all, 99),
        over10: all.filter((t) => t >= 10).length,
      })}`,
    );
  }
});
