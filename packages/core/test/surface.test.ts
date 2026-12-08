import { describe, expect, test } from 'vitest';
import type { Document, Sheet } from '../src/model';
import { surfaceAt, surfaceToneAt } from '../src/render/surface';
import { example } from './fixtures';

const DARK_PAPER = '#1b1926';
const LIGHT_PAPER = '#fffdf9';

const sheet = (id: string, x: number, y: number, color = LIGHT_PAPER, order = 0): Sheet => ({
  id,
  name: id,
  x,
  y,
  width: 400,
  height: 300,
  paper: { color, template: 'blank', spacing: 24, lineColor: '#e2e5ee' },
  order,
});

const doc = (sheets: Sheet[], canvasColor: string | null = null): Document => ({
  ...(structuredClone(example) as Document),
  layout: { mode: 'free', notebookGap: 48 },
  canvas: { color: canvasColor, template: 'blank' },
  sheets,
  elements: [],
});

// The canvas is 800 × 600 at zoom 1, panned so world (0, 0) is at the screen's top-left; the
// spot read is near the bottom-right corner.
const viewport = { x: 0, y: 0, zoom: 1 };
const corner = { x: 730, y: 570 };
const toneAt = (d: Document, deskTone: 'light' | 'dark', readingId: string | null = null) =>
  surfaceToneAt(d, { viewport, screen: corner, deskTone, readingId });

describe('surfaceAt', () => {
  test('the desk when no page is under the point', () => {
    const d = doc([sheet('p', 0, 0)], '#efeef5');
    expect(surfaceAt(d, { x: 600, y: 500 })).toEqual({ kind: 'desk', color: '#efeef5' });
  });

  test('a page and its paper colour', () => {
    const d = doc([sheet('p', 500, 400, DARK_PAPER)]);
    const surface = surfaceAt(d, { x: 600, y: 500 });
    expect(surface.kind).toBe('sheet');
    expect(surface.color).toBe(DARK_PAPER);
  });

  test("a cover's cloth colour, not its paper's", () => {
    const cover: Sheet = {
      ...sheet('c', 500, 400),
      paper: { color: LIGHT_PAPER, template: 'cover', spacing: 24, lineColor: '#e2e5ee' },
      cover: { color: '#2f4a6d', pattern: 'linen' },
    };
    expect(surfaceAt(doc([cover]), { x: 600, y: 500 }).color).toBe('#2f4a6d');
  });

  test('overlapping pages: the one drawn last, on top, wins', () => {
    const d = doc([sheet('under', 500, 400, LIGHT_PAPER), sheet('over', 550, 450, DARK_PAPER)]);
    const surface = surfaceAt(d, { x: 600, y: 500 });
    expect(surface.kind === 'sheet' && surface.sheet.id).toBe('over');
  });

  test('notebook layout: where the page is drawn, not its free-layout x, y', () => {
    const d: Document = {
      ...doc([sheet('p', 5000, 5000, DARK_PAPER)]),
      layout: { mode: 'notebook', notebookGap: 48 },
    };
    expect(surfaceAt(d, { x: 10, y: 10 }).kind).toBe('sheet');
    expect(surfaceAt(d, { x: 5010, y: 5010 }).kind).toBe('desk');
  });
});

describe('surfaceToneAt', () => {
  test('light desk with a dark page under the corner: dark', () => {
    expect(toneAt(doc([sheet('p', 500, 400, DARK_PAPER)], LIGHT_PAPER), 'light')).toBe('dark');
  });

  test('dark desk with a light page under the corner: light', () => {
    expect(toneAt(doc([sheet('p', 500, 400, LIGHT_PAPER)], '#2a2738'), 'dark')).toBe('light');
  });

  test('a navy cover under the corner: dark', () => {
    const cover: Sheet = {
      ...sheet('c', 500, 400),
      paper: { color: LIGHT_PAPER, template: 'cover', spacing: 24, lineColor: '#e2e5ee' },
      cover: { color: '#2f4a6d', pattern: 'plain' },
    };
    expect(toneAt(doc([cover]), 'light')).toBe('dark');
  });

  test('no page under the corner: the desk', () => {
    const d = doc([sheet('p', 0, 0, DARK_PAPER)]);
    expect(toneAt(d, 'light')).toBe('light');
    expect(toneAt(d, 'dark')).toBe('dark');
  });

  test('overlapping pages: the topmost one decides', () => {
    const under = sheet('under', 500, 400, DARK_PAPER);
    const over = sheet('over', 600, 500, LIGHT_PAPER);
    expect(toneAt(doc([under, over]), 'dark')).toBe('light');
    expect(toneAt(doc([over, under]), 'dark')).toBe('dark');
  });

  test('pan and zoom move what is under the corner', () => {
    const d = doc([sheet('p', 0, 0, DARK_PAPER)]);
    // Zoomed in on the page: it fills the screen.
    expect(
      surfaceToneAt(d, { viewport: { x: 0, y: 0, zoom: 3 }, screen: corner, deskTone: 'light' }),
    ).toBe('dark');
    // Panned so the page is off to the left.
    expect(
      surfaceToneAt(d, { viewport: { x: -500, y: 0, zoom: 1 }, screen: corner, deskTone: 'light' }),
    ).toBe('light');
  });

  test('while reading, the page read sets the tone wherever the corner lands', () => {
    const d = doc([sheet('p', 0, 0, DARK_PAPER)]);
    expect(toneAt(d, 'light', 'p')).toBe('dark');
    // A page that no longer exists falls back to what is under the corner.
    expect(toneAt(d, 'light', 'gone')).toBe('light');
  });
});
