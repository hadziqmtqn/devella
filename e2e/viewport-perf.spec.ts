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
//   while other processes share the CPU. So frame time is checked against a control run, the
//   same pan over the same page with no elements, measured in the same test: the elements may
//   only add a little to it.
//
// Both numbers suffer when other tests share the CPU, so this spec runs after each engine's other
// tests, one test at a time (the `*-perf` projects in playwright.config.ts).

const FRAMES = 240;

// WebKit on the Linux CI runners has no GPU: it repaints the whole canvas on every pan frame and
// anti-aliases in software, so its frame time measures that runner's rasterizer more than this
// code. Measured there: a blank page alone 17-41 ms a frame from run to run, and anti-aliased page
// lines or 400 placeholder outlines add 20-30 ms (the same content costs nothing on a Mac or in
// Chromium and Firefox). So there the frame checks only catch breakage, such as the full-screen
// patterns that once ran the spec into its timeout: by default at most twice the control run plus
// 8 ms. In every other engine they stay tight. Script time, which is this code's own work, keeps
// its P50 budget in every engine; its P95 may there take one frame (`scriptP95Bound`).
const softwareWebKit = (browserName: string) =>
  !!process.env.CI && browserName === 'webkit' && process.platform === 'linux';

/**
 * The most frame time may be, given a control run's and the usual factor and margin. In software
 * WebKit on CI it is `control × softwareFactor + 8 ms` instead.
 */
function frameBound(
  software: boolean,
  control: number,
  factor: number,
  margin: number,
  softwareFactor = 2,
): number {
  return software ? control * softwareFactor + 8 : control * factor + margin;
}

// Outside software WebKit, frames come at the display's vsync (the control's P50, ~16.7 ms), so a
// frame time is a whole number of vsyncs plus timer jitter: a frame that misses one vsync measures
// 32.5-34.2 ms on the CI runners. A P95 bound in between, such as the control's 17.1 × 1.5 + 8 =
// 33.65 ms, passed or failed the same pan on that jitter alone (#137: Firefox at 40% on main, before
// and after #130, measured 33.2-34.0 ms, and 33.0-33.3 with a blank desk). So a pan's slow frames
// may miss one vsync but not two. Regressions that make most frames late still fail the P50
// bound, and ones that add a second missed vsync fail this one.
const oneMissedVsync = (control: number) => 2 * control + 2;
// The share of a pan's frames that missed their vsync (took over 1.5 control frames), reported but
// not checked: for the same code it ranges from 0 to 30% between CI runners in Firefox (#137),
// while the empty control misses none, so no fixed share separates a slow runner from a regression.
const missedShare = (frames: number[], control: number) =>
  frames.filter((f) => f > 1.5 * control).length / Math.max(1, frames.length);

// The 2,000-element pan in software WebKit, once shapes were drawn for real (PR #61, run
// 47065760288, 40% zoom, frame P50): blank page 28 ms, text boxes only 30, shapes as neat outlines
// with no fill or label 42, no labels 47, no fill 49, as drawn 53. No single feature dominates: the
// CPU rasterizer repaints every visible shape on every pan frame, so frame time grows with what is
// on screen (as drawn: P50 55-58 ms against a 26-30 ms control, P95 94-100 against 31-39). Its
// bounds are therefore wider than the default, still well below breakage like the timeouts.
const SOFTWARE_P50 = 2.5;
const SOFTWARE_P95 = 3.5;
// Script time, the 95th percentile, in ms. Our work fits well inside a 60 fps frame (16.7 ms)
// nearly every frame: under 10 ms everywhere but software WebKit on CI, where it must still fit
// inside one frame. Its slow frames are the ones where culling adds the elements coming into view
// (40-60 SVG nodes at once), 3-4 ms each in WebKit on a Mac, where the P95 is 2-4 ms. The 2-CPU CI
// runners run the same work about three times slower while the software rasterizer shares the
// CPU, and the slower the runner, the slower it is (#198: 112 pans over 40 CI runs, P95 5-15 ms,
// correlating 0.6-0.7 with the blank control's frame time; 10 ms or more in a third of them).
// Chromium and Firefox on the same runners stay under 10, so a regression in our code still fails
// there.
const scriptP95Bound = (software: boolean) => (software ? 16 : 10);
// Each pan stops after this long even if frames are slow, so a slow engine reports its numbers
// and fails an assertion instead of running into the test timeout.
const PAN_MS = 7000;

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

async function pan(
  page: Page,
  doc: unknown,
  zoom: number,
  { count = FRAMES, ms = PAN_MS, zoomTo = 0 } = {},
): Promise<Stats> {
  return page.locator('devella-canvas').evaluate(
    async (el: DevellaCanvas, { doc, zoom, count, ms, zoomTo }) => {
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
      const page = (doc.sheets[0] as { height: number } | undefined) ?? { height: 8000 };
      const step = Math.max(4, (page.height * zoom - box.height) / (count / 2) / 2);
      // With `zoomTo`: Ctrl + wheel from `zoom` to `zoomTo` and back instead, around the middle
      // (the editor zooms by e^(-deltaY / 100) a wheel event).
      const zoomStep = zoomTo > 0 ? (100 * Math.log(zoom / zoomTo)) / (count / 2) / 2 : 0;
      const deadline = performance.now() + ms;
      for (let i = 0; i < count && performance.now() < deadline; i++) {
        w.__script = [];
        const start = performance.now();
        for (let k = 0; k < 2; k++) {
          const out = i < count / 2;
          svg.dispatchEvent(
            new WheelEvent('wheel', {
              deltaX: zoomStep ? 0 : Math.sin(i / 20) * 12,
              deltaY: zoomStep ? (out ? zoomStep : -zoomStep) : out ? step : -step,
              ctrlKey: zoomStep !== 0,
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
    { doc: doc as ReturnType<typeof bigDocument>, zoom, count, ms, zoomTo },
  );
}

function summary(stats: Stats) {
  return {
    frames: stats.frames.length,
    drawn: stats.drawn,
    scriptP50: percentile(stats.script, 50),
    scriptP95: percentile(stats.script, 95),
    handlersP95: percentile(stats.handlers, 95),
    frameP50: percentile(stats.frames, 50),
    frameP95: percentile(stats.frames, 95),
  };
}

for (const zoom of [1, 0.4]) {
  test(`panning 2,000 elements at ${zoom * 100}% stays smooth`, async ({
    page,
    browserName,
  }, info) => {
    const software = softwareWebKit(browserName);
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
    const missed = missedShare(stats.frames, control.frameP50);
    const report = { zoom, ...summary(stats), missed, control };
    await info.attach('frame-stats', {
      body: JSON.stringify(report, null, 2),
      contentType: 'application/json',
    });
    console.log(`[${info.project.name}] ${JSON.stringify(report)}`);

    // Culling keeps the DOM to what is near the screen.
    expect(stats.drawn).toBeLessThan(2000);
    // Our work fits well inside a 60 fps frame (16.7 ms) nearly every frame (`scriptP95Bound`).
    expect(report.scriptP50).toBeLessThan(4);
    expect(report.scriptP95).toBeLessThan(scriptP95Bound(software));
    // The elements cost the browser little on top of an empty page: a typical frame at most 20%
    // + 4 ms slower, slow frames at most one vsync late (`oneMissedVsync`). Without culling,
    // WebKit on a Mac goes from 17 to ~30 ms here. (Looser in software WebKit on CI, see
    // `SOFTWARE_P50`, where frames do not follow a vsync.)
    expect(report.frameP50).toBeLessThanOrEqual(
      frameBound(software, control.frameP50, 1.2, 4, SOFTWARE_P50),
    );
    if (software) {
      expect(report.frameP95).toBeLessThanOrEqual(
        frameBound(software, control.frameP95, 1.5, 8, SOFTWARE_P95),
      );
    } else {
      expect(report.frameP95).toBeLessThanOrEqual(oneMissedVsync(control.frameP50));
    }
  });
}

// A Ctrl + wheel zoom over the same page, 100% to 40% and back. A zoom draws the world at the new
// scale every frame, so it stays sharp throughout (#65 pans through the compositor, zooms do not).
// That repaints everything on screen each frame: on the CI runners Chromium misses a frame every
// so often doing it (P95 33 ms against a 17 ms control, run 48021957805, before #65 too), so slow
// frames may take twice the control's plus 8 ms.
test('zooming 2,000 elements stays smooth', async ({ page, browserName }, info) => {
  const software = softwareWebKit(browserName);
  const full = bigDocument(2000);
  const empty = { ...full, elements: [] };
  const options = { zoomTo: 0.4 };
  const before = summary(await pan(page, empty, 1, options));
  const stats = await pan(page, full, 1, options);
  const after = summary(await pan(page, empty, 1, options));
  const control = {
    frameP50: (before.frameP50 + after.frameP50) / 2,
    frameP95: (before.frameP95 + after.frameP95) / 2,
  };
  const report = { zoom: 'sweep', ...summary(stats), control };
  await info.attach('zoom-stats', {
    body: JSON.stringify(report, null, 2),
    contentType: 'application/json',
  });
  console.log(`[${info.project.name}] zoom ${JSON.stringify(report)}`);

  expect(report.scriptP50).toBeLessThan(4);
  expect(report.scriptP95).toBeLessThan(scriptP95Bound(software));
  expect(report.frameP50).toBeLessThanOrEqual(
    frameBound(software, control.frameP50, 1.2, 4, SOFTWARE_P50),
  );
  expect(report.frameP95).toBeLessThanOrEqual(
    frameBound(software, control.frameP95, 2, 8, SOFTWARE_P95),
  );
});

// What the canvas background and page paper cost while panning an empty canvas, against a blank
// desk and blank paper.
//
// Grid and Lined must cost about nothing, and so must the notebook layouts (Cornell, Daily,
// Weekly: lines and frames as paths) and a cover. Dots stay a pattern: as geometry, the dots of a
// large page cost Chromium and Firefox 50-80 ms a frame (40,000 dots), while the pattern costs
// them nothing, so dots get a budget of one pattern fill, and so does Grain (a noise tile filled
// as a pattern). (Looser in software WebKit on CI, see
// `softwareWebKit`: there, anti-aliased page lines and the dot pattern add 20-30 ms.)
test('the desk and paper templates cost little while panning', async ({
  page,
  browserName,
}, info) => {
  // Thirteen pans of 2.5 s each, with a load before each: more than the default 30 s.
  test.setTimeout(120_000);
  const software = softwareWebKit(browserName);
  const base = bigDocument(0);
  const sheet = { ...base.sheets[0], width: 2400, height: 8020 };
  const runs: [string, unknown][] = [];
  for (const desk of ['blank', 'grid', 'dot', 'lined']) {
    runs.push([`desk ${desk}`, { ...base, canvas: { color: null, template: desk }, sheets: [] }]);
  }
  for (const paper of ['blank', 'grid', 'dot', 'lined', 'cornell', 'daily', 'weekly', 'grain']) {
    const look = paper === 'grain' ? { template: 'blank', texture: 'grain' } : { template: paper };
    const sheets = [{ ...sheet, paper: { ...sheet.paper, ...look } }];
    runs.push([`paper ${paper}`, { ...base, canvas: { color: null, template: 'blank' }, sheets }]);
  }
  const cover = { ...sheet, paper: { ...sheet.paper, template: 'cover' } };
  runs.push([
    'paper cover',
    {
      ...base,
      canvas: { color: null, template: 'blank' },
      sheets: [{ ...cover, cover: { color: '#2f4a6d', pattern: 'linen' } }],
    },
  ]);
  const results: Record<string, { frames: number; frameP50: number; frameP95: number }> = {};
  for (const [name, doc] of runs) {
    const { frames, frameP50, frameP95 } = summary(
      await pan(page, doc, 1, { count: 90, ms: 2500 }),
    );
    results[name] = { frames, frameP50, frameP95 };
  }
  console.log(`[${info.project.name}] background ${JSON.stringify(results)}`);
  await info.attach('background-stats', {
    body: JSON.stringify(results, null, 2),
    contentType: 'application/json',
  });

  // Both blank runs together are the baseline: the first run of a page tends to be the fastest.
  const blanks = [results['desk blank'], results['paper blank']];
  const blank = blanks.reduce((sum, run) => sum + (run?.frameP50 ?? 0), 0) / blanks.length;
  for (const [template, fill] of [
    ['cornell', 4],
    ['daily', 4],
    ['weekly', 4],
    ['cover', 4],
    ['grain', 12],
  ] as const) {
    const run = results[`paper ${template}`];
    expect(run?.frameP50, `paper ${template}`).toBeLessThanOrEqual(
      frameBound(software, blank, 1.2, fill),
    );
  }
  for (const kind of ['desk', 'paper']) {
    for (const [template, fill] of [
      ['grid', 4],
      ['lined', 4],
      ['dot', 12],
    ] as const) {
      const run = results[`${kind} ${template}`];
      expect(run?.frameP50, `${kind} ${template}`).toBeLessThanOrEqual(
        frameBound(software, blank, 1.2, fill),
      );
    }
  }
});
