import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';

const FAMILIES = ['Patrick Hand', 'Caveat', 'Gochi Hand', 'Kalam', 'Playpen Sans', 'Pacifico'];
const FILES = [
  'patrick-hand-latin-400-normal.woff2',
  'caveat-latin-wght-normal.woff2',
  'gochi-hand-latin-400-normal.woff2',
  'kalam-latin-400-normal.woff2',
  'kalam-latin-700-normal.woff2',
  'playpen-sans-latin-400-normal.woff2',
  'playpen-sans-latin-600-normal.woff2',
  'pacifico-latin-400-normal.woff2',
];
// Every bundled weight, as `document.fonts.load()` and `check()` take it.
const FACES = [
  '16px "Patrick Hand"',
  '16px Caveat',
  '600 16px Caveat',
  'bold 16px Caveat',
  '16px "Gochi Hand"',
  '16px Kalam',
  'bold 16px Kalam',
  '16px "Playpen Sans"',
  '600 16px "Playpen Sans"',
  '16px Pacifico',
];

const fileName = (url: string) => new URL(url).pathname.split('/').pop() ?? '';

// Records every request the page makes, and blocks Google Fonts, which it must not need.
async function watchNetwork(page: Page) {
  const requests: string[] = [];
  const blocked: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.route(/^https?:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => {
    blocked.push(route.request().url());
    return route.abort();
  });
  return { requests, blocked, fonts: () => requests.filter((url) => url.endsWith('.woff2')) };
}

// The faces in `document.fonts` as "family status"; some engines quote the family.
const pageFaces = (page: Page) =>
  page.evaluate(() =>
    [...document.fonts].map((face) => `${face.family.replace(/^"|"$/g, '')} ${face.status}`),
  );

test('the six fonts load from the page itself, with Google Fonts blocked', async ({
  page,
  baseURL,
  browserName,
}) => {
  const network = await watchNetwork(page);
  await page.addInitScript(() => {
    const events: string[] = [];
    // WebKit garbage-collects a `document.fonts` wrapper that no script holds, and the listeners
    // added to it go with it. Nothing on the page holds it this early (the editor takes its own
    // reference when it mounts), so the test keeps one, or WebKit can miss every event (#83).
    const fonts = document.fonts;
    Object.assign(window, { fontEvents: events, fontSet: fonts });
    for (const type of ['loading', 'loadingdone', 'loadingerror'] as const) {
      fonts.addEventListener(type, (event) => {
        events.push(type);
        // `loading` lists no faces; Firefox and WebKit send it as a plain Event.
        for (const face of event.fontfaces ?? []) {
          events.push(`${type} ${face.family.replace(/^"|"$/g, '')}`);
        }
      });
    }
  });
  await page.goto('/');
  await expect(page.locator('devella-canvas').locator('svg.devella-canvas')).toHaveCount(1);

  // Fonts load when text first uses them: the watermark's Caveat at once, unused fonts not yet.
  await expect.poll(() => pageFaces(page)).toContain('Caveat loaded');
  expect(network.fonts().map(fileName)).toContain('caveat-latin-wght-normal.woff2');
  expect(network.fonts().filter((url) => /gochi|kalam|playpen|pacifico/.test(url))).toEqual([]);

  const checks = await page.evaluate(async (faces) => {
    await Promise.all(faces.map((face) => document.fonts.load(face)));
    return faces.filter((face) => !document.fonts.check(face));
  }, FACES);
  expect(checks).toEqual([]);

  const faces = await pageFaces(page);
  expect(faces.sort()).toEqual(
    [
      'Caveat loaded',
      'Gochi Hand loaded',
      'Kalam loaded',
      'Kalam loaded',
      'Playpen Sans loaded',
      'Playpen Sans loaded',
      'Pacifico loaded',
      'Patrick Hand loaded',
    ].sort(),
  );
  const fontEvents = () =>
    page.evaluate(() => (window as unknown as { fontEvents: string[] }).fontEvents);
  // WebKit fires `loading` but no `loadingdone` for FontFace objects; listeners there can wait
  // for `document.fonts.ready` after `loading`, which works in every engine.
  if (browserName !== 'webkit') {
    // Firefox can dispatch `loadingdone` a few milliseconds after the `load()` promises above
    // resolve, so the events are awaited rather than read once.
    await expect
      .poll(fontEvents)
      .toEqual(expect.arrayContaining(FAMILIES.map((family) => `loadingdone ${family}`)));
  }
  const events = await fontEvents();
  expect(events).toContain('loading');
  expect(events.filter((event) => event.startsWith('loadingerror'))).toEqual([]);

  expect(network.fonts().map(fileName).sort()).toEqual([...FILES].sort());
  const origin = new URL(baseURL ?? '').origin;
  const elsewhere = network.requests.filter(
    (url) => /^(https?|wss?):/.test(url) && new URL(url).origin !== origin,
  );
  expect(elsewhere).toEqual([]);
  expect(network.blocked).toEqual([]);
});

test('hosts add and replace fonts through <devella-canvas>', async ({ page }) => {
  const network = await watchNetwork(page);
  // Any real woff2 will do for the host's files.
  const woff2 = readFileSync(
    new URL('../packages/core/fonts/pacifico/pacifico-latin-400-normal.woff2', import.meta.url),
  );
  await page.route('**/host-fonts/*.woff2', (route) =>
    route.fulfill({ body: woff2, contentType: 'font/woff2' }),
  );
  // A page without an editor yet, so the element added below is the first to register fonts.
  await page.route('**/fonts-host.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><script type="module" src="/src/main.ts"></script>',
    }),
  );
  await page.goto('/fonts-host.html');
  await page.waitForFunction(() => customElements.get('devella-canvas') !== undefined);

  await page.evaluate(() => {
    const element = document.createElement('devella-canvas') as DevellaCanvas;
    element.fonts = [
      { name: 'Caveat', url: '/host-fonts/caveat.woff2', weight: '400 700' },
      { name: 'My Hand', url: '/host-fonts/my-hand.woff2' },
    ];
    element.style.height = '400px';
    document.body.append(element);
  });
  await expect(page.locator('devella-canvas').locator('svg.devella-canvas')).toHaveCount(1);
  await page.evaluate(() =>
    Promise.all(['16px Caveat', '16px "My Hand"'].map((face) => document.fonts.load(face))),
  );

  const faces = await pageFaces(page);
  expect(faces.filter((face) => face.startsWith('Caveat '))).toEqual(['Caveat loaded']);
  expect(faces).toContain('My Hand loaded');
  expect(faces.filter((face) => face.startsWith('Patrick Hand '))).toHaveLength(1);
  const paths = network.fonts().map((url) => new URL(url).pathname);
  expect(paths).toEqual(
    expect.arrayContaining(['/host-fonts/caveat.woff2', '/host-fonts/my-hand.woff2']),
  );
  expect(paths.filter((path) => path.includes('caveat-latin'))).toEqual([]);
});
